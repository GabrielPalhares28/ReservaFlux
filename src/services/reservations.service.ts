import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import type {
  Reservation,
  ReservationDetails,
  ReservationField,
} from "../types/reservation.js";

const defaultDataFile = resolve(
  process.cwd(),
  "src",
  "data",
  "reservations.json",
);
const defaultSessionsFile = resolve(
  process.cwd(),
  "src",
  "data",
  "sessions.json",
);
const reservationFields: ReservationField[] = [
  "guestName",
  "guestEmail",
  "checkInDate",
  "checkOutDate",
  "guestCount",
];
const fieldLabels: Record<ReservationField, string> = {
  guestName: "nome completo",
  guestEmail: "e-mail",
  checkInDate: "data de entrada (AAAA-MM-DD)",
  checkOutDate: "data de saída (AAAA-MM-DD)",
  guestCount: "quantidade de hóspedes",
};

interface ValidationError {
  field: string;
  message: string;
}

interface ReservationSession {
  id: string;
  message: string;
  details: Partial<ReservationDetails>;
  status: "collecting" | "completed";
  reservationId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ReservationSubmissionResult =
  | {
      kind: "needs_information";
      sessionId: string;
      missingFields: ReservationField[];
      prompt: string;
    }
  | { kind: "invalid"; errors: ValidationError[]; sessionId?: string }
  | { kind: "session_not_found"; sessionId: string }
  | { kind: "session_completed"; sessionId: string }
  | { kind: "created"; sessionId: string; reservation: Reservation };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStoredReservation(value: unknown): value is Reservation {
  if (!isRecord(value)) {
    return false;
  }

  const details = value.details;
  if (!isRecord(details)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.message === "string" &&
    value.status === "pending_confirmation" &&
    typeof value.createdAt === "string" &&
    typeof details.guestName === "string" &&
    typeof details.guestEmail === "string" &&
    typeof details.checkInDate === "string" &&
    typeof details.checkOutDate === "string" &&
    typeof details.guestCount === "number"
  );
}

function isStoredSession(value: unknown): value is ReservationSession {
  if (!isRecord(value)) {
    return false;
  }

  const details = value.details;
  if (
    !isRecord(details) ||
    typeof value.id !== "string" ||
    typeof value.message !== "string" ||
    (value.status !== "collecting" && value.status !== "completed") ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    return false;
  }

  if (value.status === "completed" && typeof value.reservationId !== "string") {
    return false;
  }

  return reservationFields.every((field) => {
    const fieldValue = details[field];
    if (fieldValue === undefined) {
      return true;
    }
    return field === "guestCount"
      ? typeof fieldValue === "number"
      : typeof fieldValue === "string";
  });
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function isCompleteDetails(
  details: Partial<ReservationDetails>,
): details is ReservationDetails {
  return reservationFields.every((field) => details[field] !== undefined);
}

function readReservations(filePath: string): Reservation[] {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isStoredReservation)) {
    throw new Error(`Reservation data is invalid: ${filePath}`);
  }
  return parsed;
}

function readSessions(filePath: string): ReservationSession[] {
  if (!existsSync(filePath)) {
    return [];
  }

  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isStoredSession)) {
    throw new Error(`Reservation session data is invalid: ${filePath}`);
  }
  return parsed;
}

function writeSessions(
  sessions: ReservationSession[],
  filePath: string,
): void {
  writeFileSync(filePath, `${JSON.stringify(sessions, null, 2)}\n`, "utf8");
}

function validateAndMergeDetails(
  current: Partial<ReservationDetails>,
  incoming: Record<string, unknown>,
): {
  details: Partial<ReservationDetails>;
  missingFields: ReservationField[];
  errors: ValidationError[];
} {
  const details = { ...current };
  const errors: ValidationError[] = [];

  for (const field of reservationFields) {
    if (!Object.prototype.hasOwnProperty.call(incoming, field)) {
      continue;
    }

    const value = incoming[field];
    if (value === undefined || value === null || value === "") {
      continue;
    }

    if (field === "guestCount") {
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 1
      ) {
        errors.push({
          field,
          message:
            "A quantidade de hóspedes deve ser um número inteiro maior que zero.",
        });
      } else {
        details.guestCount = value;
      }
      continue;
    }

    if (typeof value !== "string") {
      errors.push({
        field,
        message: `${fieldLabels[field]} deve ser informado como texto.`,
      });
      continue;
    }

    const normalized = value.trim();
    if (!normalized) {
      continue;
    }

    if (
      field === "guestEmail" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    ) {
      errors.push({
        field,
        message: "Informe um endereço de e-mail válido.",
      });
      continue;
    }

    if (field === "checkInDate" || field === "checkOutDate") {
      if (!isValidDate(normalized)) {
        errors.push({
          field,
          message: `${fieldLabels[field]} deve ser uma data válida.`,
        });
        continue;
      }

      if (
        field === "checkInDate" &&
        normalized < new Date().toISOString().slice(0, 10)
      ) {
        errors.push({
          field,
          message: "A data de entrada não pode estar no passado.",
        });
        continue;
      }
    }

    details[field] = normalized;
  }

  if (
    details.checkInDate &&
    details.checkOutDate &&
    details.checkOutDate <= details.checkInDate
  ) {
    errors.push({
      field: "checkOutDate",
      message: "A data de saída deve ser posterior à data de entrada.",
    });
  }

  const missingFields = reservationFields.filter(
    (field) => details[field] === undefined,
  );

  return { details, missingFields, errors };
}

