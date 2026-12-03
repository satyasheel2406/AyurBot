import { logger } from "../utils/logger";
/** Business logic talks to this interface only; the WhatsApp implementation is plugged in at startup. */
export type NotifyEvent = "order_received" | "admin_new_order" | "revised_summary" | "payment_request" | "payment_submitted"
  | "payment_verified" | "payment_rejected" | "processing" | "dispatched" | "delivered" | "cancelled" | "refunded";
export interface Notifier { send(event: NotifyEvent, order: any, extra?: any): Promise<void> }
let impl: Notifier = { async send() {} };
export const setNotifier = (n: Notifier) => { impl = n; };
export const notify = async (event: NotifyEvent, order: any, extra?: any) => {
  try { await impl.send(event, order, extra); } catch (err) { logger.error({ err, event, order: order?.orderId }, "notification failed"); }
};
