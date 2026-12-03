import { config } from "../config";
import { Book, Conversation, Customer, Order } from "../models";
import { addItem, clearCart, getCart, priceCart, removeItem } from "../services/cart";
import { acceptRevision, cancelOrder, createOrderFromCart, findOrder } from "../services/orders";
import { attachScreenshot, saveScreenshot, submitReference } from "../services/payments";
import { notify } from "../services/notifier";
import { getSettings } from "../services/settings";
import { AppError } from "../utils/http";
import { wa } from "./client";
import { addressText, AVAIL_TEXT, fmtDate, money, orderSummary, totalsText } from "./messages";

export interface Inbound { from: string; id: string; name?: string; kind: "text" | "interactive" | "image" | "other"; text?: string; actionId?: string; mediaId?: string }
type Ctx = { to: string; customer: any; conv: any; m: Inbound };

const GREETINGS = new Set(["hi", "hii", "hello", "hey", "start", "menu", "0", "namaste"]);
const YEARS: Record<number, string> = { 0: "All books", 1: "First Year BAMS", 2: "Second Year BAMS", 3: "Third Year BAMS" };
const PAGE = 8;
const CHECKOUT_STEPS = [
  { key: "name", ask: "Please enter your full name.", ok: (v: string) => v.length >= 2 && v.length <= 80 },
  { key: "address", ask: "Enter your complete delivery address (house/hostel, street, area, landmark).", ok: (v: string) => v.length >= 8 && v.length <= 300 },
  { key: "city", ask: "Which city?", ok: (v: string) => v.length >= 2 && v.length <= 60 },
  { key: "state", ask: "Which state?", ok: (v: string) => v.length >= 2 && v.length <= 60 },
  { key: "pincode", ask: "Enter your 6-digit PIN code.", ok: (v: string) => /^[1-9]\d{5}$/.test(v) },
];
const normPhone = (v: string) => { const d = v.replace(/[\s()+-]/g, ""); return /^(91)?[6-9]\d{9}$/.test(d) ? (d.length === 10 ? "91" + d : d) : null; };
const MAIN: any = { id: "menu:main", title: "Main menu" };

async function setState(c: Ctx, state: string, data?: any) {
  c.conv.state = state; if (data !== undefined) { c.conv.data = data; c.conv.markModified("data"); } await c.conv.save();
}

