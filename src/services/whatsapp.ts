import { waitForWhatsAppSocket } from "../whatsapp/baileys-client.js";
import { groupId } from "../config.js";
import { HttpError } from "../error.js";
import { submitMessage } from "./submission.js";
/** Submit text or one approved poster URL with its caption, without retries or fallback. */
export async function sendMessageToWhatsApp(
  userId: string,
  message: string,
  posterUrl?: string,
  signal?: AbortSignal,
  verifiedSocket?: Awaited<ReturnType<typeof waitForWhatsAppSocket>>,
) {
  const jid = groupId();
  const sock = verifiedSocket ?? await waitForWhatsAppSocket(userId, signal);
  if (signal?.aborted) throw new HttpError(503, "Request disconnected", true);
  // Baileys downloads and uploads the URL. The CMS already owns poster validation.
  const content = posterUrl
    ? {
        image: { url: posterUrl },
        caption: message,
      }
    : { text: message };
  return submitMessage(sock, jid, content);
}
