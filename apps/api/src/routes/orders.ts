import { ORDER_STATUSES, PAYMENT_STATUSES } from "@ayu/shared";
import { Router } from "express";
import { z } from "zod";
import { Customer, Order, OrderHistory, Payment } from "../models";
import { requireAuth, requireRole } from "../middleware/auth";
import * as svc from "../services/orders";
import { asyncH, escapeRegex, ok, parsePage, validate } from "../utils/http";

export const ordersRouter = Router();
ordersRouter.use(requireAuth);
const who = (req: any) => svc.actorName(req.user);
const money = z.coerce.number().min(0).max(1_000_000);

ordersRouter.get("/", asyncH(async (req, res) => {
  const { page, limit, skip } = parsePage(req.query); const q: any = {};
  const { status, paymentStatus, search } = req.query as Record<string, string>;
  if (status && (ORDER_STATUSES as readonly string[]).includes(status)) q.orderStatus = status;
  if (paymentStatus && (PAYMENT_STATUSES as readonly string[]).includes(paymentStatus)) q.paymentStatus = paymentStatus;
  if (search) {
    const r = new RegExp(escapeRegex(search.replace(/^#/, "")), "i");
    const custs = await Customer.find({ $or: [{ name: r }, { whatsappNumber: r }] }).select("_id");
    q.$or = [{ orderId: r }, { "delivery.name": r }, { customer: { $in: custs.map((c) => c._id) } }];
  }
  const [data, total] = await Promise.all([Order.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("customer", "name whatsappNumber"), Order.countDocuments(q)]);
  ok(res, data, { page, limit, total });
}));
ordersRouter.get("/:id", asyncH(async (req, res) => {
  const o = await svc.findOrder(req.params.id);
  const [history, payments, customer] = await Promise.all([
    OrderHistory.find({ orderId: o.orderId }).sort({ createdAt: 1 }), Payment.find({ orderId: o.orderId }).sort({ createdAt: -1 }), Customer.findById(o.customer)]);
  ok(res, { order: o, history, payments, customer });
}));
ordersRouter.patch("/:id/availability", asyncH(async (req, res) => {
  const b = validate(z.object({
    items: z.array(z.object({ itemId: z.string(), available: z.boolean().optional(), unitPrice: money.optional(), quantity: z.coerce.number().int().min(1).max(50).optional() })).optional(),
    deliveryCharge: money.optional(), comboDiscount: money.optional(), expectedDispatch: z.coerce.date().optional(), notes: z.string().max(500).optional(), sendToCustomer: z.boolean().optional(),
  }), req.body);
  ok(res, await svc.applyAvailability(await svc.findOrder(req.params.id), b, req.user!));
}));
ordersRouter.post("/:id/customer-accepted", asyncH(async (req, res) => ok(res, await svc.acceptRevision(await svc.findOrder(req.params.id), `${who(req)} (on behalf of customer)`))));
ordersRouter.post("/:id/processing", asyncH(async (req, res) => ok(res, await svc.markProcessing(await svc.findOrder(req.params.id), who(req)))));
ordersRouter.post("/:id/dispatch", asyncH(async (req, res) => {
  const b = validate(z.object({ courier: z.string().min(1).max(80), trackingNumber: z.string().max(80).optional(), trackingUrl: z.string().url().optional().or(z.literal("").transform(() => undefined)), expectedDelivery: z.coerce.date().optional() }), req.body);
  ok(res, await svc.dispatchOrder(await svc.findOrder(req.params.id), who(req), b));
}));
ordersRouter.post("/:id/deliver", asyncH(async (req, res) => ok(res, await svc.deliverOrder(await svc.findOrder(req.params.id), who(req)))));
ordersRouter.post("/:id/cancel", asyncH(async (req, res) => {
  const b = validate(z.object({ reason: z.string().min(1).max(300) }), req.body);
  ok(res, await svc.cancelOrder(await svc.findOrder(req.params.id), who(req), b.reason));
}));
ordersRouter.post("/:id/refund", requireRole("admin"), asyncH(async (req, res) => {
  const b = validate(z.object({ amount: money, reference: z.string().max(80).optional(), notes: z.string().max(300).optional() }), req.body);
  ok(res, await svc.refundOrder(await svc.findOrder(req.params.id), who(req), b));
}));
