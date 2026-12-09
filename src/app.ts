import express from "express";
import type { ErrorRequestHandler } from "express";
import { createReservationsRouter } from "./routes/reservations.routes.js";

function getErrorType(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    typeof error.type === "string"
  ) {
    return error.type;
  }
  return undefined;
}

export function createApp(
  dataFilePath?: string,
  sessionsFilePath?: string,
) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use(
    "/api/reservation-requests",
    createReservationsRouter(dataFilePath, sessionsFilePath),
  );
  app.use((_request, response) => {
    response.status(404).json({ error: "Rota não encontrada." });
  });
  const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    const type = getErrorType(error);
    if (type === "entity.parse.failed") {
      response.status(400).json({ error: "O corpo da requisição não contém JSON válido." });
      return;
    }
    if (type === "entity.too.large") {
      response.status(413).json({ error: "O corpo da requisição excede o limite permitido." });
      return;
    }

    console.error(error);
    response.status(500).json({ error: "Erro interno ao processar a requisição." });
  };
  app.use(errorHandler);

  return app;
}
