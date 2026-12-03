"use client";
import Link from "next/link";
import { dt, money, useApi } from "@/lib/api";
import { Badge, Card, Err, Table } from "@/components/ui";

export default function Dashboard() {
  const { data: d, error } = useApi<any>("/dashboard");
  if (error) return <Err msg={error} />; if (!d) return <p>Loading…</p>;
  const stats: [string, number | string][] = [["Total orders", d.totalOrders], ["Pending orders", d.pendingOrders], ["Awaiting availability", d.awaitingAvailability], ["Awaiting payment", d.awaitingPayment],
    ["Payments to verify", d.paymentsToVerify], ["Processing", d.processing], ["Dispatched", d.dispatched], ["Delivered", d.delivered], ["Verified revenue", money(d.revenue)]];
  return (<>
    <h1 className="text-xl font-bold">Dashboard</h1>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{stats.map(([k, v]) => <Card key={k}><div className="text-xs text-gray-500">{k}</div><div className="text-2xl font-bold">{v}</div></Card>)}</div>
    <Card title="Recent orders"><Table head={["Order", "Customer", "Total", "Status", "Placed"]}>
      {d.recent.map((o: any) => <tr key={o._id}><td className="px-2 py-2"><Link className="text-brand-700 underline" href={`/orders/${o.orderId}`}>#{o.orderId}</Link></td>
        <td className="px-2">{o.customer?.name ?? o.delivery?.name}</td><td className="px-2">{money(o.totalAmount)}</td><td className="px-2"><Badge s={o.orderStatus} /></td><td className="px-2">{dt(o.createdAt)}</td></tr>)}
    </Table></Card></>);
}
