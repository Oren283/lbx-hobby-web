import mongoose from "mongoose";
import { env } from "../config/env.js";

let supported;

/** Transaction chỉ chạy được trên replica set / sharded cluster (API.md §8.9). */
export async function supportsTransactions() {
  if (supported === undefined) {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    supported = Boolean(hello.setName || hello.msg === "isdbgrid");
    if (!supported && !env.isTest) {
      console.warn("⚠️  MongoDB đang chạy standalone: đơn hàng/kho chạy KHÔNG có transaction. Dùng replica set (mongod --replSet rs0) hoặc Atlas khi deploy.");
    }
  }
  return supported;
}

/**
 * Chạy fn(session) trong một transaction. Trên standalone, chạy fn(null) tuần tự.
 * fn có thể bị gọi lại khi transaction gặp lỗi tạm thời, nên đừng gây side effect ngoài DB trong fn.
 */
export async function withTransaction(fn) {
  if (!(await supportsTransactions())) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** Gắn session vào options của mongoose khi có. */
export const opts = (session, extra = {}) => (session ? { ...extra, session } : extra);
