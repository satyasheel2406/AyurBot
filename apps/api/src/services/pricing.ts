export interface Line { bookId: string; unitPrice: number; quantity: number }
export interface PackageDef { bookIds: string[]; discountAmount: number }
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Pure price calculation. The backend always recomputes totals; clients never supply prices. */
export function computeTotals(lines: Line[], opts: { deliveryCharge: number; freeDeliveryAbove?: number | null; packages?: PackageDef[] }) {
  const subtotal = r2(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
  let combo = 0;
  for (const p of opts.packages ?? []) {
    if (!p.bookIds.length) continue;
    const sets = Math.min(...p.bookIds.map((id) => lines.find((l) => l.bookId === id)?.quantity ?? 0));
    if (sets > 0) combo += p.discountAmount * sets;
  }
  const comboDiscount = r2(Math.min(combo, subtotal));
  const net = r2(subtotal - comboDiscount);
  const free = opts.freeDeliveryAbove != null && opts.freeDeliveryAbove > 0 && net >= opts.freeDeliveryAbove;
  const deliveryCharge = lines.length === 0 || free ? 0 : r2(opts.deliveryCharge);
  return { subtotal, comboDiscount, deliveryCharge, totalAmount: r2(net + deliveryCharge) };
}
