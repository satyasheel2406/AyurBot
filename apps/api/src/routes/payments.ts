import path from "path";
import { Router } from "express";
import { z } from "zod";
import { PAYMENT_STATUSES } from "@ayu/shared";
import { Payment } from "../models";
import { requireAuth, requireRole } from "../middleware/auth";
import { rejectPayment, verifyPayment } from "../services/payments";
import { AppError, asyncH, ok, parsePage, validate } from "../utils/http";
import { privateDir } from "../utils/upload";

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);
paymentsRouter.get("/", asyncH(async (req, res) => {
  const { page, limit, skip } = parsePage(req.query); const q: any = {};
  if (req.query.status && (PAYMENT_STATUSES as readonly string[]).includes(String(req.query.status))) q.status = req.query.status;
  const [data, total] = await Promise.all([Payment.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit), Payment.countDocuments(q)]);
  ok(res, data, { page, limit, total });
}));
paymentsRouter.get("/summary", asyncH(async (_req, res) => {
  const [v] = await Payment.aggregate([{ $match: { status: "Payment Verified" } }, { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }]);
  ok(res, { verifiedTotal: v?.total ?? 0, verifiedCount: v?.count ?? 0 });
}));
// Screenshots are private: only authenticated admins can fetch them.
paymentsRouter.get("/:id/screenshot", asyncH(async (req, res) => {
  const p = await Payment.findById(req.params.id); if (!p?.screenshotUrl) throw new AppError(404, "NOT_FOUND", "No screenshot");
  const root = privateDir("payments"); const file = path.resolve(root, path.basename(p.screenshotUrl));
  if (!file.startsWith(root)) throw new AppError(400, "BAD_PATH", "Invalid path");
  res.sendFile(file);
}));
const confirm = z.object({ confirm: z.literal(true, { errorMap: () => ({ message: "Explicit confirmation required" }) }) });
paymentsRouter.post("/:id/verify", requireRole("admin"), asyncH(async (req, res) => {
  const b = validate(confirm.extend({ notes: z.string().max(300).optional() }), req.body);
  ok(res, await verifyPayment(req.params.id, req.user!, b.notes));
}));
paymentsRouter.post("/:id/reject", requireRole("admin"), asyncH(async (req, res) => {
  const b = validate(confirm.extend({ reason: z.string().min(2).max(300) }), req.body);
  ok(res, await rejectPayment(req.params.id, req.user!, b.reason));
}));
