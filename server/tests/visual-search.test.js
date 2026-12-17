// Tìm sản phẩm bằng ảnh (API.md §6.8): model ảnh thay bằng embedding giả (màu trung bình), Gemini giả lập qua fetch.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-visual";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.GEMINI_API_KEY = "test-key";
process.env.RAG_SEARCH = "memory";

import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import sharp from "sharp";

const { default: app } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");
const { uploadRoot } = await import("../src/config/storage.js");
const { setEmbedder } = await import("../src/modules/chat/visual/embedder.js");
const { syncAll } = await import("../src/modules/chat/visual/imageIndex.service.js");
const { ImageVector } = await import("../src/modules/chat/visual/imageVector.model.js");
const { groupBySku, ocrMatches, checkImageQuota, resetImageQuota } = await import("../src/modules/chat/visual/visualSearch.service.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Conversation } = await import("../src/modules/chat/conversation.model.js");
const { resetQuota } = await import("../src/modules/chat/guard.js");

// Embedding giả: màu trung bình (R, G, B) của ảnh, chuẩn hóa → ảnh cùng màu chủ đạo thì gần nhau
setEmbedder(async (views) =>
  views.map(({ data }) => {
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 3) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
    const v = sum.map((x) => x / (data.length / 3) + 1);
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  }),
);

const DIR = path.join(uploadRoot, "test-visual");
const url = (f) => `${env.publicUrl}/uploads/test-visual/${f}`;
/** Ảnh 80×80: nền trắng, khối màu ở giữa (để còn sau bước cắt viền). */
const png = (rgb) =>
  sharp({ create: { width: 80, height: 80, channels: 3, background: "#ffffff" } })
    .composite([{ input: { create: { width: 60, height: 60, channels: 3, background: rgb } }, left: 10, top: 10 }])
    .png()
    .toBuffer();
const b64 = async (rgb) => (await png(rgb)).toString("base64");

const realFetch = globalThis.fetch;
/** Gemini giả: mỗi lần gọi lấy một phản hồi (object = JSON xác minh, string = câu trả lời, number = lỗi HTTP). */
const gemini = (...replies) => {
  const sent = [];
  globalThis.fetch = async (u, init) => {
    sent.push({ url: String(u), body: JSON.parse(init.body) });
    const r = replies.shift();
    if (typeof r === "number") return new Response("lỗi", { status: r });
    const text = typeof r === "string" ? r : JSON.stringify(r);
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } });
  };
  return sent;
};
const verdict = (o) => ({ match: null, confidence: 0, ocrText: "", isModel: true, needMoreImages: false, similar: [], ...o });
const ask = async (rgb, content = "shop có mẫu này không") =>
  request(app).post("/api/v1/chat").send({ messages: [{ role: "user", content }], image: { mimeType: "image/png", data: await b64(rgb) } });

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await mongoose.connection.db.dropDatabase();
  await mkdir(DIR, { recursive: true });
  for (const [f, rgb] of [["red.png", "#e01010"], ["red2.png", "#d02020"], ["green.png", "#10c020"], ["blue.png", "#1030e0"], ["gray.png", "#808080"]]) await writeFile(path.join(DIR, f), await png(rgb));
  await Category.create({ slug: "vs", name: "VS" });
  const base = { brand: "Bandai", category: "vs", price: 500000, cost: 1, stock: 3 };
  await Product.create([
    { ...base, sku: "VSRED", slug: "vs-red", name: "Zaku Đỏ Char", images: [url("red.png"), url("red2.png")] },
    { ...base, sku: "VSGREEN", slug: "vs-green", name: "Zaku Xanh Lá", images: [url("green.png")] },
    { ...base, sku: "VSBLUE", slug: "vs-blue", name: "Gouf Xanh Dương", images: [url("blue.png")], stock: 0 },
    { ...base, sku: "VSHIDE", slug: "vs-hide", name: "Mẫu ẩn", images: [url("gray.png")], status: "HIDDEN" },
    { ...base, sku: "VSOUT", slug: "vs-out", name: "Ảnh ngoài", images: ["https://evil.test/a.png"] },
  ]);
  assert.deepEqual(await syncAll(), { products: 4, images: 5, embedded: 4, removed: 0, failed: 1 }); // ảnh lạ không tải, mẫu ẩn không index
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetQuota();
  resetImageQuota();
});

