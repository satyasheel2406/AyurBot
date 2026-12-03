import { Schema, model, Model, Types } from "mongoose";
import { AVAILABILITY, ORDER_STATUSES, PAYMENT_STATUSES } from "@ayu/shared";

const T = { timestamps: true };
const m = (name: string, s: Schema): Model<any> => model(name, s);
const oid = (ref: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref, ...extra });

const BookSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  author: { type: String, required: true, trim: true, maxlength: 120 },
  subject: { type: String, required: true, trim: true, maxlength: 120 },
  year: { type: Number, enum: [1, 2, 3], required: true, index: true },
  edition: { type: String, trim: true, maxlength: 60 },
  description: { type: String, maxlength: 2000 },
  price: { type: Number, required: true, min: 0 },
  coverImage: String, // path relative to /uploads
  availability: { type: String, enum: [...AVAILABILITY], default: "on_request" },
  stockQuantity: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true },
}, T);
BookSchema.index({ title: "text", author: "text", subject: "text" });
export const Book = m("Book", BookSchema);

export const Package = m("Package", new Schema({
  title: { type: String, required: true, trim: true },
  year: { type: Number, enum: [1, 2, 3] },
  books: [oid("Book")],
  discountAmount: { type: Number, required: true, min: 0 }, // INR off per complete set
  active: { type: Boolean, default: true },
}, T));

const CustomerSchema = new Schema({
  name: { type: String, trim: true, maxlength: 80 },
  profileName: String,
  whatsappNumber: { type: String, required: true, unique: true },
  address: { type: String, maxlength: 300 }, city: String, state: String, pincode: { type: String, match: /^[1-9]\d{5}$/ },
  lastInboundAt: Date, // drives the 24-hour customer-service window
}, T);
export const Customer = m("Customer", CustomerSchema);

export const Cart = m("Cart", new Schema({
  customer: oid("Customer", { required: true, unique: true }),
  items: [{ _id: false, book: oid("Book", { required: true }), quantity: { type: Number, min: 1, max: 20, required: true } }],
  version: { type: Number, default: 0 }, // bumped on every change; used for order idempotency
}, T));

const ItemSchema = new Schema({
  book: oid("Book"), title: String, author: String,
  unitPrice: { type: Number, min: 0, required: true }, originalUnitPrice: Number,
  quantity: { type: Number, min: 1, required: true }, available: { type: Boolean, default: true },
});
const OrderSchema = new Schema({
  orderId: { type: String, required: true, unique: true },
  customer: oid("Customer", { required: true, index: true }),
  delivery: { name: String, address: String, city: String, state: String, pincode: String, contact: String },
  items: [ItemSchema],
  subtotal: { type: Number, min: 0 }, comboDiscount: { type: Number, default: 0 }, deliveryCharge: { type: Number, default: 0 }, totalAmount: { type: Number, min: 0 },
  orderStatus: { type: String, enum: [...ORDER_STATUSES], default: "Pending Availability Confirmation", index: true },
  paymentStatus: { type: String, enum: [...PAYMENT_STATUSES] },
  availabilityConfirmed: { type: Boolean, default: false },
  customerConfirmation: { status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" }, at: Date },
  shippingDetails: { courier: String, trackingNumber: String, trackingUrl: String, expectedDispatch: Date, expectedDelivery: Date, dispatchedAt: Date, deliveredAt: Date },
  refund: { amount: Number, reference: String, notes: String, by: String, at: Date },
  cancelReason: String,
  source: { type: String, default: "whatsapp" },
  idempotencyKey: { type: String, unique: true, sparse: true },
}, T);
OrderSchema.index({ createdAt: -1 });
export const Order = m("Order", OrderSchema);

const PaymentSchema = new Schema({
  orderId: { type: String, required: true, index: true },
  amount: { type: Number, required: true },
  paymentMethod: { type: String, default: "UPI_QR" },
  transactionReference: { type: String, required: true, uppercase: true, trim: true },
  screenshotUrl: String, // private file path, served only to authenticated admins
  status: { type: String, enum: [...PAYMENT_STATUSES], default: "Payment Verification Pending", index: true },
  isActive: { type: Boolean, default: true }, // false once rejected => reference may be reused
  verifiedBy: oid("Admin"), verifiedAt: Date, rejectionReason: String,
  auditLog: [{ _id: false, action: String, by: String, at: { type: Date, default: Date.now }, notes: String }],
}, T);
PaymentSchema.index({ transactionReference: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
export const Payment = m("Payment", PaymentSchema);

export const Admin = m("Admin", new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["admin", "staff"], default: "staff" },
}, T));

export const OrderHistory = m("OrderHistory", new Schema({
  orderId: { type: String, required: true, index: true },
  previousStatus: String, newStatus: String, changedBy: String, notes: String,
}, { timestamps: { createdAt: true, updatedAt: false } }));

export const Settings = m("Settings", new Schema({
  key: { type: String, default: "main", unique: true },
  storeName: { type: String, default: "Ayurvedic Books Store" },
  contactPhone: String, contactEmail: String, supportText: String,
  deliveryCharge: { type: Number, default: 0, min: 0 }, freeDeliveryAbove: { type: Number, min: 0 },
  upiId: String, upiName: String, upiQrImage: String, qrEnabled: { type: Boolean, default: false }, paymentInstructions: String,
  adminNotifyNumber: String, notifyOnNewOrder: { type: Boolean, default: true },
}, T));

export const Counter = m("Counter", new Schema({ _id: String, seq: { type: Number, default: 0 } }));
export const Conversation = m("Conversation", new Schema({
  wa: { type: String, required: true, unique: true }, state: { type: String, default: "IDLE" }, data: { type: Schema.Types.Mixed, default: {} },
}, T));
(Conversation.schema as Schema).index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
const PM = new Schema({ wamid: { type: String, required: true, unique: true }, createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 } });
export const ProcessedMessage = m("ProcessedMessage", PM);
export { Types };
