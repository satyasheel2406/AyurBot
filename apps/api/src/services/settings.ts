import { Settings } from "../models";
export const getSettings = async () =>
  (await Settings.findOneAndUpdate({ key: "main" }, { $setOnInsert: { key: "main" } }, { upsert: true, new: true }))!;
