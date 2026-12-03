import { config } from "../config";
import { logger } from "../utils/logger";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const configured = () => !!(config.WA_ACCESS_TOKEN && config.WA_PHONE_NUMBER_ID);
const graph = (p: string) => `https://graph.facebook.com/${config.WA_API_VERSION}/${p}`;
export type Btn = { id: string; title: string };
export type Row = { id: string; title: string; description?: string };

async function post(payload: Record<string, unknown>, attempt = 0): Promise<any> {
  if (!configured()) { logger.warn({ payload }, "WhatsApp not configured - message NOT sent"); return null; }
  const res = await fetch(graph(`${config.WA_PHONE_NUMBER_ID}/messages`), {
    method: "POST",
    headers: { Authorization: `Bearer ${config.WA_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
  });
  if (res.ok) return res.json();
  const body: any = await res.json().catch(() => ({}));
  if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(500 * 2 ** attempt); return post(payload, attempt + 1); }
  const err: any = new Error(`WhatsApp API ${res.status}: ${body?.error?.message ?? ""}`);
  err.status = res.status; err.code = body?.error?.code; throw err;
}

export const wa = {
  sendText: (to: string, body: string) => post({ to, type: "text", text: { body: trunc(body, 4000), preview_url: false } }),
  sendButtons: (to: string, body: string, buttons: Btn[]) => post({ to, type: "interactive", interactive: {
    type: "button", body: { text: trunc(body, 1000) },
    action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: trunc(b.title, 20) } })) } } }),
  sendList: (to: string, body: string, button: string, rows: Row[]) => post({ to, type: "interactive", interactive: {
    type: "list", body: { text: trunc(body, 1000) },
    action: { button: trunc(button, 20), sections: [{ title: "Options", rows: rows.slice(0, 10).map((r) => ({ id: r.id, title: trunc(r.title, 24), description: r.description ? trunc(r.description, 72) : undefined })) }] } } }),
  sendImage: (to: string, link: string, caption?: string) => post({ to, type: "image", image: { link, caption: trunc(caption ?? "", 1000) } }),
  sendTemplate: (to: string, name: string, params: string[]) => post({ to, type: "template", template: {
    name, language: { code: config.WA_TEMPLATE_LANG }, components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } }),
  async downloadMedia(mediaId: string): Promise<{ buffer: Buffer; mime: string } | null> {
    if (!configured()) return null;
    const h = { Authorization: `Bearer ${config.WA_ACCESS_TOKEN}` };
    const meta: any = await (await fetch(graph(mediaId), { headers: h })).json();
    if (!meta?.url) return null;
    const file = await fetch(meta.url, { headers: h });
    if (!file.ok) return null;
    return { buffer: Buffer.from(await file.arrayBuffer()), mime: meta.mime_type ?? "image/jpeg" };
  },
};
