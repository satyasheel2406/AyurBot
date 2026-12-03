"use client";
import { useEffect, useState } from "react";
import { API_URL, api, useApi } from "@/lib/api";
import { Btn, Card, Err, Input } from "@/components/ui";

export default function Settings() {
  const { data, reload } = useApi<any>("/settings"); const { data: wa } = useApi<any>("/settings/whatsapp-status");
  const [s, setS] = useState<any>(null); const [qr, setQr] = useState<File | null>(null); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { if (data) setS({ ...data }); }, [data]);
  if (!s) return <p>Loading…</p>;
  const f = (k: string) => ({ value: s[k] ?? "", onChange: (e: any) => setS({ ...s, [k]: e.target.value }) });
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setMsg("");
    try {
      await api("/settings", { method: "PUT", body: { storeName: s.storeName, contactPhone: s.contactPhone ?? "", contactEmail: s.contactEmail ?? "", supportText: s.supportText ?? "", deliveryCharge: Number(s.deliveryCharge ?? 0),
        freeDeliveryAbove: s.freeDeliveryAbove === "" || s.freeDeliveryAbove == null ? null : Number(s.freeDeliveryAbove), upiId: s.upiId ?? "", upiName: s.upiName ?? "", qrEnabled: !!s.qrEnabled,
        paymentInstructions: s.paymentInstructions ?? "", adminNotifyNumber: s.adminNotifyNumber ?? "", notifyOnNewOrder: !!s.notifyOnNewOrder } });
      if (qr) { const fd = new FormData(); fd.append("qr", qr); await api("/settings/qr", { method: "POST", form: fd }); setQr(null); }
      setMsg("Saved"); reload();
    } catch (x: any) { setErr(x.message); }
  }
  const tick = (b: boolean) => (b ? "✅" : "❌ missing");
  return (<>
    <h1 className="text-xl font-bold">Settings</h1><Err msg={err} />{msg && <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">{msg}</p>}
    <form onSubmit={save} className="space-y-4">
      <Card title="Store & delivery"><div className="grid gap-3 md:grid-cols-2"><Input label="Store name" {...f("storeName")} /><Input label="Support phone" {...f("contactPhone")} /><Input label="Support email" {...f("contactEmail")} />
        <Input label="Delivery charge ₹ (flat)" type="number" min={0} {...f("deliveryCharge")} /><Input label="Free delivery above ₹ (optional)" type="number" min={0} {...f("freeDeliveryAbove")} />
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-gray-600">Support message shown on WhatsApp</span><textarea className="w-full rounded-lg border px-3 py-1.5" rows={2} {...f("supportText")} /></label></div></Card>
      <Card title="UPI QR payment"><div className="grid gap-3 md:grid-cols-2"><Input label="UPI ID" {...f("upiId")} /><Input label="Account display name" {...f("upiName")} />
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-gray-600">Payment instructions</span><textarea className="w-full rounded-lg border px-3 py-1.5" rows={2} {...f("paymentInstructions")} /></label>
        <div className="text-sm">{s.upiQrImage ? <img src={`${API_URL}/uploads/${s.upiQrImage}`} alt="QR" className="mb-2 h-40 w-40 rounded border object-contain" /> : <p className="mb-2 text-gray-500">No QR uploaded.</p>}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setQr(e.target.files?.[0] ?? null)} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!s.qrEnabled} onChange={(e) => setS({ ...s, qrEnabled: e.target.checked })} />Enable QR payments</label></div></Card>
      <Card title="Notifications"><div className="grid gap-3 md:grid-cols-2"><Input label="Your WhatsApp number for alerts (digits, with country code e.g. 91…)" {...f("adminNotifyNumber")} />
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={!!s.notifyOnNewOrder} onChange={(e) => setS({ ...s, notifyOnNewOrder: e.target.checked })} />Alert me on new orders &amp; payment submissions</label></div>
        <p className="mt-2 text-xs text-gray-500">Send "Hi" to the bot from that number once a day (or set up an approved template) so WhatsApp allows alerts to be delivered.</p></Card>
      <Btn tone="primary">Save settings</Btn></form>
    <Card title="WhatsApp configuration status (set in API environment variables)">{wa ? <ul className="text-sm"><li>Access token: {tick(wa.accessToken)}</li><li>Phone number ID: {tick(wa.phoneNumberId)}</li><li>Verify token: {tick(wa.verifyToken)}</li><li>App secret: {tick(wa.appSecret)}</li>
      <li>Out-of-window template: {wa.updateTemplate ? "✅" : "⚠️ not set (updates after 24h silence won't be delivered)"}</li><li>Webhook URL for Meta: <code>{wa.webhookUrl}</code></li></ul> : "…"}</Card></>);
}
