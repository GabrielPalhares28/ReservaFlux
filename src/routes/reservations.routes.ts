import { Router } from "express";
import {
  getReservationRequest,
  submitReservationRequest,
} from "../services/reservations.service.js";

export function createReservationsRouter(filePath?: string): Router {
  const router = Router();

  router.post("/", (request, response) => {
    const result = submitReservationRequest(request.body, filePath);

    if (result.kind === "needs_information") {
      response.status(200).json(result);
      return;
    }

    if (result.kind === "invalid") {
      response.status(422).json(result);
      return;
    }

    response.status(201).json(result);
  });

  router.get("/:id", (request, response) => {
    const reservation = getReservationRequest(request.params.id, filePath);
    if (!reservation) {
      response.status(404).json({
        error: "Solicitação de reserva não encontrada.",
      });
      return;
    }

    response.status(200).json({ kind: "found", reservation });
  });

  return router;
}
