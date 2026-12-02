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