export async function handleInbound(m: Inbound) {
  const customer = await Customer.findOneAndUpdate({ whatsappNumber: m.from },
    { $set: { lastInboundAt: new Date() }, $setOnInsert: { profileName: m.name } }, { upsert: true, new: true });
  let conv = await Conversation.findOne({ wa: m.from }) ?? new Conversation({ wa: m.from, state: "IDLE", data: {} });
  const stale = conv.updatedAt && Date.now() - conv.updatedAt.getTime() > config.SESSION_MINUTES * 60000;
  if (stale && !["AWAIT_TXN_REF", "AWAIT_SCREENSHOT"].includes(conv.state)) { conv.state = "IDLE"; conv.data = {}; }
  const c: Ctx = { to: m.from, customer, conv, m };
  const id = m.actionId ?? ""; const text = (m.text ?? "").trim(); const lower = text.toLowerCase();

  if (!id && GREETINGS.has(lower)) { await setState(c, "IDLE", {}); return sendMenu(c); }
  if (id) return handleAction(c, id);
  if (m.kind === "image") return handleImage(c);
  if (m.kind === "other") return wa.sendText(c.to, "Sorry, I can only read text and images. Send *Hi* to see the menu.");

  switch (conv.state) {
    case "ASK_QTY": { const n = parseInt(text); if (n >= 1 && n <= 20) return doAdd(c, conv.data.bookId, n); return wa.sendText(c.to, "Please enter a quantity between 1 and 20."); }
    case "CHECKOUT": return checkoutInput(c, text);
    case "AWAIT_TXN_REF": return handleReference(c, text);
  }
  if (/^[1-7]$/.test(lower)) return menuChoice(c, lower);
  if (lower === "cart") return showCart(c);
  if (lower === "orders") return showOrders(c);
  if (lower === "support") return showSupport(c);
  const st = lower.match(/^(?:status\s*)?#?(ayu\d+)$/); if (st) return showOrder(c, st[1].toUpperCase());
  await wa.sendText(c.to, "Sorry, I didn't understand that.");
  return sendMenu(c);
}

async function handleAction(c: Ctx, id: string) {
  const [a, b, d] = id.split(":");
  switch (a) {
    case "menu": return b === "main" ? (await setState(c, "IDLE", {}), sendMenu(c)) : menuChoice(c, b);
    case "books": return showBooks(c, Number(b), Number(d) || 0);
    case "book": return showBook(c, b);
    case "add": return askQty(c, b);
    case "qty": return doAdd(c, b, Number(d));
    case "cart":
      if (b === "view") return showCart(c);
      if (b === "checkout") return startCheckout(c);
      if (b === "modify") return modifyCart(c);
      if (b === "clear") { await clearCart(c.customer._id); await wa.sendButtons(c.to, "Your cart has been cleared.", [MAIN]); return; }
      if (b === "remove") { await removeItem(c.customer._id, d); return showCart(c); }
      break;
    case "checkout": return checkoutAction(c, b);
    case "contact": return contactAction(c, b);
    case "order": return orderAction(c, b, d);
    case "pay": return payAction(c, b, d);
  }
  return sendMenu(c);
}

async function sendMenu(c: Ctx) {
  const s = await getSettings();
  const body = `Welcome to ${s.storeName} 🌿\n\nWe provide Ayurvedic textbooks and study materials for BAMS students.\n\nPlease select an option:\n\n1. First Year BAMS\n2. Second Year BAMS\n3. Third Year BAMS\n4. View All Books\n5. My Cart\n6. My Orders\n7. Contact Support`;
  return wa.sendList(c.to, body, "Choose option", [
    { id: "menu:1", title: "1. First Year BAMS" }, { id: "menu:2", title: "2. Second Year BAMS" }, { id: "menu:3", title: "3. Third Year BAMS" },
    { id: "menu:4", title: "4. View All Books" }, { id: "menu:5", title: "5. My Cart" }, { id: "menu:6", title: "6. My Orders" }, { id: "menu:7", title: "7. Contact Support" }]);
}
async function menuChoice(c: Ctx, n: string) {
  if (["1", "2", "3"].includes(n)) return showBooks(c, Number(n), 0);
  if (n === "4") return showBooks(c, 0, 0);
  if (n === "5") return showCart(c);
  if (n === "6") return showOrders(c);
  if (n === "7") return showSupport(c);
  return sendMenu(c);
}
async function showSupport(c: Ctx) {
  const s = await getSettings();
  const lines = [s.supportText, s.contactPhone && `Phone: ${s.contactPhone}`, s.contactEmail && `Email: ${s.contactEmail}`].filter(Boolean);
  return wa.sendButtons(c.to, lines.length ? `Contact support 🙏\n\n${lines.join("\n")}` : "Support details have not been set up yet. Please try again later.", [MAIN]);
}

async function showBooks(c: Ctx, year: number, page: number) {
  const filter: any = { active: true }; if (year) filter.year = year;
  const total = await Book.countDocuments(filter);
  if (!total) return wa.sendButtons(c.to, `No books are listed yet for: ${YEARS[year] ?? "this selection"}.`, [MAIN]);
  const books = await Book.find(filter).sort({ year: 1, subject: 1, title: 1 }).skip(page * PAGE).limit(PAGE);
  const rows: any[] = books.map((b) => ({ id: `book:${b._id}`, title: b.title, description: `${money(b.price)} · ${b.author} · ${b.subject}` }));
  if ((page + 1) * PAGE < total) rows.push({ id: `books:${year}:${page + 1}`, title: "More books ➡️" });
  rows.push(MAIN);
  return wa.sendList(c.to, `${YEARS[year] ?? "Books"} — ${total} book(s). Select a book to see details.`, "Select book", rows);
}
async function showBook(c: Ctx, id: string) {
  const b = await Book.findById(id);
  if (!b || !b.active) return wa.sendButtons(c.to, "Sorry, that book is no longer listed.", [MAIN]);
  const caption = [`*${b.title}*`, `Author: ${b.author}`, `Subject: ${b.subject}`, `Year: ${b.year}${b.year === 1 ? "st" : b.year === 2 ? "nd" : "rd"} BAMS`, b.edition && `Edition: ${b.edition}`, `Price: ${money(b.price)}`, `Availability: ${AVAIL_TEXT[b.availability]}`, b.description && `\n${b.description}`].filter(Boolean).join("\n");
  if (b.coverImage) await wa.sendImage(c.to, `${config.PUBLIC_API_URL}/uploads/${b.coverImage}`, caption);
  else await wa.sendText(c.to, caption);
  const buttons = b.availability === "unavailable" ? [{ id: "cart:view", title: "View cart" }, MAIN] : [{ id: `add:${b._id}`, title: "Add to cart" }, { id: "cart:view", title: "View cart" }, { id: `books:${b.year}:0`, title: "More books" }];
  return wa.sendButtons(c.to, "What would you like to do?", buttons);
}
async function askQty(c: Ctx, bookId: string) {
  await setState(c, "ASK_QTY", { bookId });
  return wa.sendButtons(c.to, "How many copies? Tap a button or type a number (1-20).", [1, 2, 3].map((n) => ({ id: `qty:${bookId}:${n}`, title: String(n) })));
}
async function doAdd(c: Ctx, bookId: string, qty: number) {
  try {
    const { book } = await addItem(c.customer._id, bookId, qty);
    await setState(c, "IDLE", {});
    return wa.sendButtons(c.to, `Added ${qty} × ${book.title} to your cart ✅`, [{ id: "cart:view", title: "View cart" }, { id: "cart:checkout", title: "Checkout" }, { id: "menu:main", title: "Continue shopping" }]);
  } catch (e) { if (e instanceof AppError) return wa.sendButtons(c.to, e.message, [MAIN]); throw e; }
}
async function showCart(c: Ctx) {
  const p = await priceCart(await getCart(c.customer._id));
  if (!p.lines.length) return wa.sendButtons(c.to, p.dropped ? "The books in your cart are no longer available. Your cart is empty." : "Your cart is empty 🛒", [{ id: "menu:4", title: "Browse books" }, { id: "menu:main", title: "Main menu" }]);
  const lines = p.lines.map((l, i) => `${i + 1}. ${l.title} — ${l.quantity} × ${money(l.unitPrice)} = ${money(l.quantity * l.unitPrice)}`).join("\n");
  return wa.sendButtons(c.to, `🛒 *Your cart*\n\n${lines}\n\n${totalsText(p)}${p.dropped ? "\n\n(Some unavailable books were skipped.)" : ""}`,
    [{ id: "cart:checkout", title: "Checkout" }, { id: "cart:modify", title: "Modify cart" }, { id: "menu:main", title: "Continue shopping" }]);
}
async function modifyCart(c: Ctx) {
  const p = await priceCart(await getCart(c.customer._id));
  if (!p.lines.length) return showCart(c);
  const rows: any[] = p.lines.slice(0, 8).map((l) => ({ id: `cart:remove:${l.bookId}`, title: `Remove: ${l.title}`, description: `${l.quantity} × ${money(l.unitPrice)}` }));
  rows.push({ id: "cart:clear", title: "Clear entire cart" }, { id: "cart:view", title: "Back to cart" });
  return wa.sendList(c.to, "Choose an item to remove, or clear the cart. (To change a quantity, remove the book and add it again.)", "Modify cart", rows);
}

async function startCheckout(c: Ctx) {
  const p = await priceCart(await getCart(c.customer._id));
  if (!p.lines.length) return showCart(c);
  const cu = c.customer;
  if (cu.name && cu.address && cu.city && cu.state && cu.pincode) {
    await setState(c, "CHECKOUT", { step: "saved", delivery: {} });
    return wa.sendButtons(c.to, `Deliver to your saved address?\n\n${cu.name}\n${cu.address}\n${cu.city}, ${cu.state} - ${cu.pincode}`, [{ id: "checkout:saved", title: "Use saved" }, { id: "checkout:new", title: "Enter new" }, { id: "checkout:cancel", title: "Cancel" }]);
  }
  return beginEntry(c);
}
async function beginEntry(c: Ctx) { await setState(c, "CHECKOUT", { step: 0, delivery: {} }); return wa.sendText(c.to, CHECKOUT_STEPS[0].ask); }
async function askContact(c: Ctx) {
  await setState(c, "CHECKOUT", { ...c.conv.data, step: "contact?" });
  return wa.sendButtons(c.to, `Delivery contact number: +${c.to}\nUse this number?`, [{ id: "contact:same", title: "Use this number" }, { id: "contact:other", title: "Use another" }]);
}
async function showCheckoutSummary(c: Ctx) {
  const p = await priceCart(await getCart(c.customer._id));
  if (!p.lines.length) return showCart(c);
  const d = c.conv.data.delivery;
  await setState(c, "CHECKOUT_CONFIRM", c.conv.data);
  const lines = p.lines.map((l, i) => `${i + 1}. ${l.title} — ${l.quantity} × ${money(l.unitPrice)}`).join("\n");
  return wa.sendButtons(c.to, `📋 *Order summary*\n\n${lines}\n\n${totalsText(p)}\n\n*Deliver to:*\n${addressText(d)}\n\nFinal availability and price will be confirmed by us before payment. Confirm your order?`,
    [{ id: "checkout:confirm", title: "Confirm order" }, { id: "checkout:cancel", title: "Cancel" }]);
}
async function checkoutInput(c: Ctx, text: string) {
  const data = c.conv.data; const step = data.step;
  if (step === "contact") {
    const p = normPhone(text); if (!p) return wa.sendText(c.to, "Please enter a valid 10-digit Indian mobile number.");
    data.delivery.contact = p; return showCheckoutSummary(c);
  }
  if (typeof step !== "number") return wa.sendText(c.to, "Please use the buttons above, or send *Hi* to restart.");
  const s = CHECKOUT_STEPS[step];
  if (!s.ok(text)) return wa.sendText(c.to, `That doesn't look right. ${s.ask}`);
  data.delivery[s.key] = text;
  if (step + 1 < CHECKOUT_STEPS.length) { data.step = step + 1; await setState(c, "CHECKOUT", data); return wa.sendText(c.to, CHECKOUT_STEPS[step + 1].ask); }
  return askContact(c);
}
async function checkoutAction(c: Ctx, b: string) {
  if (b === "cancel") { await setState(c, "IDLE", {}); return wa.sendButtons(c.to, "Checkout cancelled. Your cart is saved.", [{ id: "cart:view", title: "View cart" }, MAIN]); }
  if (b === "new") return beginEntry(c);
  if (b === "saved" && c.conv.state === "CHECKOUT") {
    const u = c.customer; c.conv.data.delivery = { name: u.name, address: u.address, city: u.city, state: u.state, pincode: u.pincode };
    return askContact(c);
  }
  if (b === "confirm") {
    if (c.conv.state !== "CHECKOUT_CONFIRM") return wa.sendText(c.to, "There is nothing to confirm right now. Send *Hi* for the menu."); // repeated button taps
    const delivery = c.conv.data.delivery;
    await setState(c, "IDLE", {}); // state flips first so a second tap is ignored
    try {
      const { order, duplicate } = await createOrderFromCart(c.customer, delivery);
      if (duplicate) return wa.sendText(c.to, `Your order #${order.orderId} was already placed.`);
    } catch (e) { if (e instanceof AppError) return wa.sendButtons(c.to, e.message, [MAIN]); throw e; }
  }
}
async function contactAction(c: Ctx, b: string) {
  if (c.conv.state !== "CHECKOUT") return;
  if (b === "same") { c.conv.data.delivery.contact = c.to; return showCheckoutSummary(c); }
  c.conv.data.step = "contact"; await setState(c, "CHECKOUT", c.conv.data);
  return wa.sendText(c.to, "Enter the 10-digit delivery contact number.");
}

async function myOrder(c: Ctx, oid: string) {
  const o = await findOrder(oid).catch(() => null);
  return o && String(o.customer) === String(c.customer._id) ? o : null;
}
async function showOrders(c: Ctx) {
  const orders = await Order.find({ customer: c.customer._id }).sort({ createdAt: -1 }).limit(8);
  if (!orders.length) return wa.sendButtons(c.to, "You have no orders yet.", [{ id: "menu:4", title: "Browse books" }, MAIN]);
  const rows: any[] = orders.map((o) => ({ id: `order:view:${o.orderId}`, title: `#${o.orderId}`, description: `${o.orderStatus} · ${money(o.totalAmount)}` })); rows.push(MAIN);
  return wa.sendList(c.to, "Your recent orders — select one to see its status.", "My orders", rows);
}
async function showOrder(c: Ctx, oid: string) {
  const o = await myOrder(c, oid);
  if (!o) return wa.sendButtons(c.to, "I couldn't find that order on your number.", [MAIN]);
  const sh = o.shippingDetails ?? {};
  const ship = o.orderStatus === "Dispatched" || o.orderStatus === "Delivered" ? `\n\nCourier: ${sh.courier ?? "-"}${sh.trackingNumber ? `\nTracking no.: ${sh.trackingNumber}` : ""}${sh.trackingUrl ? `\nTrack: ${sh.trackingUrl}` : ""}${sh.expectedDelivery ? `\nExpected delivery: ${fmtDate(sh.expectedDelivery)}` : ""}` : "";
  const body = `*Order #${o.orderId}*\nStatus: *${o.orderStatus}*\n\n${orderSummary(o, o.availabilityConfirmed)}${ship}`;
  let buttons: any[] = [MAIN];
  if (o.orderStatus === "Awaiting Customer Confirmation") buttons = [{ id: `order:accept:${o.orderId}`, title: "Continue" }, { id: `order:decline:${o.orderId}`, title: "Cancel order" }];
  else if (o.orderStatus === "Awaiting Payment") buttons = [{ id: `pay:ref:${o.orderId}`, title: "I've paid" }, { id: `pay:qr:${o.orderId}`, title: "Show QR again" }, MAIN];
  else if (o.orderStatus === "Pending Availability Confirmation") buttons = [{ id: `order:decline:${o.orderId}`, title: "Cancel order" }, MAIN];
  return wa.sendButtons(c.to, body, buttons);
}
async function orderAction(c: Ctx, b: string, oid: string) {
  if (b === "view") return showOrder(c, oid);
  const o = await myOrder(c, oid);
  if (!o) return wa.sendText(c.to, "I couldn't find that order on your number.");
  try {
    if (b === "accept") { await acceptRevision(o, "customer"); return; } // notifier sends the QR
    if (b === "decline") {
      if (!["Pending Availability Confirmation", "Awaiting Customer Confirmation", "Awaiting Payment"].includes(o.orderStatus)) return wa.sendText(c.to, `Order #${o.orderId} can no longer be cancelled here. Please contact support.`);
      await cancelOrder(o, "customer", "Cancelled by customer via WhatsApp"); return;
    }
  } catch (e) { if (e instanceof AppError) return wa.sendButtons(c.to, e.message, [MAIN]); throw e; }
}

async function payAction(c: Ctx, b: string, oid: string) {
  if (b === "skip") { await setState(c, "IDLE", {}); return wa.sendButtons(c.to, "Okay. Your payment reference has been submitted and will be verified by our team. We'll message you once it's confirmed.", [MAIN]); }
  const o = await myOrder(c, oid);
  if (!o || o.orderStatus !== "Awaiting Payment") return wa.sendText(c.to, "That order is not waiting for payment.");
  if (b === "qr") return notify("payment_request", o);
  if (b === "ref") { await setState(c, "AWAIT_TXN_REF", { orderId: o.orderId }); return wa.sendText(c.to, `Please send the UPI transaction reference number for order #${o.orderId} (amount ${money(o.totalAmount)}).`); }
}
async function handleReference(c: Ctx, text: string) {
  const o = await myOrder(c, c.conv.data.orderId);
  if (!o) { await setState(c, "IDLE", {}); return sendMenu(c); }
  try {
    const payment = await submitReference(o, text, c.conv.data.screenshot);
    if (c.conv.data.screenshot) { await setState(c, "IDLE", {}); return wa.sendButtons(c.to, `Thanks! Your payment details for order #${o.orderId} were submitted. Our team will verify the payment manually and message you.`, [MAIN]); }
    await setState(c, "AWAIT_SCREENSHOT", { paymentId: String(payment._id), orderId: o.orderId });
    return wa.sendButtons(c.to, `Thanks! Reference received for order #${o.orderId}. It is *not* confirmed until our team verifies it.\n\nOptionally, send a screenshot of the payment now.`, [{ id: "pay:skip", title: "Skip screenshot" }]);
  } catch (e) { if (e instanceof AppError) return wa.sendText(c.to, e.message); throw e; }
}
async function handleImage(c: Ctx) {
  if (!["AWAIT_TXN_REF", "AWAIT_SCREENSHOT"].includes(c.conv.state) || !c.m.mediaId) return wa.sendText(c.to, "Thanks, but I can't use images right now. Send *Hi* for the menu.");
  const media = await wa.downloadMedia(c.m.mediaId);
  const rel = media ? await saveScreenshot(media.buffer, media.mime) : null;
  if (!rel) return wa.sendText(c.to, "I couldn't download that image. Please try again or just skip the screenshot.");
  if (c.conv.state === "AWAIT_SCREENSHOT") {
    await attachScreenshot(c.conv.data.paymentId, rel); const oid = c.conv.data.orderId; await setState(c, "IDLE", {});
    return wa.sendButtons(c.to, `Screenshot received for order #${oid}. Our team will verify your payment manually and message you.`, [MAIN]);
  }
  c.conv.data.screenshot = rel; await setState(c, "AWAIT_TXN_REF", c.conv.data);
  return wa.sendText(c.to, "Screenshot saved. Now please send the UPI transaction reference number.");
}
