import { config } from "../config";
import { Conversation, Customer } from "../models";
import { Notifier, NotifyEvent } from "../services/notifier";
import { getSettings } from "../services/settings";
import { logger } from "../utils/logger";
import { wa } from "./client";
import { addressText, fmtDate, money, orderSummary } from "./messages";

const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, " | ").replace(/ {4,}/g, "   ");
const inWindow = (c: any) => !!c?.lastInboundAt && Date.now() - new Date(c.lastInboundAt).getTime() < 24 * 3600 * 1000;

/**
 * Meta only allows free-form messages within 24h of the customer's last message.
 * Outside it we fall back to ONE approved utility template (WA_UPDATE_TEMPLATE, single {{1}} variable).
 */
async function deliver(to: string, freeform: () => Promise<unknown>, fallbackText: string) {
  const c = await Customer.findOne({ whatsappNumber: to });
  if (inWindow(c)) {
    try { return await freeform(); }
    catch (e: any) { if (e?.code !== 131047) throw e; } // 131047 = re-engagement required -> use template
  }
  if (config.WA_UPDATE_TEMPLATE) return wa.sendTemplate(to, config.WA_UPDATE_TEMPLATE, [oneLine(fallbackText)]);
  logger.warn({ to }, "Outside 24h window and WA_UPDATE_TEMPLATE not set - message not delivered");
}
const text = (to: string, body: string, hint = "") => deliver(to, () => wa.sendText(to, body), body + hint);
const REPLY_HI = " Reply 'Hi' to continue on WhatsApp.";

async function sendPaymentRequest(order: any) {
  const s = await getSettings(); const to = (await Customer.findById(order.customer))!.whatsappNumber;
  const head = `Your order #${order.orderId} is confirmed.\n\nAmount to pay: ${money(order.totalAmount)}`;
  if (!s.qrEnabled || !s.upiQrImage) {
    await text(to, `${head}\n\nOur team will share payment details with you shortly.`, REPLY_HI);
    await notifyAdmin(`Order #${order.orderId} is awaiting payment but UPI QR payments are disabled / no QR uploaded in Settings.`);
    return;
  }
  const caption = [head, "", "Please scan the attached UPI QR code and complete the payment.",
    s.upiId ? `UPI ID: ${s.upiId}${s.upiName ? ` (${s.upiName})` : ""}` : "", s.paymentInstructions ?? "",
    "", "After payment, send your UPI transaction reference number here.", "Your order will be processed after payment verification."].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
  await deliver(to, () => wa.sendImage(to, `${config.PUBLIC_API_URL}/uploads/${s.upiQrImage}`, caption), `${head}. Reply 'Hi', open My Orders and tap 'I've paid' after payment.`);
  await Conversation.updateOne({ wa: to }, { $set: { state: "AWAIT_TXN_REF", data: { orderId: order.orderId } } }, { upsert: true });
}
async function notifyAdmin(body: string) {
  const s = await getSettings();
  if (!s.adminNotifyNumber || !s.notifyOnNewOrder) { logger.info({ body }, "admin notification (no admin number configured)"); return; }
  await text(s.adminNotifyNumber, body);
}

export const whatsappNotifier: Notifier = {
  async send(event: NotifyEvent, order: any, extra?: any) {
    const cust = await Customer.findById(order.customer); const to = cust?.whatsappNumber;
    const id = `#${order.orderId}`;
    switch (event) {
      case "admin_new_order": return notifyAdmin(`🆕 New order ${id}: ${order.items.length} item(s), ${money(order.totalAmount)}. Open the admin dashboard to confirm availability.`);
      case "payment_submitted": return notifyAdmin(`💳 Payment reference submitted for ${id} (${money(order.totalAmount)}): ${extra?.payment?.transactionReference}. Please verify in the dashboard.`);
      case "order_received":
        return to && text(to, `Thank you for your order!\n\nOrder ID: ${id}\n\n${orderSummary(order)}\n\nYour order has been received. We will check book availability with our suppliers and confirm the final amount shortly.`, REPLY_HI);
      case "revised_summary": {
        if (!to) return;
        const unavailable = order.items.filter((i: any) => !i.available);
        const body = `Update on your order ${id} 📚\n\n${unavailable.length ? `Unavailable: ${unavailable.map((i: any) => i.title).join(", ")}\n\n` : "Good news - your books are available!\n\n"}${orderSummary(order, true)}${order.shippingDetails?.expectedDispatch ? `\n\nExpected dispatch: ${fmtDate(order.shippingDetails.expectedDispatch)}` : ""}\n\n${unavailable.length ? "Would you like to continue with the available books?" : "Please confirm to proceed to payment."}`;
        return deliver(to, () => wa.sendButtons(to, body, [{ id: `order:accept:${order.orderId}`, title: "Continue" }, { id: `order:decline:${order.orderId}`, title: "Cancel order" }]),
          `Your order ${id} has been updated. New total ${money(order.totalAmount)}.${REPLY_HI} Then open My Orders to continue or cancel.`);
      }
      case "payment_request": return sendPaymentRequest(order);
      case "payment_verified": return to && text(to, `✅ Payment received for order ${id} (${money(order.totalAmount)}). Thank you! We will start processing your order now.`, REPLY_HI);
      case "payment_rejected": return to && text(to, `We could not verify your payment for order ${id}.${extra?.reason ? `\nReason: ${extra.reason}` : ""}\n\nPlease check and send the correct UPI transaction reference (reply 'Hi' → My Orders → I've paid), or contact support.`);
      case "processing": return to && text(to, `Your order ${id} is now being processed 📦`, REPLY_HI);
      case "dispatched": {
        const s = order.shippingDetails;
        return to && text(to, `🚚 Your order ${id} has been dispatched!\nCourier: ${s.courier}${s.trackingNumber ? `\nTracking no.: ${s.trackingNumber}` : ""}${s.trackingUrl ? `\nTrack: ${s.trackingUrl}` : ""}${s.expectedDelivery ? `\nExpected delivery: ${fmtDate(s.expectedDelivery)}` : ""}`, REPLY_HI);
      }
      case "delivered": return to && text(to, `Your order ${id} has been marked as delivered 🎉 Thank you for shopping with us!`, REPLY_HI);
      case "cancelled": return to && text(to, `Your order ${id} has been cancelled.${order.cancelReason ? `\nReason: ${order.cancelReason}` : ""}${order.paymentStatus === "Payment Verified" ? "\nWe will contact you about your refund." : ""}`, REPLY_HI);
      case "refunded": return to && text(to, `Your refund of ${money(order.refund?.amount ?? order.totalAmount)} for order ${id} has been processed.${order.refund?.reference ? `\nReference: ${order.refund.reference}` : ""}`, REPLY_HI);
    }
  },
};
export { addressText };
