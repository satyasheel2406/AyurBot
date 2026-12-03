import { canTransition, OrderStatus } from "@ayu/shared";
import { Cart, Counter, Order, OrderHistory, Package, Payment } from "../models";
import { AppError } from "../utils/http";
import { priceCart } from "./cart";
import { notify } from "./notifier";
import { computeTotals, r2 } from "./pricing";
import { getSettings } from "./settings";

export type Actor = { id?: string; email?: string; role?: string };
export const actorName = (a: Actor | string) => (typeof a === "string" ? a : a.email ?? "admin");
export const recordHistory = (orderId: string, prev: string | null, next: string, by: string, notes?: string) =>
  OrderHistory.create({ orderId, previousStatus: prev ?? undefined, newStatus: next, changedBy: by, notes });

export async function nextOrderId() {
  const c = await Counter.findOneAndUpdate({ _id: "order" }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return `AYU${1000 + c!.seq}`;
}
export async function findOrder(idOrOid: string) {
  const o = /^[a-f\d]{24}$/i.test(idOrOid) ? await Order.findById(idOrOid) : await Order.findOne({ orderId: idOrOid.replace(/^#/, "").toUpperCase() });
  if (!o) throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  return o;
}

export async function transition(order: any, to: OrderStatus, by: string, notes?: string) {
  const from = order.orderStatus as OrderStatus;
  if (from === to) return order;
  if (!canTransition(from, to)) throw new AppError(409, "INVALID_TRANSITION", `Cannot move order from "${from}" to "${to}"`);
  order.orderStatus = to;
  await order.save();
  await recordHistory(order.orderId, from, to, by, notes);
  return order;
}

export async function createOrderFromCart(customer: any, delivery: { name: string; address: string; city: string; state: string; pincode: string; contact: string }) {
  const cart = await Cart.findOne({ customer: customer._id });
  if (!cart || !cart.items.length) throw new AppError(409, "EMPTY_CART", "Your cart is empty");
  const priced = await priceCart(cart);
  if (!priced.lines.length) throw new AppError(409, "EMPTY_CART", "None of the books in your cart are available");
  const key = `${customer._id}:${cart.version}`; // same cart snapshot can only ever become one order
  const dup = await Order.findOne({ idempotencyKey: key });
  if (dup) return { order: dup, duplicate: true };

  customer.set({ name: delivery.name, address: delivery.address, city: delivery.city, state: delivery.state, pincode: delivery.pincode });
  await customer.save();
  let order: any;
  try {
    order = await Order.create({
      orderId: await nextOrderId(), customer: customer._id, delivery, idempotencyKey: key,
      items: priced.lines.map((l) => ({ book: l.book, title: l.title, author: l.author, unitPrice: l.unitPrice, originalUnitPrice: l.unitPrice, quantity: l.quantity })),
      subtotal: priced.subtotal, comboDiscount: priced.comboDiscount, deliveryCharge: priced.deliveryCharge, totalAmount: priced.totalAmount,
      orderStatus: "Pending Availability Confirmation", source: "whatsapp",
    });
  } catch (e: any) {
    if (e?.code === 11000) { const again = await Order.findOne({ idempotencyKey: key }); if (again) return { order: again, duplicate: true }; }
    throw e;
  }
  cart.items = []; cart.version += 1; await cart.save();
  await recordHistory(order.orderId, null, order.orderStatus, "customer", "Order placed via WhatsApp");
  await notify("order_received", order);
  await notify("admin_new_order", order);
  return { order, duplicate: false };
}

export interface AvailabilityInput {
  items?: Array<{ itemId: string; available?: boolean; unitPrice?: number; quantity?: number }>;
  deliveryCharge?: number; comboDiscount?: number; expectedDispatch?: Date; notes?: string; sendToCustomer?: boolean;
}
export async function applyAvailability(order: any, input: AvailabilityInput, actor: Actor) {
  if (!["Pending Availability Confirmation", "Awaiting Customer Confirmation", "Awaiting Payment"].includes(order.orderStatus))
    throw new AppError(409, "NOT_EDITABLE", `Order cannot be revised while "${order.orderStatus}"`);
  const by = actorName(actor); const changes: string[] = [];
  const priceTouched = input.deliveryCharge !== undefined || input.comboDiscount !== undefined || (input.items ?? []).some((i) => i.unitPrice !== undefined);
  if (priceTouched && actor.role !== "admin") throw new AppError(403, "FORBIDDEN", "Only an admin can change prices or charges");

  for (const u of input.items ?? []) {
    const it = order.items.id(u.itemId);
    if (!it) throw new AppError(404, "ITEM_NOT_FOUND", "Order item not found");
    if (u.available !== undefined && u.available !== it.available) { it.available = u.available; changes.push(`${it.title}: ${u.available ? "available" : "UNAVAILABLE"}`); }
    if (u.unitPrice !== undefined && u.unitPrice !== it.unitPrice) { changes.push(`${it.title}: price ${it.unitPrice} -> ${u.unitPrice}`); it.unitPrice = u.unitPrice; }
    if (u.quantity !== undefined && u.quantity !== it.quantity) { changes.push(`${it.title}: qty ${it.quantity} -> ${u.quantity}`); it.quantity = u.quantity; }
  }
  const live = order.items.filter((i: any) => i.available);
  if (!live.length) throw new AppError(409, "NO_ITEMS", "All items are unavailable - cancel the order instead");
  const s = await getSettings();
  const packages = (await Package.find({ active: true })).map((p) => ({ bookIds: p.books.map(String), discountAmount: p.discountAmount }));
  const t = computeTotals(live.map((i: any) => ({ bookId: String(i.book), unitPrice: i.unitPrice, quantity: i.quantity })), { deliveryCharge: s.deliveryCharge, freeDeliveryAbove: s.freeDeliveryAbove, packages });
  const combo = input.comboDiscount ?? t.comboDiscount; const delivery = input.deliveryCharge ?? t.deliveryCharge;
  if (input.deliveryCharge !== undefined && input.deliveryCharge !== order.deliveryCharge) changes.push(`delivery ${order.deliveryCharge} -> ${delivery}`);
  Object.assign(order, { subtotal: t.subtotal, comboDiscount: combo, deliveryCharge: delivery, totalAmount: r2(t.subtotal - combo + delivery) });
  order.availabilityConfirmed = true;
  order.customerConfirmation = { status: "pending" };
  order.paymentStatus = undefined;
  if (input.expectedDispatch) order.shippingDetails.expectedDispatch = input.expectedDispatch;
  const note = [input.notes, changes.length ? `Changes: ${changes.join("; ")}` : "Availability confirmed"].filter(Boolean).join(" | ");
  if (order.orderStatus !== "Awaiting Customer Confirmation") await transition(order, "Awaiting Customer Confirmation", by, note);
  else { await order.save(); await recordHistory(order.orderId, order.orderStatus, order.orderStatus, by, note); }
  if (input.sendToCustomer !== false) await notify("revised_summary", order);
  return order;
}

/** Customer (or admin on their behalf) accepts the final summary => payment can start. */
export async function acceptRevision(order: any, by: string) {
  if (order.orderStatus !== "Awaiting Customer Confirmation") throw new AppError(409, "NOT_AWAITING_CONFIRMATION", "This order is not waiting for your confirmation");
  order.customerConfirmation = { status: "accepted", at: new Date() };
  order.paymentStatus = "Awaiting Payment";
  await transition(order, "Awaiting Payment", by, "Customer accepted final order summary");
  await notify("payment_request", order);
  return order;
}

export async function cancelOrder(order: any, by: string, reason?: string) {
  const hadVerifiedPayment = order.paymentStatus === "Payment Verified";
  order.cancelReason = reason;
  if (order.customerConfirmation?.status === "pending" && by === "customer") order.customerConfirmation = { status: "declined", at: new Date() };
  await transition(order, "Cancelled", by, reason ?? "Cancelled" + (hadVerifiedPayment ? " (verified payment exists - refund required)" : ""));
  await Payment.updateMany({ orderId: order.orderId, status: "Payment Verification Pending" },
    { $set: { status: "Payment Rejected", isActive: false, rejectionReason: "Order cancelled" }, $push: { auditLog: { action: "auto-rejected: order cancelled", by } } });
  await notify("cancelled", order);
  return order;
}
export async function markProcessing(order: any, by: string) {
  await transition(order, "Processing", by); await notify("processing", order); return order;
}
export async function dispatchOrder(order: any, by: string, d: { courier: string; trackingNumber?: string; trackingUrl?: string; expectedDelivery?: Date }) {
  Object.assign(order.shippingDetails, d, { dispatchedAt: order.shippingDetails.dispatchedAt ?? new Date() });
  const was = order.orderStatus;
  if (was === "Dispatched") { await order.save(); await recordHistory(order.orderId, was, was, by, "Shipping details updated"); }
  else await transition(order, "Dispatched", by, `Courier: ${d.courier}`);
  await notify("dispatched", order); return order;
}
export async function deliverOrder(order: any, by: string) {
  order.shippingDetails.deliveredAt = new Date();
  await transition(order, "Delivered", by); await notify("delivered", order); return order;
}
export async function refundOrder(order: any, by: string, r: { amount: number; reference?: string; notes?: string }) {
  if (order.paymentStatus !== "Payment Verified") throw new AppError(409, "NOTHING_TO_REFUND", "Only orders with a verified payment can be refunded");
  if (r.amount > order.totalAmount) throw new AppError(400, "REFUND_TOO_HIGH", "Refund exceeds order total");
  order.refund = { ...r, by, at: new Date() }; order.paymentStatus = "Refunded";
  await transition(order, "Refunded", by, `Refunded INR ${r.amount}${r.reference ? ` ref ${r.reference}` : ""}`);
  await Payment.updateMany({ orderId: order.orderId, status: "Payment Verified" }, { $set: { status: "Refunded" }, $push: { auditLog: { action: "refunded", by, notes: r.notes } } });
  await notify("refunded", order); return order;
}
