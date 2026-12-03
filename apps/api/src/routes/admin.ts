import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { Order, Payment, Settings } from "../models";
import { requireAuth, requireRole } from "../middleware/auth";
import { getSettings } from "../services/settings";
import { AppError, asyncH, ok, validate } from "../utils/http";
import { imageUpload } from "../utils/upload";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);
dashboardRouter.get("/", asyncH(async (_req, res) => {
  const by = await Order.aggregate([{ $group: { _id: "$orderStatus", n: { $sum: 1 } } }]);
  const c = (s: string) => by.find((x) => x._id === s)?.n ?? 0;
  const [rev] = await Payment.aggregate([{ $match: { status: "Payment Verified" } }, { $group: { _id: null, t: { $sum: "$amount" } } }]);
  const recent = await Order.find().sort({ createdAt: -1 }).limit(8).populate("customer", "name whatsappNumber");
  ok(res, {
    totalOrders: by.reduce((s, x) => s + x.n, 0),
    pendingOrders: c("Pending Availability Confirmation") + c("Awaiting Customer Confirmation") + c("Awaiting Payment") + c("Payment Verification Pending"),
    awaitingAvailability: c("Pending Availability Confirmation"), awaitingPayment: c("Awaiting Payment"),
    paymentsToVerify: c("Payment Verification Pending"), processing: c("Processing"), dispatched: c("Dispatched"), delivered: c("Delivered"),
    revenue: rev?.t ?? 0, recent,
  });
}));

export const settingsRouter = Router();
settingsRouter.use(requireAuth);
settingsRouter.get("/", asyncH(async (_req, res) => ok(res, await getSettings())));
settingsRouter.get("/whatsapp-status", asyncH(async (_req, res) => ok(res, {
  accessToken: !!config.WA_ACCESS_TOKEN, phoneNumberId: !!config.WA_PHONE_NUMBER_ID, verifyToken: !!config.WA_VERIFY_TOKEN,
  appSecret: !!config.WA_APP_SECRET, updateTemplate: !!config.WA_UPDATE_TEMPLATE, webhookUrl: `${config.PUBLIC_API_URL}/webhooks/whatsapp`,
})));
const phone = z.string().regex(/^\d{10,15}$/, "digits only, with country code").optional().or(z.literal(""));
settingsRouter.put("/", requireRole("admin"), asyncH(async (req, res) => {
  const b = validate(z.object({
    storeName: z.string().min(1).max(80), contactPhone: z.string().max(40), contactEmail: z.string().max(120), supportText: z.string().max(500),
    deliveryCharge: z.coerce.number().min(0), freeDeliveryAbove: z.coerce.number().min(0).nullable(),
    upiId: z.string().max(80), upiName: z.string().max(80), qrEnabled: z.boolean(), paymentInstructions: z.string().max(600),
    adminNotifyNumber: phone, notifyOnNewOrder: z.boolean(),
  }).partial(), req.body);
  ok(res, await Settings.findOneAndUpdate({ key: "main" }, { $set: b }, { new: true, upsert: true }));
}));
settingsRouter.post("/qr", requireRole("admin"), imageUpload("qr").single("qr"), asyncH(async (req, res) => {
  if (!req.file) throw new AppError(400, "NO_FILE", "Upload a PNG, JPEG or WebP image (max 5 MB)");
  ok(res, await Settings.findOneAndUpdate({ key: "main" }, { $set: { upiQrImage: `qr/${req.file.filename}` } }, { new: true, upsert: true }));
}));