after(async () => {
  await rm(DIR, { recursive: true, force: true });
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

test("index: mọi ảnh của mẫu ACTIVE, chạy lại không embed lại; gỡ ảnh / ẩn mẫu → xóa vector", async () => {
  assert.equal(await ImageVector.countDocuments({ sku: "VSRED" }), 2); // nhiều ảnh tham chiếu cho một SKU
  assert.equal(await ImageVector.countDocuments({ sku: "VSHIDE" }), 0);
  assert.equal((await syncAll()).embedded, 0);
  await Product.updateOne({ sku: "VSRED" }, { $set: { images: [url("red.png")] } });
  await Product.updateOne({ sku: "VSGREEN" }, { $set: { status: "HIDDEN" } });
  const r = await syncAll();
  assert.equal(r.removed, 2);
  assert.equal(await ImageVector.countDocuments(), 2);
  await Product.updateOne({ sku: "VSRED" }, { $set: { images: [url("red.png"), url("red2.png")] } });
  await Product.updateOne({ sku: "VSGREEN" }, { $set: { status: "ACTIVE" } });
  assert.equal((await syncAll()).embedded, 2);
});

test("khớp: vector đưa đúng mẫu lên đầu, Gemini xác minh → 1 thẻ, tồn kho đọc ngay, ảnh không gửi lại cho lượt trả lời", async () => {
  const sent = gemini(verdict({ match: "VSRED", confidence: 0.95, character: "Char" }), "Shop có Zaku Đỏ Char, giá 500.000₫.");
  const res = await ask("#e81818");
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body.data;
  assert.equal(d.visual.status, "match");
  assert.ok(d.visual.confidence >= env.VISUAL_MATCH);
  assert.equal(d.visual.candidates[0].sku, "VSRED");
  assert.ok(!d.visual.candidates.some((c) => c.sku === "VSHIDE"));
  assert.deepEqual(d.products.map((p) => [p.sku, p.available]), [["VSRED", 3]]);
  // Bước xác minh: JSON schema, có ảnh khách; lượt trả lời: không có ảnh, không có công cụ, có kết quả đã xác minh
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body.generationConfig.responseMimeType, "application/json");
  assert.ok(sent[0].body.contents[0].parts.some((p) => p.inlineData));
  assert.ok(!JSON.stringify(sent[1].body.contents).includes("inlineData"));
  assert.equal(sent[1].body.tools, undefined);
  assert.match(sent[1].body.systemInstruction.parts[0].text, /<ket_qua_anh>[\s\S]*"trangThai":"khop"[\s\S]*VSRED/);
  assert.ok(!/<ket_qua_anh>[\s\S]*"available"/.test(sent[1].body.systemInstruction.parts[0].text)); // không đưa số lượng tồn
  assert.match(sent[1].body.systemInstruction.parts[0].text, /KHÔNG BAO GIỜ nêu số lượng tồn/);
  // Không lưu ảnh: hội thoại chỉ có "[Ảnh] …"
  const saved = await Conversation.findOne({ id: d.conversationId }).lean();
  assert.ok(JSON.stringify(saved).includes("[Ảnh] shop có mẫu này không"));
  assert.ok(!JSON.stringify(saved).includes("iVBOR"));
});

test("Gemini chọn SKU ngoài danh sách ứng viên / bịa → không nhận, không có thẻ SKU đó", async () => {
  gemini(verdict({ match: "FAKE999", confidence: 0.99 }), "Chưa chắc.");
  const d = (await ask("#e81818")).body.data;
  assert.notEqual(d.visual.status, "match");
  assert.ok(!d.products.some((p) => p.sku === "FAKE999"));
});

test("hai phiên bản giống nhau, ảnh không đủ rõ → 'tương tự', hỏi thêm ảnh, không khẳng định", async () => {
  const sent = gemini(verdict({ match: "VSRED", confidence: 0.9, needMoreImages: true, similar: ["VSRED", "VSGREEN"] }), "Có thể là một trong các mẫu sau.");
  const d = (await ask("#e81818")).body.data;
  assert.equal(d.visual.status, "similar");
  assert.equal(d.visual.askMorePhotos, true);
  assert.ok(d.products.length >= 1 && d.products.length <= 3);
  assert.match(sent[1].body.systemInstruction.parts[0].text, /"trangThai":"tuong_tu"/);
});

test("mẫu hết hàng: vẫn nhận đúng mẫu, tình trạng 'Hết hàng' lấy từ dữ liệu sống", async () => {
  const sent = gemini(verdict({ match: "VSBLUE", confidence: 0.95 }), "Mẫu này đang hết hàng.");
  const d = (await ask("#1838e8")).body.data;
  assert.equal(d.visual.status, "match");
  assert.deepEqual(d.products.map((p) => [p.sku, p.available]), [["VSBLUE", 0]]);
  assert.match(sent[1].body.systemInstruction.parts[0].text, /"status":"Hết hàng"/);
});

test("sản phẩm không có trong shop: Gemini không chọn ứng viên nào → 'không thấy', không thẻ", async () => {
  gemini(verdict({ match: null, confidence: 0.1 }), "Shop chưa có mẫu này.");
  const d = (await ask("#fff000")).body.data;
  assert.equal(d.visual.status !== "match", true);
  assert.ok(!d.products.some((p) => p.sku === "VSHIDE"));
});

test("ảnh không phải mô hình → none", async () => {
  gemini(verdict({ isModel: false }), "Ảnh này không phải mô hình.");
  const d = (await ask("#e81818")).body.data;
  assert.equal(d.visual.status, "none");
  assert.deepEqual(d.products, []);
});

test("Gemini xác minh lỗi → chỉ dựa vào vector, không bao giờ 'khớp'", async () => {
  gemini(500, 500, 500, "Có thể là mẫu này.");
  const d = (await ask("#e81818")).body.data;
  assert.notEqual(d.visual.status, "match");
  assert.ok(d.visual.confidence < env.VISUAL_MATCH);
});

test("OCR trên hộp khớp tên mẫu ngoài top ứng viên (vd. mẫu chưa có ảnh index) → bổ sung và xác minh lại", async () => {
  // VSOUT không có vector ảnh (ảnh ngoài nguồn tin cậy) nên không thể là ứng viên vector; chữ trên hộp đưa nó vào
  const sent = gemini(verdict({ match: null, confidence: 0.2, ocrText: "ANH NGOAI 1/144", isBox: true }), verdict({ match: "VSOUT", confidence: 0.9, ocrText: "ANH NGOAI" }), "Đây là hộp mẫu Ảnh ngoài.");
  const d = (await ask("#e81818")).body.data;
  assert.equal(sent.length, 3);
  assert.ok(!JSON.stringify(sent[0].body.contents).includes("VSOUT"));
  assert.ok(JSON.stringify(sent[1].body.contents).includes("VSOUT"));
  assert.equal(d.visual.status, "match");
  assert.equal(d.products[0].sku, "VSOUT");
});

test("ảnh hỏng / quá nhỏ / sai định dạng → 400, không gọi Gemini", async () => {
  const sent = gemini("không được gọi");
  const bad = await request(app).post("/api/v1/chat").send({ messages: [{ role: "user", content: "mẫu này" }], image: { mimeType: "image/jpeg", data: Buffer.from("khong-phai-anh").toString("base64") } });
  assert.equal(bad.status, 400);
  const tiny = (await sharp({ create: { width: 8, height: 8, channels: 3, background: "#f00" } }).png().toBuffer()).toString("base64");
  assert.equal((await request(app).post("/api/v1/chat").send({ messages: [{ role: "user", content: "mẫu này" }], image: { mimeType: "image/png", data: tiny } })).status, 400);
  assert.equal((await request(app).post("/api/v1/chat").send({ messages: [{ role: "user", content: "x" }], image: { mimeType: "image/svg+xml", data: tiny } })).status, 400);
  assert.equal(sent.length, 0);
});

test("hạn mức tìm bằng ảnh theo IP", () => {
  for (let i = 0; i < env.VISUAL_DAILY_PER_IP; i++) checkImageQuota("9.9.9.9");
  assert.throws(() => checkImageQuota("9.9.9.9"), (e) => e.code === "CHAT_QUOTA");
  checkImageQuota("8.8.8.8");
});

test("gom ảnh theo SKU và OCR khớp tên / SKU", () => {
  const g = groupBySku([{ sku: "A", url: "1", score: 0.9 }, { sku: "A", url: "2", score: 0.8 }, { sku: "B", url: "3", score: 0.88 }]);
  assert.deepEqual(g.map((x) => x.sku), ["A", "B"]);
  const ps = [{ sku: "SP0016", name: "Mô Hình Lắp Ráp EMP-01 Huang Di Ying Long" }, { sku: "SP0018", name: "Mô Hình Lắp Ráp EMP-02 Hao Ling Bai Di" }];
  assert.equal(ocrMatches("box: EMP-01 HUANG DI YING LONG", ps)[0].sku, "SP0016");
  assert.equal(ocrMatches("sp0018", ps)[0].sku, "SP0018");
  assert.deepEqual(ocrMatches("mô hình lắp ráp", ps), []); // chữ chung chung không khớp
});
