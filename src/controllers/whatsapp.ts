import { sendMessageToWhatsApp } from "../services/whatsapp.js";
import type { RequestHandler } from "express";
export const sendAnnouncement: RequestHandler = async (req, res) => {
  if (res.locals.requestSignal?.aborted) return;
  const result = await sendMessageToWhatsApp(
    res.locals.auth.userId,
    req.body.message,
    req.body.mediaUrl,
    res.locals.requestSignal,
    res.locals.publisherSocket,
  );
  if (res.locals.requestSignal?.aborted || res.headersSent) return;
  res.status(200).json({ success: true, message: result });
};
