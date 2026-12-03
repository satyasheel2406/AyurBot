"use client";
import Link from "next/link";
import { useState } from "react";
import { api, dt, money, useApi } from "@/lib/api";
import { Badge, Card, Err, Input, Table } from "@/components/ui";

export default function Customers() {
  const [search, setSearch] = useState(""); const { data, error } = useApi<any[]>(`/customers?search=${encodeURIComponent(search)}&limit=50`);
  const [open, setOpen] = useState<any>(null);
  async function view(id: string) { setOpen((await api(`/customers/${id}`)).data); }
  return (<>
    <h1 className="text-xl font-bold">Customers</h1>
    <Card><Input placeholder="Search name, number or city" value={search} onChange={(e) => setSearch(e.target.value)} /><Err msg={error} />
      <Table head={["Name", "WhatsApp", "Address", "Orders", "Verified purchases", ""]}>
        {(data ?? []).map((c) => <tr key={c._id}><td className="px-2 py-2">{c.name ?? c.profileName ?? "—"}</td><td className="px-2">+{c.whatsappNumber}</td><td className="px-2">{c.address ? `${c.address}, ${c.city}, ${c.state} ${c.pincode}` : "—"}</td>
          <td className="px-2">{c.orderCount}</td><td className="px-2">{money(c.totalPurchases)}</td><td className="px-2"><button className="underline" onClick={() => view(c._id)}>Orders</button></td></tr>)}
      </Table></Card>
    {open && <Card title={`Orders – ${open.customer.name ?? open.customer.whatsappNumber}`}><ul className="space-y-1 text-sm">{open.orders.map((o: any) => <li key={o._id}><Link className="text-brand-700 underline" href={`/orders/${o.orderId}`}>#{o.orderId}</Link> · {money(o.totalAmount)} · <Badge s={o.orderStatus} /> · {dt(o.createdAt)}</li>)}{!open.orders.length && <li>No orders.</li>}</ul></Card>}</>);
}
