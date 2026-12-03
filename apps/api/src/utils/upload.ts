import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { config } from "../config";

const EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" };
export const publicDir = (sub: string) => { const d = path.resolve(config.UPLOAD_DIR, sub); fs.mkdirSync(d, { recursive: true }); return d; };
export const privateDir = (sub: string) => { const d = path.resolve(config.PRIVATE_UPLOAD_DIR, sub); fs.mkdirSync(d, { recursive: true }); return d; };
export const randomName = (ext: string) => crypto.randomBytes(16).toString("hex") + ext;
export const extFor = (mime: string) => EXT[mime] ?? ".jpg";

/** Images only, 5 MB max, random server-side filenames. */
export const imageUpload = (sub: string) => multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, publicDir(sub)),
    filename: (_r, f, cb) => cb(null, randomName(extFor(f.mimetype))),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_r, f, cb) => cb(null, !!EXT[f.mimetype]),
});
