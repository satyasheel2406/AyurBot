import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { config } from "./config";
import { Admin } from "./models";
import { getSettings } from "./services/settings";

/** Creates the first admin + default settings. It deliberately does NOT create books, prices or payment details. */
async function main() {
  if (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env first");
  if (config.ADMIN_PASSWORD.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  await mongoose.connect(config.MONGODB_URI);
  await Admin.updateOne({ email: config.ADMIN_EMAIL.toLowerCase() }, { $setOnInsert: { passwordHash: await bcrypt.hash(config.ADMIN_PASSWORD, 12), role: "admin" } }, { upsert: true });
  await getSettings();
  console.log(`Admin ready: ${config.ADMIN_EMAIL}. Now log in and add books + payment settings in the dashboard.`);
  await mongoose.disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
