import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app.js";

function dateFromToday(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe("solicitações de reserva", () => {
  let directory: string;
  let dataFilePath: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "reservaflux-"));
    dataFilePath = join(directory, "reservations.json");
    writeFileSync(dataFilePath, "[]\n", "utf8");
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("pergunta os dados obrigatórios que ainda não foram informados", async () => {
    const response = await request(createApp(dataFilePath))
      .post("/api/reservation-requests")
      .send({ message: "Quero fazer uma reserva" });

    expect(response.status).toBe(200);
    expect(response.body.kind).toBe("needs_information");
    expect(response.body.missingFields).toEqual([
      "guestName",
      "guestEmail",
      "checkInDate",
      "checkOutDate",
      "guestCount",
    ]);
    expect(readFileSync(dataFilePath, "utf8")).toBe("[]\n");
  });

  it("mantém os dados da sessão entre mensagens e cria a solicitação ao completar", async () => {
    const app = createApp(dataFilePath);
    const first = await request(app)
      .post("/api/reservation-requests")
      .send({
        message: "Quero reservar para duas pessoas",
        details: { guestCount: 2 },
      });

    expect(first.status).toBe(200);
    expect(first.body.sessionId).toBeTruthy();
    expect(first.body.missingFields).toContain("guestName");

    const second = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: first.body.sessionId,
        message: "Ana Silva, de 12 a 15 de janeiro",
        details: {
          guestName: "Ana Silva",
          checkInDate: dateFromToday(30),
          checkOutDate: dateFromToday(33),
        },
      });

    expect(second.status).toBe(200);
    expect(second.body.sessionId).toBe(first.body.sessionId);
    expect(second.body.missingFields).toEqual(["guestEmail"]);
    expect(readFileSync(dataFilePath, "utf8")).toBe("[]\n");

    const third = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: first.body.sessionId,
        message: "ana@example.com",
        details: { guestEmail: "ana@example.com" },
      });

    expect(third.status).toBe(201);
    expect(third.body.reservation.status).toBe("pending_confirmation");
    expect(third.body.reservation.details).toEqual({
      guestName: "Ana Silva",
      guestEmail: "ana@example.com",
      checkInDate: dateFromToday(30),
      checkOutDate: dateFromToday(33),
      guestCount: 2,
    });

    const repeated = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: first.body.sessionId,
        message: "Outra mensagem",
        details: {},
      });
    expect(repeated.status).toBe(409);
  });

  it("isola sessões e permite corrigir um dado sem reenviar os demais", async () => {
    const app = createApp(dataFilePath);
    const first = await request(app)
      .post("/api/reservation-requests")
      .send({
        message: "Quero fazer uma reserva",
        details: { guestCount: 1, guestEmail: "ana@example.com" },
      });
    const second = await request(app)
      .post("/api/reservation-requests")
      .send({
        message: "Quero fazer outra reserva",
        details: { guestCount: 3 },
      });

    expect(first.body.sessionId).not.toBe(second.body.sessionId);
    expect(first.body.missingFields).not.toContain("guestCount");
    expect(second.body.missingFields).toContain("guestEmail");

    const invalidCorrection = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: first.body.sessionId,
        message: "Corrigindo meu e-mail",
        details: { guestEmail: "email-invalido" },
      });
    expect(invalidCorrection.status).toBe(422);

    const corrected = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: first.body.sessionId,
        message: "Corrigindo meu e-mail",
        details: {
          guestEmail: "ana.silva@example.com",
          guestName: "Ana Silva",
          checkInDate: dateFromToday(40),
          checkOutDate: dateFromToday(43),
        },
      });

    expect(corrected.status).toBe(201);
    expect(corrected.body.reservation.details.guestEmail).toBe(
      "ana.silva@example.com",
    );

    const secondUpdate = await request(app)
      .post("/api/reservation-requests")
      .send({
        sessionId: second.body.sessionId,
        message: "Minha reserva é para outra pessoa",
        details: { guestName: "Bruno Silva" },
      });
    expect(secondUpdate.status).toBe(200);
    expect(secondUpdate.body.missingFields).toContain("guestEmail");
    expect(readFileSync(dataFilePath, "utf8")).not.toContain("Bruno Silva");
  });

  it("rejeita dados inválidos sem criar uma solicitação", async () => {
    const response = await request(createApp(dataFilePath))
      .post("/api/reservation-requests")
      .send({
        message: "Quero fazer uma reserva",
        details: {
          guestName: "Ana",
          guestEmail: "email-invalido",
          checkInDate: "2026-02-31",
          checkOutDate: "2026-03-01",
          guestCount: 0,
        },
      });

    expect(response.status).toBe(422);
    expect(response.body.kind).toBe("invalid");
    expect(response.body.errors).toHaveLength(3);
    expect(readFileSync(dataFilePath, "utf8")).toBe("[]\n");
  });

  it("cria uma solicitação pendente e permite consultá-la", async () => {
    const app = createApp(dataFilePath);
    const created = await request(app)
      .post("/api/reservation-requests")
      .send({
        message: "Quero reservar para duas pessoas",
        details: {
          guestName: "Ana Silva",
          guestEmail: "ana@example.com",
          checkInDate: dateFromToday(30),
          checkOutDate: dateFromToday(33),
          guestCount: 2,
        },
      });

    expect(created.status).toBe(201);
    expect(created.body.reservation.status).toBe("pending_confirmation");
    expect(created.body.reservation.details.guestName).toBe("Ana Silva");

    const fetched = await request(app).get(
      `/api/reservation-requests/${created.body.reservation.id}`,
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.reservation.id).toBe(created.body.reservation.id);
  });

  it("rejeita uma saída que não seja posterior à entrada", async () => {
    const checkInDate = dateFromToday(30);
    const response = await request(createApp(dataFilePath))
      .post("/api/reservation-requests")
      .send({
        message: "Quero fazer uma reserva",
        details: {
          guestName: "Ana Silva",
          guestEmail: "ana@example.com",
          checkInDate,
          checkOutDate: checkInDate,
          guestCount: 1,
        },
      });

    expect(response.status).toBe(422);
    expect(response.body.errors).toContainEqual(
      expect.objectContaining({ field: "checkOutDate" }),
    );
    expect(readFileSync(dataFilePath, "utf8")).toBe("[]\n");
  });

  it("retorna 404 para uma solicitação inexistente", async () => {
    const response = await request(createApp(dataFilePath)).get(
      "/api/reservation-requests/nao-existe",
    );

    expect(response.status).toBe(404);
  });

  it("retorna erro JSON claro para um corpo malformado", async () => {
    const response = await request(createApp(dataFilePath))
      .post("/api/reservation-requests")
      .set("Content-Type", "application/json")
      .send('{"message":');

    expect(response.status).toBe(400);
    expect(response.body.error).toContain("JSON válido");
  });
});
