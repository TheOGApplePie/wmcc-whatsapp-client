import type { ErrorRequestHandler, RequestHandler } from "express";
import { validationResult } from "express-validator";

/** Expected failure with a client-safe message and an HTTP status. */
export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public retryable?: boolean,
    public code?: string,
  ) {
    super(message);
  }
}
/** Translate failures to HTTP responses without exposing unexpected internal errors. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent || res.destroyed) return;
  const status =
    err instanceof HttpError
      ? err.statusCode
      : err?.type === "entity.parse.failed"
        ? 400
        : err?.type === "entity.too.large"
          ? 413
          : 500;
  res.status(status).json({
    success: false,
    message: status === 500 ? "Internal server error" : err.message,
    ...(err instanceof HttpError && err.code ? { code: err.code } : {}),
    ...(err instanceof HttpError && err.retryable !== undefined ? { retryable: err.retryable } : {}),
  });
};
/** Stop the request before sending if any route validator rejected its content. */
export const handleValidationErrors: RequestHandler = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res
      .status(400)
      .json({
        success: false,
        message: "Invalid publishing request",
        retryable: false,
        errors: errors.array(),
      });
    return;
  }
  next();
};
