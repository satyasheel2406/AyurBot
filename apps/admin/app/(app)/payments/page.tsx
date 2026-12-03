"use client";
import Link from "next/link";
import { useState } from "react";
import { API_URL, api, dt, money, useApi } from "@/lib/api";
import { Badge, Btn, Card, Err, Table } from "@/components/ui";

export default function Payments() {
  const [status, setStatus] = useState("Payment Verification Pending");
  const { data, error, reload } = useApi<any[]>(`/payments?status=${encodeURIComponent(status)}&limit=50`);
  const { data: sum } = useApi<any>("/payments/summary");
  const [err, setErr] = useState("");
  async function act(p: any, kind: "verify" | "reject") {
    setErr("");
    let body: any = { confirm: true };
    if (kind === "verify") { if (!confirm(`Verify payment ${p.transactionReference} for ${money(p.amount)}?\n\nOnly continue if you have SEEN this exact amount and reference in your bank/UPI app.`)) return; }
    else { const reason = prompt("Reason for rejecting (sent to the customer):"); if (!reason) return; body.reason = reason; }
    try { await api(`/payments/${p._id}/${kind}`, { method: "POST", body }); reload(); } catch (e: any) { setErr(e.message); }
  }
  return (<>
    <h1 className="text-xl font-bold">Payments</h1>
    <Card><p className="text-sm">Verified total: <b>{money(sum?.verifiedTotal)}</b> across {sum?.verifiedCount ?? 0} payments</p></Card>
    <Card right={<select className="rounded-lg border px-2 py-1 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>{["Payment Verification Pending", "Payment Verified", "Payment Rejected", "Refunded"].map((s) => <option key={s}>{s}</option>)}</select>} title="Submitted payments">
      <Err msg={error || err} />
      <Table head={["Order", "UPI reference", "Amount", "Submitted", "Screenshot", "Status", ""]}>
        {(data ?? []).map((p) => <tr key={p._id}><td className="px-2 py-2"><Link className="text-brand-700 underline" href={`/orders/${p.orderId}`}>#{p.orderId}</Link></td><td className="px-2 font-mono">{p.transactionReference}</td><td className="px-2">{money(p.amount)}</td><td className="px-2">{dt(p.createdAt)}</td>
          <td className="px-2">{p.screenshotUrl ? <a className="text-brand-700 underline" target="_blank" href={`${API_URL}/api/payments/${p._id}/screenshot`}>View</a> : "—"}</td><td className="px-2"><Badge s={p.status} /></td>
          <td className="flex gap-2 px-2 py-2">{p.status === "Payment Verification Pending" && <><Btn tone="primary" onClick={() => act(p, "verify")}>Verify</Btn><Btn tone="danger" onClick={() => act(p, "reject")}>Reject</Btn></>}</td></tr>)}
      </Table>
      <p className="mt-2 text-xs text-gray-500">A screenshot or customer-typed reference is never proof of payment. Verify against your own bank/UPI records.</p>
    </Card></>);
}
