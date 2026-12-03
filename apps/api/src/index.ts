import mongoose from "mongoose";
import { createApp } from "./app";
import { config } from "./config";
import { setNotifier } from "./services/notifier";
import { logger } from "./utils/logger";
import { whatsappNotifier } from "./whatsapp/notifier";

async function main() {
  await mongoose.connect(config.MONGODB_URI);
  setNotifier(whatsappNotifier);
  if (!config.WA_APP_SECRET) logger.warn("WA_APP_SECRET not set: all incoming WhatsApp webhooks will be rejected");
  createApp().listen(config.PORT, () => logger.info(`API listening on :${config.PORT}`));
}
main().catch((e) => { console.error(e); process.exit(1); });
