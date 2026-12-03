"use client";
import Link from "next/link";
import { useState } from "react";
import { dt, money, ORDER_STATUSES, useApi } from "@/lib/api";
import { Badge, Btn, Card, Err, Input, Table } from "@/components/ui";

export default function Orders() {
  const [search, setSearch] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const { data, meta, error } = useApi<any[]>(`/orders?page=${page}&search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`);
  return (<>
    <h1 className="text-xl font-bold">Orders</h1>
    <Card><div className="mb-3 grid gap-2 md:grid-cols-2"><Input placeholder="Search order ID, name or WhatsApp number" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <select className="rounded-lg border px-3 py-1.5 text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      <Err msg={error} />
      <Table head={["Order", "Customer", "Items", "Total", "Status", "Payment", "Placed"]}>
        {(data ?? []).map((o) => <tr key={o._id}><td className="px-2 py-2"><Link className="text-brand-700 underline" href={`/orders/${o.orderId}`}>#{o.orderId}</Link></td>
          <td className="px-2">{o.customer?.name ?? o.delivery?.name}<div className="text-xs text-gray-500">+{o.customer?.whatsappNumber}</div></td><td className="px-2">{o.items.length}</td><td className="px-2">{money(o.totalAmount)}</td>
          <td className="px-2"><Badge s={o.orderStatus} /></td><td className="px-2"><Badge s={o.paymentStatus} /></td><td className="px-2">{dt(o.createdAt)}</td></tr>)}
      </Table>
      <div className="mt-3 flex items-center gap-2 text-sm"><Btn disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Btn><span>Page {page} · {meta?.total ?? 0} orders</span><Btn disabled={page * (meta?.limit ?? 20) >= (meta?.total ?? 0)} onClick={() => setPage(page + 1)}>Next</Btn></div>
    </Card></>);
}
