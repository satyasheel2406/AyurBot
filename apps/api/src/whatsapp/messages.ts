export const money = (n: number) => `₹${Number(n ?? 0).toLocaleString("en-IN")}`;
export const AVAIL_TEXT: Record<string, string> = {
  in_stock: "In stock", on_request: "Available on request (we arrange it from our suppliers)", unavailable: "Currently unavailable",
};
export function orderLines(order: any, onlyAvailable = false) {
  const items = onlyAvailable ? order.items.filter((i: any) => i.available) : order.items;
  return items.map((i: any, n: number) =>
    `${n + 1}. ${i.title}${i.available === false ? " ❌ (unavailable)" : ""} — ${i.quantity} × ${money(i.unitPrice)} = ${money(i.quantity * i.unitPrice)}`).join("\n");
}
export function totalsText(o: { subtotal: number; comboDiscount?: number; deliveryCharge: number; totalAmount: number }) {
  return [`Subtotal: ${money(o.subtotal)}`, o.comboDiscount ? `Combo discount: -${money(o.comboDiscount)}` : "", `Delivery: ${o.deliveryCharge ? money(o.deliveryCharge) : "Free"}`, `*Total: ${money(o.totalAmount)}*`].filter(Boolean).join("\n");
}
export const orderSummary = (o: any, onlyAvailable = false) => `${orderLines(o, onlyAvailable)}\n\n${totalsText(o)}`;
export const addressText = (d: any) => `${d.name}\n${d.address}\n${d.city}, ${d.state} - ${d.pincode}\nContact: +${d.contact}`;
export const fmtDate = (d?: Date) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
