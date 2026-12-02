import mongoose from "mongoose";
import { opts } from "../../utils/transaction.js";

// API.md §8.6: { _id: "order" | "XK" | "TH" | "PN" | "KK" | "NCC", seq }
const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { collection: "counters", versionKey: false });
export const Counter = mongoose.model("Counter", counterSchema);

/** Tăng nguyên tử và trả về số tiếp theo. */
export async function nextSeq(name, session) {
  const doc = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, opts(session, { upsert: true, returnDocument: "after" }));
  return doc.seq;
}

/** "XK" + 0012 → "XK0012" */
export const slipCode = async (prefix, session) => `${prefix}${String(await nextSeq(prefix, session)).padStart(4, "0")}`;
