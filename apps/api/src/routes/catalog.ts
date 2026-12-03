import { Router } from "express";
import { z } from "zod";
import { AVAILABILITY } from "@ayu/shared";
import { Book, Package } from "../models";
import { requireAuth } from "../middleware/auth";
import { AppError, asyncH, escapeRegex, ok, parsePage, validate } from "../utils/http";
import { imageUpload } from "../utils/upload";

export const booksRouter = Router();
booksRouter.use(requireAuth);
const bookSchema = z.object({
  title: z.string().min(1).max(200), author: z.string().min(1).max(120), subject: z.string().min(1).max(120),
  year: z.coerce.number().int().min(1).max(3), edition: z.string().max(60).optional(), description: z.string().max(2000).optional(),
  price: z.coerce.number().min(0), availability: z.enum(AVAILABILITY).default("on_request"),
  stockQuantity: z.coerce.number().int().min(0).default(0), active: z.coerce.boolean().default(true),
});
booksRouter.get("/", asyncH(async (req, res) => {
  const { page, limit, skip } = parsePage(req.query); const q: any = {};
  if (req.query.year) q.year = Number(req.query.year);
  if (req.query.search) q.$or = ["title", "author", "subject"].map((f) => ({ [f]: new RegExp(escapeRegex(String(req.query.search)), "i") }));
  const [data, total] = await Promise.all([Book.find(q).sort({ year: 1, subject: 1, title: 1 }).skip(skip).limit(limit), Book.countDocuments(q)]);
  ok(res, data, { page, limit, total });
}));
booksRouter.post("/", asyncH(async (req, res) => ok(res, await Book.create(validate(bookSchema, req.body)), undefined, 201)));
booksRouter.get("/:id", asyncH(async (req, res) => { const b = await Book.findById(req.params.id); if (!b) throw new AppError(404, "NOT_FOUND", "Book not found"); ok(res, b); }));
booksRouter.put("/:id", asyncH(async (req, res) => {
  const b = await Book.findByIdAndUpdate(req.params.id, validate(bookSchema.partial(), req.body), { new: true, runValidators: true });
  if (!b) throw new AppError(404, "NOT_FOUND", "Book not found"); ok(res, b);
}));
booksRouter.post("/:id/cover", imageUpload("covers").single("cover"), asyncH(async (req, res) => {
  if (!req.file) throw new AppError(400, "NO_FILE", "Upload a PNG, JPEG or WebP image (max 5 MB)");
  const b = await Book.findByIdAndUpdate(req.params.id, { coverImage: `covers/${req.file.filename}` }, { new: true });
  if (!b) throw new AppError(404, "NOT_FOUND", "Book not found"); ok(res, b);
}));
booksRouter.delete("/:id", asyncH(async (req, res) => {
  const b = await Book.findByIdAndDelete(req.params.id); if (!b) throw new AppError(404, "NOT_FOUND", "Book not found");
  await Package.updateMany({}, { $pull: { books: b._id } }); ok(res, { deleted: true }); // past orders keep their snapshots
}));

export const packagesRouter = Router();
packagesRouter.use(requireAuth);
const pkgSchema = z.object({ title: z.string().min(1), year: z.coerce.number().int().min(1).max(3).optional(), books: z.array(z.string()).min(2), discountAmount: z.coerce.number().min(0), active: z.boolean().default(true) });
packagesRouter.get("/", asyncH(async (_req, res) => ok(res, await Package.find().populate("books", "title price"))));
packagesRouter.post("/", asyncH(async (req, res) => ok(res, await Package.create(validate(pkgSchema, req.body)), undefined, 201)));
packagesRouter.put("/:id", asyncH(async (req, res) => ok(res, await Package.findByIdAndUpdate(req.params.id, validate(pkgSchema.partial(), req.body), { new: true }))));
packagesRouter.delete("/:id", asyncH(async (req, res) => { await Package.findByIdAndDelete(req.params.id); ok(res, { deleted: true }); }));
