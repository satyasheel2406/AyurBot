"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { API_URL, api, dt, money, useApi } from "@/lib/api";
import { Badge, Btn, Card, Err, Input, Table } from "@/components/ui";

export default function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useApi<any>(`/orders/${id}`);
  const [items, setItems] = useState<any[]>([]); const [delivery, setDelivery] = useState(""); const [dispatchDate, setDispatchDate] = useState(""); const [notes, setNotes] = useState("");
  const [ship, setShip] = useState({ courier: "", trackingNumber: "", trackingUrl: "", expectedDelivery: "" }); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { if (data) { setItems(data.order.items.map((i: any) => ({ ...i }))); setDelivery(String(data.order.deliveryCharge)); } }, [data]);
  if (error) return <Err msg={error} />; if (!data) return <p>Loading…</p>;
  const { order: o, history, payments, customer } = data;

  async function run(fn: () => Promise<any>, ok: string) { setErr(""); setMsg(""); try { await fn(); setMsg(ok); reload(); } catch (e: any) { setErr(e.message); } }
  const post = (p: string, body?: any) => api(`/orders/${o.orderId}${p}`, { method: "POST", body: body ?? {} });
  const editable = ["Pending Availability Confirmation", "Awaiting Customer Confirmation", "Awaiting Payment"].includes(o.orderStatus);
  const upd = (i: number, patch: any) => setItems(items.map((x, n) => (n === i ? { ...x, ...patch } : x)));

  return (<>
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold">Order #{o.orderId}</h1><Badge s={o.orderStatus} /><Badge s={o.paymentStatus} /></div>
    <Err msg={err} />{msg && <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">{msg}</p>}
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <Card title="Items, availability & prices">
          <Table head={["Book", "Available", "Unit ₹", "Qty", "Line"]}>
            {items.map((it, i) => <tr key={it._id}><td className="px-2 py-2">{it.title}<div className="text-xs text-gray-500">{it.author}</div></td>
              <td className="px-2"><input type="checkbox" disabled={!editable} checked={it.available} onChange={(e) => upd(i, { available: e.target.checked })} /></td>
              <td className="px-2"><input type="number" min={0} disabled={!editable} className="w-24 rounded border px-2 py-1" value={it.unitPrice} onChange={(e) => upd(i, { unitPrice: Number(e.target.value) })} /></td>
              <td className="px-2"><input type="number" min={1} disabled={!editable} className="w-16 rounded border px-2 py-1" value={it.quantity} onChange={(e) => upd(i, { quantity: Number(e.target.value) })} /></td>
              <td className="px-2">{it.available ? money(it.unitPrice * it.quantity) : "—"}</td></tr>)}
          </Table>
          <p className="mt-2 text-sm">Subtotal {money(o.subtotal)} · Combo −{money(o.comboDiscount)} · Delivery {money(o.deliveryCharge)} · <b>Total {money(o.totalAmount)}</b></p>
          {editable && <div className="mt-3 grid gap-2 md:grid-cols-3"><Input label="Delivery charge ₹" type="number" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
            <Input label="Expected dispatch" type="date" value={dispatchDate} onChange={(e) => setDispatchDate(e.target.value)} /><Input label="Note (internal)" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>}
          {editable && <div className="mt-3 flex flex-wrap gap-2"><Btn tone="primary" onClick={() => run(() => api(`/orders/${o.orderId}/availability`, { method: "PATCH", body: {
            items: items.map((i) => ({ itemId: i._id, available: i.available, unitPrice: i.unitPrice, quantity: i.quantity })), deliveryCharge: Number(delivery),
            ...(dispatchDate ? { expectedDispatch: dispatchDate } : {}), ...(notes ? { notes } : {}) } }), "Revised summary saved and sent to the customer on WhatsApp")}>Confirm availability &amp; send to customer</Btn>
            {o.orderStatus === "Awaiting Customer Confirmation" && <Btn onClick={() => confirm("Mark as accepted (e.g. customer agreed by phone)? The payment QR will be sent.") && run(() => post("/customer-accepted"), "Marked accepted; QR sent")}>Customer accepted offline</Btn>}</div>}
        </Card>
        <Card title="Payments">{payments.length === 0 ? <p className="text-sm text-gray-500">No payment submitted yet.</p> :
          <Table head={["Reference", "Amount", "Status", "Screenshot", "Audit"]}>{payments.map((p: any) => <tr key={p._id}><td className="px-2 py-2 font-mono">{p.transactionReference}</td><td className="px-2">{money(p.amount)}</td><td className="px-2"><Badge s={p.status} />{p.rejectionReason && <div className="text-xs">{p.rejectionReason}</div>}</td>
            <td className="px-2">{p.screenshotUrl ? <a className="text-brand-700 underline" target="_blank" href={`${API_URL}/api/payments/${p._id}/screenshot`}>View</a> : "—"}</td>
            <td className="px-2 text-xs">{p.auditLog.map((a: any, i: number) => <div key={i}>{dt(a.at)} · {a.action} · {a.by}</div>)}</td></tr>)}</Table>}
          <p className="mt-2 text-xs text-gray-500">Verify or reject on the Payments page after checking your bank/UPI app.</p></Card>
        <Card title="History"><ul className="space-y-1 text-sm">{history.map((h: any) => <li key={h._id}><span className="text-gray-500">{dt(h.createdAt)}</span> · {h.previousStatus ? `${h.previousStatus} → ` : ""}<b>{h.newStatus}</b> · {h.changedBy}{h.notes ? ` — ${h.notes}` : ""}</li>)}</ul></Card>
      </div>
      <div className="space-y-4">
        <Card title="Customer"><p className="text-sm">{o.delivery.name}<br />{o.delivery.address}<br />{o.delivery.city}, {o.delivery.state} - {o.delivery.pincode}<br />Contact: +{o.delivery.contact}<br />WhatsApp: +{customer?.whatsappNumber}</p></Card>
        <Card title="Shipping">
          {["Payment Verified", "Processing", "Dispatched"].includes(o.orderStatus) && <div className="space-y-2">
            {o.orderStatus === "Payment Verified" && <Btn onClick={() => run(() => post("/processing"), "Marked processing")}>Mark processing</Btn>}
            {["Processing", "Dispatched"].includes(o.orderStatus) && <>
              <Input label="Courier" value={ship.courier} onChange={(e) => setShip({ ...ship, courier: e.target.value })} /><Input label="Tracking number" value={ship.trackingNumber} onChange={(e) => setShip({ ...ship, trackingNumber: e.target.value })} />
              <Input label="Tracking URL" value={ship.trackingUrl} onChange={(e) => setShip({ ...ship, trackingUrl: e.target.value })} /><Input label="Expected delivery" type="date" value={ship.expectedDelivery} onChange={(e) => setShip({ ...ship, expectedDelivery: e.target.value })} />
              <Btn tone="primary" onClick={() => run(() => post("/dispatch", { courier: ship.courier, trackingNumber: ship.trackingNumber || undefined, trackingUrl: ship.trackingUrl, expectedDelivery: ship.expectedDelivery || undefined }), "Dispatched; customer notified")}>{o.orderStatus === "Dispatched" ? "Update & notify" : "Mark dispatched"}</Btn></>}
            {o.orderStatus === "Dispatched" && <Btn onClick={() => confirm("Mark as delivered?") && run(() => post("/deliver"), "Marked delivered")}>Mark delivered</Btn>}</div>}
          {o.shippingDetails?.courier && <p className="mt-2 text-sm">{o.shippingDetails.courier} {o.shippingDetails.trackingNumber}</p>}
        </Card>
        <Card title="Cancel / refund"><div className="space-y-2">
          <Btn tone="danger" onClick={() => { const r = prompt("Reason for cancelling (sent to customer):"); if (r) run(() => post("/cancel", { reason: r }), "Order cancelled"); }}>Cancel order</Btn>
          {o.paymentStatus === "Payment Verified" && <Btn tone="danger" onClick={() => { const a = prompt(`Refund amount (max ${o.totalAmount}):`, String(o.totalAmount)); if (!a) return; const ref = prompt("Refund UPI reference (optional):") ?? ""; run(() => post("/refund", { amount: Number(a), reference: ref || undefined }), "Refund recorded"); }}>Record refund</Btn>}
          <p className="text-xs text-gray-500">Refunds are recorded here after you send the money manually.</p></div></Card>
      </div>
    </div></>);
}
