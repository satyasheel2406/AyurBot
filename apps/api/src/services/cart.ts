import { Book, Cart, Package } from "../models";
import { AppError } from "../utils/http";
import { computeTotals } from "./pricing";
import { getSettings } from "./settings";

export const MAX_QTY = 20;
export const getCart = async (customerId: any) =>
  (await Cart.findOneAndUpdate({ customer: customerId }, { $setOnInsert: { customer: customerId } }, { upsert: true, new: true }))!;

export async function addItem(customerId: any, bookId: string, qty: number) {
  const book = await Book.findById(bookId);
  if (!book || !book.active) throw new AppError(404, "BOOK_NOT_FOUND", "This book is no longer listed");
  if (book.availability === "unavailable") throw new AppError(409, "BOOK_UNAVAILABLE", "This book is currently unavailable");
  const cart = await getCart(customerId);
  const q = Math.max(1, Math.min(MAX_QTY, Math.floor(qty)));
  const ex = cart.items.find((i: any) => String(i.book) === bookId);
  if (ex) ex.quantity = Math.min(MAX_QTY, ex.quantity + q); else cart.items.push({ book: book._id, quantity: q });
  cart.version += 1;
  await cart.save();
  return { cart, book };
}
export async function removeItem(customerId: any, bookId: string) {
  const cart = await getCart(customerId);
  cart.items = cart.items.filter((i: any) => String(i.book) !== bookId);
  cart.version += 1; await cart.save(); return cart;
}
export async function clearCart(customerId: any) {
  const cart = await getCart(customerId); cart.items = []; cart.version += 1; await cart.save(); return cart;
}
/** Prices come from the database at the moment of calculation - never from the client. */
export async function priceCart(cart: any) {
  const books = await Book.find({ _id: { $in: cart.items.map((i: any) => i.book) } });
  const map = new Map(books.map((b) => [String(b._id), b]));
  const lines: any[] = []; let dropped = 0;
  for (const it of cart.items) {
    const b = map.get(String(it.book));
    if (!b || !b.active || b.availability === "unavailable") { dropped++; continue; }
    lines.push({ book: b._id, bookId: String(b._id), title: b.title, author: b.author, unitPrice: b.price, quantity: it.quantity });
  }
  const s = await getSettings();
  const packages = (await Package.find({ active: true })).map((p) => ({ bookIds: p.books.map(String), discountAmount: p.discountAmount }));
  return { lines, dropped, ...computeTotals(lines, { deliveryCharge: s.deliveryCharge, freeDeliveryAbove: s.freeDeliveryAbove, packages }) };
}
