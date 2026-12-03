import fs from "fs";
import path from "path";
import { Order, Payment } from "../models";
import { AppError } from "../utils/http";
import { extFor, privateDir, randomName } from "../utils/upload";
import { notify } from "./notifier";
import { recordHistory, transition } from "./orders";

export const normalizeRef = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
export const isValidRef = (s: string) => /^[A-Z0-9]{8,30}$/.test(s);

/** Customer submits a UPI reference. This never verifies anything - it only queues the payment for an admin. */
export async function submitReference(order: any, rawRef: string, screenshotPath?: string) {
  const ref = normalizeRef(rawRef);
  if (!isValidRef(ref)) throw new AppError(400, "BAD_REFERENCE", "That doesn't look like a UPI transaction reference (8-30 letters/digits).");
  if (order.orderStatus !== "Awaiting Payment") throw new AppError(409, "NOT_AWAITING_PAYMENT", `Order ${order.orderId} is not awaiting payment`);
  let payment: any;
  try {
    payment = await Payment.create({
      orderId: order.orderId, amount: order.totalAmount, transactionReference: ref, screenshotUrl: screenshotPath,
      status: "Payment Verification Pending", auditLog: [{ action: "reference submitted by customer", by: "customer", notes: screenshotPath ? "with screenshot" : undefined }],
    });
  } catch (e: any) {
    if (e?.code === 11000) throw new AppError(409, "DUPLICATE_REFERENCE", "This transaction reference has already been submitted.");
    throw e;
  }
  order.paymentStatus = "Payment Verification Pending";
  await transition(order, "Payment Verification Pending", "customer", `UPI ref ${ref} submitted`);
  await notify("payment_submitted", order, { payment });
  return payment;
}

export async function saveScreenshot(buffer: Buffer, mime: string) {
  const dir = privateDir("payments"); const name = randomName(extFor(mime));
  await fs.promises.writeFile(path.join(dir, name), buffer);
  return `payments/${name}`;
}
export async function attachScreenshot(paymentId: any, relPath: string) {
  await Payment.updateOne({ _id: paymentId }, { $set: { screenshotUrl: relPath }, $push: { auditLog: { action: "screenshot attached", by: "customer" } } });
}

async function pendingPayment(id: string) {
  const p = await Payment.findById(id);
  if (!p) throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found");
  if (p.status !== "Payment Verification Pending") throw new AppError(409, "NOT_PENDING", `Payment is already "${p.status}"`);
  const order = await Order.findOne({ orderId: p.orderId });
  if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  return { p, order };
}
/** Only called from an authenticated admin route. */
export async function verifyPayment(id: string, admin: { id: string; email: string }, notes?: string) {
  const { p, order } = await pendingPayment(id);
  if (p.amount !== order.totalAmount) throw new AppError(409, "AMOUNT_CHANGED", "Order total changed after this payment was submitted - review manually");
  Object.assign(p, { status: "Payment Verified", verifiedBy: admin.id, verifiedAt: new Date() });
  p.auditLog.push({ action: "verified", by: admin.email, notes });
  await p.save();
  order.paymentStatus = "Payment Verified";
  await transition(order, "Payment Verified", admin.email, `Payment ${p.transactionReference} verified`);
  await notify("payment_verified", order);
  return p;
}
export async function rejectPayment(id: string, admin: { id: string; email: string }, reason: string) {
  const { p, order } = await pendingPayment(id);
  Object.assign(p, { status: "Payment Rejected", isActive: false, rejectionReason: reason, verifiedBy: admin.id, verifiedAt: new Date() });
  p.auditLog.push({ action: "rejected", by: admin.email, notes: reason });
  await p.save();
  order.paymentStatus = "Payment Rejected";
  await transition(order, "Awaiting Payment", admin.email, `Payment ${p.transactionReference} rejected: ${reason}`);
  await notify("payment_rejected", order, { reason });
  return p;
}
export { recordHistory };
