import { Router } from "express";
import { Cart, Customer, Order } from "../models";
import { priceCart } from "../services/cart";
import { requireAuth } from "../middleware/auth";
import { AppError, asyncH, escapeRegex, ok, parsePage } from "../utils/http";

export const customersRouter = Router();
customersRouter.use(requireAuth);
customersRouter.get("/", asyncH(async (req, res) => {
  const { page, limit, skip } = parsePage(req.query); const q: any = {};
  if (req.query.search) { const r = new RegExp(escapeRegex(String(req.query.search)), "i"); q.$or = [{ name: r }, { whatsappNumber: r }, { city: r }]; }
  const [list, total] = await Promise.all([Customer.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Customer.countDocuments(q)]);
  const stats = await Order.aggregate([{ $match: { customer: { $in: list.map((c: any) => c._id) } } }, { $group: { _id: "$customer", orders: { $sum: 1 }, spent: { $sum: { $cond: [{ $eq: ["$paymentStatus", "Payment Verified"] }, "$totalAmount", 0] } } } }]);
  const map = new Map(stats.map((s) => [String(s._id), s]));
  ok(res, list.map((c: any) => ({ ...c, orderCount: map.get(String(c._id))?.orders ?? 0, totalPurchases: map.get(String(c._id))?.spent ?? 0 })), { page, limit, total });
}));
customersRouter.get("/:id", asyncH(async (req, res) => {
  const c = await Customer.findById(req.params.id); if (!c) throw new AppError(404, "NOT_FOUND", "Customer not found");
  ok(res, { customer: c, orders: await Order.find({ customer: c._id }).sort({ createdAt: -1 }).select("orderId orderStatus paymentStatus totalAmount createdAt") });
}));

export const cartsRouter = Router();
cartsRouter.use(requireAuth);
cartsRouter.get("/:customerId", asyncH(async (req, res) => {
  const cart = await Cart.findOne({ customer: req.params.customerId }); if (!cart) return ok(res, { lines: [], totalAmount: 0 });
  const p = await priceCart(cart); ok(res, { ...p, lines: p.lines.map(({ book, ...l }) => l) });
}));
