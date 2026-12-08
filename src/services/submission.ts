import {
  generateMessageIDV2,
  type AnyMessageContent,
  type BinaryNode,
} from "@whiskeysockets/baileys";
import type { EventEmitter } from "node:events";
import { HttpError } from "../error.js";
/** Only the socket operations required to submit and observe an acknowledgement. */
export interface SendingSocket {
  ws: Pick<EventEmitter, "on" | "off">;
  sendMessage(
    jid: string,
    content: AnyMessageContent,
    options: { messageId: string },
  ): Promise<unknown>;
}
/**
 * Send once and wait for WhatsApp to acknowledge the matching message ID.
 * Success confirms submission, not recipient delivery or reading. A timeout leaves
 * submission uncertain, so this function deliberately does not retry.
 * @param timeoutMs Acknowledgement deadline, measured after the send operation finishes.
 */
export async function submitMessage(
  sock: SendingSocket,
  jid: string,
  content: AnyMessageContent,
  timeoutMs = 15_000,
) {
  const id = generateMessageIDV2();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAck: (node: BinaryNode) => void;
  let onClose: () => void;
  // Register before sending so a fast acknowledgement cannot be missed.
  const ack = new Promise<HttpError | undefined>((resolve) => {
    onAck = ({ attrs }) => {
      if (attrs.id !== id) return;
      if (attrs.error)
        resolve(new HttpError(502, "WhatsApp rejected message submission", true, "WHATSAPP_SUBMISSION_REJECTED"));
      else resolve(undefined);
    };
    onClose = () =>
      resolve(
        new HttpError(503, "WhatsApp disconnected; submission unconfirmed", false, "WHATSAPP_SUBMISSION_UNCONFIRMED"),
      );
    sock.ws.on("CB:ack,class:message", onAck);
    sock.ws.on("close", onClose);
  });
  try {
    // Do not return while Baileys may still submit the message, including while
    // it is downloading or uploading media. The listener captures early acks.
    await sock.sendMessage(jid, content, { messageId: id });
    const result = await Promise.race([
      ack,
      new Promise<HttpError>((resolve) => {
        timer = setTimeout(
          () => resolve(new HttpError(
            504,
            "WhatsApp acknowledgement timed out; submission unconfirmed",
            false,
            "WHATSAPP_SUBMISSION_UNCONFIRMED",
          )),
          timeoutMs,
        );
      }),
    ]);
    if (result) throw result;
    return { id, status: "acknowledged" as const };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "WhatsApp message submission failed; submission unconfirmed", false, "WHATSAPP_SUBMISSION_UNCONFIRMED");
  } finally {
    // Release per-request listeners and timers on success, rejection, or timeout.
    clearTimeout(timer);
    sock.ws.off("CB:ack,class:message", onAck!);
    sock.ws.off("close", onClose!);
  }
}
