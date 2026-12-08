import type { RequestHandler } from "express";

/** Bound the HTTP response; an already-started Baileys send cannot be cancelled. */
export function publishDeadline(timeoutMs = 60_000): RequestHandler {
  return (req, res, next) => {
    const controller = new AbortController();
    res.locals.requestSignal = controller.signal;
    const isPublish = req.method === "POST" &&
      /^\/api\/whatsapp\/(?:publish|announcement)\/?$/i.test(req.path);
    const timer = isPublish ? setTimeout(() => {
      controller.abort();
      if (!res.headersSent && !res.destroyed) {
        res.status(504).json({
          success: false,
          message: "WhatsApp request timed out; submission unconfirmed. Check WhatsApp before sending again; an in-progress send may still complete.",
          retryable: false,
          code: "WHATSAPP_SUBMISSION_UNCONFIRMED",
        });
      }
    }, timeoutMs) : undefined;
    const cleanup = () => { clearTimeout(timer); controller.abort(); };
    res.once("finish", cleanup);
    res.once("close", cleanup);
    next();
  };
}
