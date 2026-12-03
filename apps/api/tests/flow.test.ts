import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ sent: [] as Array<{ kind: string; args: any[] }> }));
vi.mock("../src/whatsapp/client", () => {
  const rec = (kind: string) => async (...args: any[]) => { h.sent.push({ kind, args }); return {}; };
  return { wa: { sendText: rec("text"), sendButtons: rec("buttons"), sendList: rec("list"), sendImage: rec("image"), sendTemplate: rec("template"), downloadMedia: async () => null } };
});

import { createApp } from "../src/app";
import { Admin, Book, Cart, Customer, Order, Payment, Settings } from "../src/models";
import { setNotifier } from "../src/services/notifier";
import { whatsappNotifier } from "../src/whatsapp/notifier";
import { processWebhookPayload } from "../src/whatsapp/webhook";

const WA = "919876543210";
let mongod: MongoMemoryServer; let app: ReturnType<typeof createApp>;
let bookA: any, adminTok: string, staffTok: string, n = 0;
const tok = (a: any) => jwt.sign({ id: String(a._id), email: a.email, role: a.role }, process.env.JWT_SECRET!);
const payload = (id: string, msg: any) => ({ entry: [{ changes: [{ value: { contacts: [{ wa_id: WA, profile: { name: "Test Student" } }], messages: [{ from: WA, id, ...msg }] } }] }] });
const say = (body: string, id = `w${++n}`) => processWebhookPayload(payload(id, { type: "text", text: { body } }));
const tap = (actionId: string, id = `w${++n}`) => processWebhookPayload(payload(id, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: actionId } } }));
const last = () => h.sent[h.sent.length - 1];
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create(); await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(mongoose.connection.models).map((m) => m.init()));
  app = createApp(); setNotifier(whatsappNotifier);
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => {
  h.sent.length = 0;
  for (const c of Object.values(mongoose.connection.collections)) await c.deleteMany({});
  const admin = await Admin.create({ email: "a@x.com", passwordHash: await bcrypt.hash("password-123", 4), role: "admin" });
  const staff = await Admin.create({ email: "s@x.com", passwordHash: await bcrypt.hash("password-123", 4), role: "staff" });
  adminTok = tok(admin); staffTok = tok(staff);
  await Settings.create({ key: "main", deliveryCharge: 50, upiId: "shop@upi", upiName: "Shop", upiQrImage: "qr/test.png", qrEnabled: true });
  bookA = await Book.create({ title: "Test Book A", author: "Test Author", subject: "Test Subject", year: 1, price: 500 });
  await Book.create({ title: "Test Book Y2", author: "Test Author", subject: "Test Subject", year: 2, price: 300 });
});

async function placeOrder() {
  await tap(`add:${bookA._id}`); await tap(`qty:${bookA._id}:2`);
  await tap("cart:checkout"); await say("Test Student"); await say("Hostel 4, Test Road, Near Gate"); await say("Varanasi"); await say("Uttar Pradesh"); await say("221005");
  await tap("contact:same"); await tap("checkout:confirm");
  return Order.findOne({});
}

describe("auth & authorization", () => {
  it("rejects unauthenticated access", async () => { expect((await request(app).get("/api/orders")).status).toBe(401); });
  it("login sets httpOnly cookie, bad password fails", async () => {
    const ok = await request(app).post("/api/auth/login").send({ email: "a@x.com", password: "password-123" });
    expect(ok.status).toBe(200); expect(String(ok.headers["set-cookie"])).toMatch(/HttpOnly/);
    expect((await request(app).post("/api/auth/login").send({ email: "a@x.com", password: "nope" })).status).toBe(401);
  });
  it("cookie-authenticated writes from a foreign origin are blocked (CSRF)", async () => {
    const r = await request(app).post("/api/books").set("Cookie", `ayu_token=${adminTok}`).set("Origin", "https://evil.example").send({});
    expect(r.status).toBe(403);
  });
});

