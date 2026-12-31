import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { ApiError } from "./cookbook.ts";
export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  const cause = error.cause ?? error;
  const failure =
    error instanceof ApiError
      ? error
      : error instanceof ZodError
        ? new ApiError(422, "INVALID_INPUT", "Données invalides.")
        : cause.code === "P0001"
          ? new ApiError(409, "P0001", cause.message)
          : error.status === 413
            ? new ApiError(413, "TOO_LARGE", "Requête trop grande.")
            : error.status === 400
              ? new ApiError(400, "BAD_REQUEST", "Requête invalide.")
              : new ApiError(
                  503,
                  "UNAVAILABLE",
                  "Service temporairement indisponible.",
                );
  res
    .status(failure.status)
    .json({ error: { code: failure.code, message: failure.message } });
};
