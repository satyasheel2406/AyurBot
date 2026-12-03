export const ORDER_STATUSES = [
  "Pending Availability Confirmation", "Awaiting Customer Confirmation", "Awaiting Payment",
  "Payment Verification Pending", "Payment Verified", "Processing", "Dispatched",
  "Delivered", "Cancelled", "Refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "Awaiting Payment", "Payment Verification Pending", "Payment Verified", "Payment Rejected", "Refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const AVAILABILITY = ["in_stock", "on_request", "unavailable"] as const;
export const BAMS_YEARS = [1, 2, 3] as const;

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  "Pending Availability Confirmation": ["Awaiting Customer Confirmation", "Cancelled"],
  "Awaiting Customer Confirmation": ["Awaiting Payment", "Pending Availability Confirmation", "Cancelled"],
  "Awaiting Payment": ["Payment Verification Pending", "Awaiting Customer Confirmation", "Cancelled"],
  "Payment Verification Pending": ["Payment Verified", "Awaiting Payment", "Cancelled"],
  "Payment Verified": ["Processing", "Cancelled", "Refunded"],
  Processing: ["Dispatched", "Cancelled", "Refunded"],
  Dispatched: ["Delivered", "Refunded"],
  Delivered: ["Refunded"],
  Cancelled: ["Refunded"],
  Refunded: [],
};
export const canTransition = (from: OrderStatus, to: OrderStatus) => ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