describe("catalog & cart via WhatsApp (from MongoDB)", () => {
  it("shows menu on Hi and books for the selected year only", async () => {
    await say("Hi"); expect(last().kind).toBe("list"); expect(last().args[1]).toContain("1. First Year BAMS");
    await tap("books:1:0");
    const titles = last().args[3].map((r: any) => r.title);
    expect(titles).toContain("Test Book A"); expect(titles).not.toContain("Test Book Y2");
  });
  it("persists the cart and computes totals on the backend", async () => {
    await tap(`add:${bookA._id}`); await tap(`qty:${bookA._id}:2`);
    const cart = await Cart.findOne({}); expect(cart!.items[0].quantity).toBe(2);
    await tap("cart:view"); expect(last().args[1]).toContain("Total: ₹1,050");
  });
  it("ignores a duplicate webhook delivery", async () => {
    await tap(`add:${bookA._id}`); await tap(`qty:${bookA._id}:2`, "dup-1"); await tap(`qty:${bookA._id}:2`, "dup-1");
    expect((await Cart.findOne({}))!.items[0].quantity).toBe(2);
  });
});

describe("order -> availability -> payment -> verification", () => {
  it("creates exactly one order even if Confirm is tapped repeatedly", async () => {
    const o = await placeOrder(); await tap("checkout:confirm");
    expect(await Order.countDocuments()).toBe(1);
    expect(o!.orderId).toBe("AYU1001"); expect(o!.orderStatus).toBe("Pending Availability Confirmation");
    expect(o!.items[0]).toMatchObject({ title: "Test Book A", unitPrice: 500, quantity: 2 }); expect(o!.totalAmount).toBe(1050);
  });
  it("full manual workflow", async () => {
    const o = await placeOrder();
    // price changes by customers are impossible; only authenticated admins revise
    const itemId = String(o!.items[0]._id);
    expect((await request(app).patch("/api/orders/AYU1001/availability").set(auth(staffTok)).send({ items: [{ itemId, unitPrice: 1 }] })).status).toBe(403);
    const rev = await request(app).patch("/api/orders/AYU1001/availability").set(auth(adminTok)).send({ items: [{ itemId, available: true, unitPrice: 450 }], deliveryCharge: 40 });
    expect(rev.status).toBe(200); expect(rev.body.data.orderStatus).toBe("Awaiting Customer Confirmation"); expect(rev.body.data.totalAmount).toBe(940);

    h.sent.length = 0; await tap("order:accept:AYU1001");
    expect((await Order.findOne({}))!.orderStatus).toBe("Awaiting Payment");
    expect(h.sent.some((s) => s.kind === "image")).toBe(true);

    await say("UTR401234567890");
    const pay = await Payment.findOne({}); expect(pay!.status).toBe("Payment Verification Pending"); expect(pay!.amount).toBe(940);
    expect((await Order.findOne({}))!.orderStatus).toBe("Payment Verification Pending");

    expect((await request(app).post(`/api/payments/${pay!._id}/verify`).set(auth(staffTok)).send({ confirm: true })).status).toBe(403);
    expect((await request(app).post(`/api/payments/${pay!._id}/verify`).set(auth(adminTok)).send({})).status).toBe(400);
    expect((await request(app).post(`/api/payments/${pay!._id}/verify`).set(auth(adminTok)).send({ confirm: true })).status).toBe(200);
    const done = await Order.findOne({}); expect(done!.paymentStatus).toBe("Payment Verified"); expect(done!.orderStatus).toBe("Payment Verified");
    expect(String(last().args[1])).toContain("Payment received");
  });
  it("rejects a duplicate active payment reference", async () => {
    await Payment.create({ orderId: "X1", amount: 1, transactionReference: "DUPREF123456" });
    await expect(Payment.create({ orderId: "X2", amount: 1, transactionReference: "dupref123456" })).rejects.toMatchObject({ code: 11000 });
  });
  it("a customer cannot act on someone else's order", async () => {
    const o = await placeOrder(); const other = await Customer.create({ whatsappNumber: "910000000000" });
    await Order.updateOne({ _id: o!._id }, { customer: other._id });
    await tap("order:decline:AYU1001"); expect((await Order.findOne({}))!.orderStatus).toBe("Pending Availability Confirmation");
  });
});
