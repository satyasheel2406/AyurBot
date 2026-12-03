import crypto from "crypto";
import { Router } from "express";
import { config } from "../config";
import { ProcessedMessage } from "../models";
import { logger } from "../utils/logger";
import { handleInbound, Inbound } from "./bot";
import { wa } from "./client";

export function verifySignature(raw: Buffer | undefined, header: string | undefined, secret?: string) {
  if (!raw || !header || !secret) return false; // fail closed
  const expected = Buffer.from("sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header);
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

export function parseMessages(body: any): Inbound[] {
  const out: Inbound[] = [];
  for (const entry of body?.entry ?? []) for (const ch of entry.changes ?? []) {
    const v = ch.value; if (!v?.messages) continue;
    const names: Record<string, string> = Object.fromEntries((v.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]));
    for (const msg of v.messages) {
      const base = { from: String(msg.from), id: String(msg.id), name: names[msg.from] };
      if (msg.type === "text") out.push({ ...base, kind: "text", text: msg.text?.body });
      else if (msg.type === "interactive") out.push({ ...base, kind: "interactive", actionId: msg.interactive?.button_reply?.id ?? msg.interactive?.list_reply?.id });
      else if (msg.type === "image") out.push({ ...base, kind: "image", mediaId: msg.image?.id });
      else out.push({ ...base, kind: "other" });
    }
  }
  return out;
}

/** Exported separately so it can be tested without HTTP. Idempotent per WhatsApp message id. */
export async function processWebhookPayload(body: any) {
  for (const m of parseMessages(body)) {
    try { await ProcessedMessage.create({ wamid: m.id }); }
    catch (e: any) { if (e?.code === 11000) { logger.info({ id: m.id }, "duplicate webhook ignored"); continue; } throw e; }
    try { await handleInbound(m); }
    catch (err) {
      logger.error({ err, id: m.id }, "message handling failed");
      await ProcessedMessage.deleteOne({ wamid: m.id });
      await wa.sendText(m.from, "Sorry, something went wrong. Please try again, or send *Hi* for the menu.").catch(() => {});
    }
  }
}

export const webhookRouter = Router();
webhookRouter.get("/", (req, res) => {
  const { "hub.mode": mode, "hub.verify_token": token, "hub.challenge": challenge } = req.query as any;
  if (mode === "subscribe" && config.WA_VERIFY_TOKEN && token === config.WA_VERIFY_TOKEN) return res.status(200).send(String(challenge));
  res.sendStatus(403);
});
webhookRouter.post("/", (req, res) => {
  if (!verifySignature(req.rawBody, req.get("x-hub-signature-256"), config.WA_APP_SECRET)) return res.sendStatus(401);
  res.sendStatus(200); // acknowledge fast; Meta retries on slow responses
  processWebhookPayload(req.body).catch((err) => logger.error({ err }, "webhook processing failed"));
});
