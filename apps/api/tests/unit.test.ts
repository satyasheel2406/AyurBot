import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { canTransition } from "@ayu/shared";
import { computeTotals } from "../src/services/pricing";
import { isValidRef, normalizeRef } from "../src/services/payments";
import { parseMessages, verifySignature } from "../src/whatsapp/webhook";

describe("cart calculations", () => {
  const lines = [{ bookId: "a", unitPrice: 500, quantity: 2 }, { bookId: "b", unitPrice: 300.5, quantity: 1 }];
  it("computes subtotal, delivery and total", () => {
    expect(computeTotals(lines, { deliveryCharge: 50 })).toEqual({ subtotal: 1300.5, comboDiscount: 0, deliveryCharge: 50, totalAmount: 1350.5 });
  });
  it("waives delivery above threshold", () => expect(computeTotals(lines, { deliveryCharge: 50, freeDeliveryAbove: 1000 }).deliveryCharge).toBe(0));
  it("applies combo discount per complete set, capped at subtotal", () => {
    const t = computeTotals(lines, { deliveryCharge: 0, packages: [{ bookIds: ["a", "b"], discountAmount: 100 }] });
    expect(t.comboDiscount).toBe(100); expect(t.totalAmount).toBe(1200.5);
    expect(computeTotals(lines, { deliveryCharge: 0, packages: [{ bookIds: ["a", "b"], discountAmount: 99999 }] }).totalAmount).toBe(0);
  });
  it("no combo when a book is missing; empty cart costs nothing", () => {
    expect(computeTotals([lines[0]], { deliveryCharge: 0, packages: [{ bookIds: ["a", "b"], discountAmount: 100 }] }).comboDiscount).toBe(0);
    expect(computeTotals([], { deliveryCharge: 50 }).totalAmount).toBe(0);
  });
});
describe("order state machine", () => {
  it("allows the normal flow and blocks shortcuts", () => {
    expect(canTransition("Awaiting Payment", "Payment Verification Pending")).toBe(true);
    expect(canTransition("Pending Availability Confirmation", "Payment Verified")).toBe(false);
    expect(canTransition("Awaiting Payment", "Payment Verified")).toBe(false); // payment cannot skip verification
    expect(canTransition("Delivered", "Cancelled")).toBe(false);
  });
});
describe("payment reference", () => {
  it("normalises and validates", () => {
    expect(normalizeRef(" 4012 3456-7890 ")).toBe("401234567890");
    expect(isValidRef("401234567890")).toBe(true); expect(isValidRef("12")).toBe(false); expect(isValidRef("abc!@#12345")).toBe(false);
  });
});
describe("webhook signature", () => {
  const raw = Buffer.from('{"a":1}');
  const sig = "sha256=" + crypto.createHmac("sha256", "s3cret").update(raw).digest("hex");
  it("accepts valid and rejects invalid / missing", () => {
    expect(verifySignature(raw, sig, "s3cret")).toBe(true);
    expect(verifySignature(raw, sig, "other")).toBe(false);
    expect(verifySignature(raw, undefined, "s3cret")).toBe(false);
    expect(verifySignature(raw, sig, undefined)).toBe(false);
  });
  it("parses text, interactive and image messages", () => {
    const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: "919", profile: { name: "A" } }], messages: [
      { from: "919", id: "1", type: "text", text: { body: "Hi" } },
      { from: "919", id: "2", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "menu:1" } } },
      { from: "919", id: "3", type: "image", image: { id: "m1" } }] } }] }] };
    expect(parseMessages(body).map((m) => m.kind)).toEqual(["text", "interactive", "image"]);
    expect(parseMessages(body)[1].actionId).toBe("menu:1");
  });
});