export function submitReservationRequest(
  input: unknown,
  filePath = defaultDataFile,
  sessionsFilePath = defaultSessionsFile,
): ReservationSubmissionResult {
  if (!isRecord(input)) {
    return {
      kind: "invalid",
      errors: [{ field: "request", message: "O corpo da requisição é inválido." }],
    };
  }

  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!message) {
    return {
      kind: "invalid",
      errors: [
        { field: "message", message: "Envie uma mensagem simulada do hóspede." },
      ],
    };
  }

  const detailsInput = input.details;
  if (detailsInput !== undefined && !isRecord(detailsInput)) {
    return {
      kind: "invalid",
      errors: [
        {
          field: "details",
          message: "Os detalhes da solicitação devem ser um objeto.",
        },
      ],
    };
  }

  let requestedSessionId: string | undefined;
  if (input.sessionId !== undefined) {
    if (typeof input.sessionId !== "string" || !input.sessionId.trim()) {
      return {
        kind: "invalid",
        errors: [
          { field: "sessionId", message: "O identificador da sessão é inválido." },
        ],
      };
    }
    requestedSessionId = input.sessionId.trim();
  }

  const sessions = readSessions(sessionsFilePath);
  let session = requestedSessionId
    ? sessions.find((item) => item.id === requestedSessionId)
    : undefined;

  if (requestedSessionId && !session) {
    return { kind: "session_not_found", sessionId: requestedSessionId };
  }

  const isNewSession = !session;
  if (!session) {
    const now = new Date().toISOString();
    session = {
      id: randomUUID(),
      message,
      details: {},
      status: "collecting",
      createdAt: now,
      updatedAt: now,
    };
  }

  if (session.status === "completed") {
    return { kind: "session_completed", sessionId: session.id };
  }

  const { details, missingFields, errors } = validateAndMergeDetails(
    session.details,
    isRecord(detailsInput) ? detailsInput : {},
  );

  if (errors.length > 0) {
    if (isNewSession) {
      sessions.push(session);
      writeSessions(sessions, sessionsFilePath);
    }
    return { kind: "invalid", errors, sessionId: session.id };
  }

  session.details = details;
  session.updatedAt = new Date().toISOString();

  if (missingFields.length > 0) {
    if (isNewSession) {
      sessions.push(session);
    }
    writeSessions(sessions, sessionsFilePath);

    const requested = missingFields.map((field) => fieldLabels[field]);
    return {
      kind: "needs_information",
      sessionId: session.id,
      missingFields,
      prompt: `Para registrar a solicitação, informe: ${requested.join(", ")}.`,
    };
  }

  if (!isCompleteDetails(details)) {
    throw new Error("Complete reservation details were expected.");
  }

  const reservation: Reservation = {
    id: randomUUID(),
    message: session.message,
    details,
    status: "pending_confirmation",
    createdAt: new Date().toISOString(),
  };

  const reservations = readReservations(filePath);
  reservations.push(reservation);
  writeFileSync(filePath, `${JSON.stringify(reservations, null, 2)}\n`, "utf8");

  session.status = "completed";
  session.reservationId = reservation.id;
  if (isNewSession) {
    sessions.push(session);
  }
  writeSessions(sessions, sessionsFilePath);

  return { kind: "created", sessionId: session.id, reservation };
}

export function getReservationRequest(
  id: string,
  filePath = defaultDataFile,
): Reservation | undefined {
  return readReservations(filePath).find((reservation) => reservation.id === id);
}

export function getSessionsFilePathFor(reservationsFilePath: string): string {
  return join(dirname(reservationsFilePath), "sessions.json");
}
