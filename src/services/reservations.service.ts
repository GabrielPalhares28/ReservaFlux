import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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

export type ReservationSubmissionResult =
  | {
      kind: "needs_information";
      missingFields: ReservationField[];
      prompt: string;
    }
  | { kind: "invalid"; errors: ValidationError[] }
  | { kind: "created"; reservation: Reservation };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStoredReservation(value: unknown): value is Reservation {
  if (!isRecord(value) || !isRecord(value.details)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.message === "string" &&
    value.status === "pending_confirmation" &&
    typeof value.createdAt === "string" &&
    typeof value.details.guestName === "string" &&
    typeof value.details.guestEmail === "string" &&
    typeof value.details.checkInDate === "string" &&
    typeof value.details.checkOutDate === "string" &&
    typeof value.details.guestCount === "number"
  );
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

function readReservations(filePath: string): Reservation[] {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isStoredReservation)) {
    throw new Error(`Reservation data is invalid: ${filePath}`);
  }
  return parsed;
}

export function submitReservationRequest(
  input: unknown,
  filePath = defaultDataFile,
): ReservationSubmissionResult {
  if (!isRecord(input)) {
    return {
      kind: "invalid",
      errors: [{ field: "request", message: "O corpo da requisição é inválido." }],
    };
  }

  const errors: ValidationError[] = [];
  const missingFields: ReservationField[] = [];
  const message =
    typeof input.message === "string" ? input.message.trim() : "";

  if (!message) {
    errors.push({
      field: "message",
      message: "Envie uma mensagem simulada do hóspede.",
    });
  }

  const detailsInput = input.details;
  const details = isRecord(detailsInput) ? detailsInput : {};
  if (detailsInput !== undefined && !isRecord(detailsInput)) {
    errors.push({
      field: "details",
      message: "Os detalhes da solicitação devem ser um objeto.",
    });
  }

  const readText = (field: "guestName" | "guestEmail" | "checkInDate" | "checkOutDate") => {
    const value = details[field];
    if (value === undefined || value === null || value === "") {
      missingFields.push(field);
      return "";
    }
    if (typeof value !== "string") {
      errors.push({
        field,
        message: `${fieldLabels[field]} deve ser informado como texto.`,
      });
      return "";
    }
    const normalized = value.trim();
    if (!normalized) {
      missingFields.push(field);
    }
    return normalized;
  };

  const guestName = readText("guestName");
  const guestEmail = readText("guestEmail");
  const checkInDate = readText("checkInDate");
  const checkOutDate = readText("checkOutDate");
  const guestCountInput = details.guestCount;
  let guestCount = 0;

  if (
    guestCountInput === undefined ||
    guestCountInput === null ||
    guestCountInput === ""
  ) {
    missingFields.push("guestCount");
  } else if (
    typeof guestCountInput !== "number" ||
    !Number.isInteger(guestCountInput) ||
    guestCountInput < 1
  ) {
    errors.push({
      field: "guestCount",
      message: "A quantidade de hóspedes deve ser um número inteiro maior que zero.",
    });
  } else {
    guestCount = guestCountInput;
  }

  if (guestEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
    errors.push({
      field: "guestEmail",
      message: "Informe um endereço de e-mail válido.",
    });
  }

  if (checkInDate && !isValidDate(checkInDate)) {
    errors.push({
      field: "checkInDate",
      message: "A data de entrada deve ser uma data válida no formato AAAA-MM-DD.",
    });
  } else if (checkInDate && checkInDate < new Date().toISOString().slice(0, 10)) {
    errors.push({
      field: "checkInDate",
      message: "A data de entrada não pode estar no passado.",
    });
  }

  if (checkOutDate && !isValidDate(checkOutDate)) {
    errors.push({
      field: "checkOutDate",
      message: "A data de saída deve ser uma data válida no formato AAAA-MM-DD.",
    });
  }

  if (
    isValidDate(checkInDate) &&
    isValidDate(checkOutDate) &&
    checkOutDate <= checkInDate
  ) {
    errors.push({
      field: "checkOutDate",
      message: "A data de saída deve ser posterior à data de entrada.",
    });
  }

  if (errors.length > 0) {
    return { kind: "invalid", errors };
  }

  if (missingFields.length > 0) {
    const requested = missingFields.map((field) => fieldLabels[field]);
    return {
      kind: "needs_information",
      missingFields,
      prompt: `Para registrar a solicitação, informe: ${requested.join(", ")}.`,
    };
  }

  const reservationDetails: ReservationDetails = {
    guestName,
    guestEmail,
    checkInDate,
    checkOutDate,
    guestCount,
  };
  const reservation: Reservation = {
    id: randomUUID(),
    message,
    details: reservationDetails,
    status: "pending_confirmation",
    createdAt: new Date().toISOString(),
  };

  const reservations = readReservations(filePath);
  reservations.push(reservation);
  writeFileSync(filePath, `${JSON.stringify(reservations, null, 2)}\n`, "utf8");

  return { kind: "created", reservation };
}

export function getReservationRequest(
  id: string,
  filePath = defaultDataFile,
): Reservation | undefined {
  return readReservations(filePath).find((reservation) => reservation.id === id);
}
