// AI Tools của LBX Bot (API.md §6.8): Tool Registry, Tool Router bắt buộc chạy, nhật ký thực thi. Gemini giả lập qua fetch.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = (process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/lbx-hobby-test") + "-chat-tools";
process.env.JWT_CUSTOMER_SECRET ??= "test-customer-secret-test-customer-secret";
process.env.JWT_STAFF_SECRET ??= "test-staff-secret-test-staff-secret-xxxxx";
process.env.GEMINI_API_KEY = "test-key";

import { describe, test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

const { default: app } = await import("../src/app.js");
const { Category } = await import("../src/modules/categories/category.model.js");
const { Product } = await import("../src/modules/products/product.model.js");
const { Store } = await import("../src/modules/stores/store.model.js");
const { Staff } = await import("../src/modules/staff/staff.model.js");
const { BranchStock } = await import("../src/modules/branches/branchStock.model.js");
const { ChatToolLog } = await import("../src/modules/chat/tools/toolLog.model.js");
const { TOOLS, FUNCTIONS, planTools, parseFilters, extractAttributes, refinesPrevious } = await import("../src/modules/chat/tools/index.js");
const { classifyIntent } = await import("../src/modules/chat/intent.js");
const { resetQuota } = await import("../src/modules/chat/guard.js");
const { updateSettings } = await import("../src/modules/chat/settings.service.js");
const { clearQueryCache } = await import("../src/modules/chat/rag.service.js");

let dbOk = true;
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 1500 });
} catch {
  dbOk = false;
}

const P = "/api/v1";
const realFetch = globalThis.fetch;
/** Gemini giả: mỗi lần gọi trả phần tử tiếp theo của `replies`; embedding trả vector cố định. */
const gemini = (...replies) => {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("batchEmbedContents")) return Response.json({ embeddings: JSON.parse(init.body).requests.map(() => ({ values: [0, 1] })) });
    sent.push(JSON.parse(init.body));
    const r = replies.shift() ?? [{ text: "Dạ." }];
    return Response.json({ candidates: [{ content: { role: "model", parts: r } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
  };
  return sent;
};
const ask = (body) => request(app).post(`${P}/chat`).send(body);
const sys = (sent) => sent[0].systemInstruction.parts[0].text;
const QUESTION = "Có mô hình nào có khung xương hợp kim, tỷ lệ 1/100, giá dưới 3 triệu không?";

test("registry: đủ 15 nhóm công cụ, mỗi nhóm có hàm, tên hàm không trùng", () => {
  assert.deepEqual(TOOLS.map((t) => t.tool), [
    "ProductSearchTool", "AttributeSearchTool", "SemanticSearchTool", "HybridSearchTool", "ProductDetailTool", "ProductCompareTool", "RecommendationTool",
    "InventoryTool", "PricingTool", "PromotionTool", "CartTool", "OrderTool", "PaymentTool", "KnowledgeBaseTool", "PolicyTool",
  ]);
  for (const t of TOOLS) assert.ok(t.functions.length >= 1, t.tool);
  const names = FUNCTIONS.map((f) => f.name);
  assert.equal(new Set(names).size, names.length);
  for (const n of ["tim_san_pham", "chi_tiet_san_pham", "so_sanh_san_pham", "san_pham_tuong_tu", "don_hang_cua_toi", "tinh_tien", "ma_giam_gia"]) assert.ok(names.includes(n), `giữ hàm cũ ${n}`);
});

test("router: tách giá, còn hàng, tỷ lệ, thuộc tính và chọn công cụ theo ý định", () => {
  assert.deepEqual(extractAttributes(QUESTION), ["khung xuong hop kim", "1/100"]);
  assert.equal(parseFilters(QUESTION).maxPrice, 3_000_000);
  const f = parseFilters("gundam từ 500k đến 1tr5 còn hàng");
  assert.deepEqual([f.minPrice, f.maxPrice, f.inStock], [500_000, 1_500_000, true]);
  assert.deepEqual([parseFilters("khoảng 2 triệu").minPrice, parseFilters("khoảng 2 triệu").maxPrice], [1_600_000, 2_400_000]);

  const plan = planTools(classifyIntent(QUESTION), QUESTION);
  assert.deepEqual(plan.map((s) => s.name), ["tim_theo_dac_diem"]);
  assert.deepEqual(plan[0].args, { danhSachDacDiem: ["khung xuong hop kim", "1/100"], maxPrice: 3_000_000 });
  assert.equal(plan[0].fallback.name, "goi_y_san_pham");

  const plans = (q, opts) => planTools(classifyIntent(q), q, opts).map((s) => s.name);
  assert.deepEqual(plans("đang có khuyến mãi gì không"), ["san_pham_flash_sale", "ma_giam_gia"]);
  assert.deepEqual(plans("đơn WEB123 của mình đã thanh toán chưa"), ["don_hang_cua_toi", "thanh_toan_don_hang"]);
  assert.deepEqual(plans("người mới nên mua mẫu nào dưới 1 triệu"), ["goi_y_san_pham"]);
  assert.deepEqual(plans("còn hàng không", { lastShown: [{ sku: "A1" }] }), ["kiem_tra_ton_kho"]);
  assert.deepEqual(plans("phí ship đi Đà Nẵng bao nhiêu"), ["chinh_sach"]);
  assert.deepEqual(plans("xin chào"), []);
  assert.deepEqual(plans("mẫu nào lắp sẵn", { image: true }), []);
});

test("router: câu chỉ thu hẹp giá giữ chủ đề câu trước, không gợi ý chung theo giá", () => {
  assert.equal(refinesPrevious("tài chính cỡ dưới 2tr"), true);
  assert.equal(refinesPrevious("Còn hàng không?"), false);
  assert.equal(refinesPrevious("gundam dưới 2tr"), false);
  const after = (prev, q) => planTools(classifyIntent(q), q, { previous: { text: prev, intent: classifyIntent(prev) } });
  assert.deepEqual(after("mô hình nào biến đổi hình dạng", "tài chính cỡ dưới 2tr")[0].args, { danhSachDacDiem: ["bien doi hinh dang"], maxPrice: 2_000_000 });
  // chủ đề không tách được thành thuộc tính → không chạy goi_y_san_pham (lạc chủ đề), để model tìm theo chủ đề
  assert.deepEqual(after("có mẫu Zenon không", "tài chính cỡ dưới 2tr"), []);
  const plan = after("có mẫu khung hợp kim tầm 3tr không", "dưới 2tr");
  assert.deepEqual(plan[0].args, { danhSachDacDiem: ["khung hop kim"], maxPrice: 2_000_000 });
  assert.deepEqual(after("người mới nên chơi mẫu nào", "dưới 1 triệu")[0].args, { maxPrice: 1_000_000, nguoiMoi: true });
  assert.deepEqual(after("xin chào", "dưới 2tr").map((s) => s.name), ["goi_y_san_pham"]);
});

describe("AI tools end-to-end (cần MongoDB)", { skip: !dbOk && "không kết nối được MongoDB" }, () => {
  let storeA, storeB, ownerToken;

  before(async () => {
    await mongoose.connection.db.dropDatabase();
    await Category.create([{ slug: "mb", name: "Metal Build" }, { slug: "hg", name: "High Grade" }]);
    const base = { brand: "Bandai", cost: 1, minStock: 0 };
    await Product.create([
      { ...base, sku: "ALLOY1", slug: "alloy-1", name: "MG Alloy Frame Astray", category: "mb", price: 2_500_000, stock: 3, specs: [{ label: "Khung xương", value: "Hợp kim" }, { label: "Tỷ lệ", value: "1/100" }] },
      { ...base, sku: "ALLOY2", slug: "alloy-2", name: "MG Alloy Frame Exia", category: "mb", price: 4_200_000, stock: 2, specs: [{ label: "Khung xương", value: "Hợp kim" }, { label: "Tỷ lệ", value: "1/100" }] },
      { ...base, sku: "PLAST1", slug: "plast-1", name: "HG Plastic Zaku", category: "hg", price: 400_000, stock: 9, specs: [{ label: "Khung xương", value: "Nhựa" }, { label: "Tỷ lệ", value: "1/144" }, { label: "Phân loại", value: "High Grade" }] },
    ]);
    storeA = (await Store.create({ name: "CN Đống Đa", province: "Hà Nội", address: "a" }))._id;
    storeB = (await Store.create({ name: "CN Quận 7", province: "HCM", address: "b", status: "CLOSED" }))._id;
    await BranchStock.create([{ sku: "ALLOY1", storeId: storeA, qty: 3 }, { sku: "ALLOY1", storeId: storeB, qty: 1 }]);
    const s = new Staff({ name: "Chủ", email: "owner@t.vn", role: "owner" });
    await s.setPassword("admin123");
    await s.save();
    ownerToken = (await request(app).post(`${P}/admin/auth/login`).send({ email: "owner@t.vn", password: "admin123" })).body.data.accessToken;
  });

  afterEach(async () => {
    globalThis.fetch = realFetch;
    clearQueryCache();
    resetQuota();
    await updateSettings({ enabled: true, dailyPerIp: 100, dailyTokens: 1_000_000 });
  });

  after(async () => {
    await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
  });

  test("câu hỏi nhiều thuộc tính + giá: server BẮT BUỘC chạy AttributeSearchTool, kết quả có sẵn trong prompt, ghi nhật ký", async () => {
    const sent = gemini([{ text: "Có MG Alloy Frame Astray giá 2.500.000₫, còn hàng." }]);
    const res = await ask({ messages: [{ role: "user", content: QUESTION }] });
    assert.equal(res.status, 200);
    const prompt = sys(sent);
    assert.match(prompt, /<ket_qua_cong_cu>/);
    assert.match(prompt, /tim_theo_dac_diem\(\{"danhSachDacDiem":\["khung xuong hop kim","1\/100"\],"maxPrice":3000000\}\)/);
    assert.match(prompt, /ALLOY1/);
    assert.doesNotMatch(prompt, /ALLOY2|PLAST1/); // quá giá / sai thuộc tính
    assert.deepEqual(res.body.data.products.map((p) => p.sku), ["ALLOY1"]);
    assert.equal(res.body.data.intent, "dac_diem");

    const [log] = await ChatToolLog.find({ conversationId: res.body.data.conversationId });
    assert.deepEqual([log.tool, log.name, log.source, log.ok, log.count, log.intent], ["AttributeSearchTool", "tim_theo_dac_diem", "router", true, 1, "dac_diem"]);
    assert.equal(typeof log.ms, "number");
  });

  test("không mẫu nào đủ thuộc tính → router chạy thêm RecommendationTool cùng tầm giá", async () => {
    const sent = gemini([{ text: "Chưa có mẫu khung xương titan." }]);
    const res = await ask({ messages: [{ role: "user", content: "mẫu nào khung xương titan dưới 1 triệu" }] });
    const logs = await ChatToolLog.find({ conversationId: res.body.data.conversationId }).sort({ _id: 1 });
    assert.deepEqual(logs.map((l) => l.name), ["tim_theo_dac_diem", "goi_y_san_pham"]);
    assert.match(sys(sent), /goi_y_san_pham\(\{"maxPrice":1000000\}\)/);
    assert.match(sys(sent), /PLAST1/);
  });

  test("model gọi công cụ: qua registry (zod + nhật ký source=model); tham số sai → ok=false, không truy vấn", async () => {
    gemini(
      [{ functionCall: { id: "1", name: "kiem_tra_ton_kho", args: { danhSach: ["ALLOY1"] } } }, { functionCall: { id: "2", name: "gia_ban", args: { danhSach: [] } } }],
      [{ text: "MG Alloy Frame Astray còn hàng ở CN Đống Đa." }],
    );
    const res = await ask({ messages: [{ role: "user", content: "xin chào" }] });
    assert.equal(res.status, 200);
    const logs = await ChatToolLog.find({ conversationId: res.body.data.conversationId }).sort({ _id: 1 });
    assert.deepEqual(logs.map((l) => [l.tool, l.source, l.ok]), [["InventoryTool", "model", true], ["PricingTool", "model", false]]);
    assert.match(logs[1].error, /Tham số không hợp lệ/);
  });

  test("InventoryTool: tình trạng + cửa hàng ĐANG MỞ có hàng; PricingTool: giá", async () => {
    const sent = gemini([{ functionCall: { id: "1", name: "kiem_tra_ton_kho", args: { danhSach: ["alloy frame astray"] } } }, { functionCall: { id: "2", name: "gia_ban", args: { danhSach: ["ALLOY1", "KHONGCO"] } } }], [{ text: "ok" }]);
    await ask({ messages: [{ role: "user", content: "xin chào" }] });
    const [inv, price] = sent[1].contents.at(-1).parts.map((p) => p.functionResponse.response.result);
    assert.deepEqual(inv.items[0].conTaiCuaHang, ["CN Đống Đa"]); // CN Quận 7 đang đóng
    assert.equal(inv.items[0].status, "Còn hàng");
    assert.equal(price.items[0].price, 2_500_000);
    assert.deepEqual(price.khongThay, ["KHONGCO"]);
  });

  test("PaymentTool: chỉ đơn của chính khách (accessKey đúng), có số đã trả / còn phải trả, không lộ thông tin cá nhân", async () => {
    const body = { items: [{ sku: "PLAST1", qty: 1, price: 400_000 }], customer: { name: "Khách Riêng", phone: "0901234567", email: "rieng@test.vn" }, method: "PICKUP", storeId: String(storeA), payment: "VIETQR" };
    const mine = (await request(app).post(`${P}/orders`).send(body)).body.data;
    const other = (await request(app).post(`${P}/orders`).send(body)).body.data;
    const sent = gemini([{ text: "Đơn của bạn chưa thanh toán." }]);
    const res = await ask({ messages: [{ role: "user", content: `đơn ${mine.code} của mình đã thanh toán chưa` }], orderKeys: [{ code: mine.code, key: mine.accessKey }, { code: other.code, key: "sai" }] });
    assert.equal(res.status, 200);
    const prompt = sys(sent);
    assert.match(prompt, /thanh_toan_don_hang/);
    assert.match(prompt, new RegExp(`"maDon":"${mine.code}"`));
    assert.doesNotMatch(prompt, new RegExp(other.code));
    assert.match(prompt, /"conPhaiTra":400000/);
    assert.match(prompt, new RegExp(`Chuyển khoản ghi nội dung ${mine.code}`));
    assert.doesNotMatch(prompt, /Khách Riêng|0901234567|rieng@test\.vn/);
  });

  test("OrderTool: khách vãng lai gõ mã đơn + SĐT / email (có thể ở 2 tin) → đơn + orderKeys; thiếu / không khớp → cờ, không lộ gì; Gemini không thấy liên hệ", async () => {
    const { _resetContactLimit } = await import("../src/modules/chat/tools/commerce.tools.js");
    _resetContactLimit();
    const body = { items: [{ sku: "PLAST1", qty: 1, price: 400_000 }], customer: { name: "Khách Vãng Lai", phone: "0977000111", email: "vanglai@test.vn" }, method: "PICKUP", storeId: String(storeA), payment: "VIETQR" };
    const order = (await request(app).post(`${P}/orders`).send(body)).body.data;

    // Chỉ có liên hệ → xin mã đơn, không lộ đơn
    let sent = gemini([{ text: "Bạn cho mình xin mã đơn nhé." }]);
    let res = await ask({ messages: [{ role: "user", content: "tra cứu đơn hàng vanglai@test.vn" }] });
    assert.match(sys(sent), /"canMaDon":true/);
    assert.doesNotMatch(sys(sent), new RegExp(order.code));
    assert.equal(res.body.data.orderKeys, undefined);

    // Chỉ có mã đơn → xin SĐT / email
    sent = gemini([{ text: "Bạn cho mình xin số điện thoại đặt hàng." }]);
    await ask({ messages: [{ role: "user", content: `đơn ${order.code} giao chưa` }] });
    assert.match(sys(sent), /"canLienHe":true/);
    assert.doesNotMatch(sys(sent), /"maDon"/);

    // Mã đơn ở tin trước, SĐT ở tin sau → khớp → đơn + orderKeys
    sent = gemini([{ text: "Đơn của bạn đang chờ xác nhận." }]);
    res = await ask({ messages: [{ role: "user", content: `đơn ${order.code} giao chưa` }, { role: "assistant", content: "Bạn cho mình xin số điện thoại đặt hàng." }, { role: "user", content: "+84 977 000 111" }] });
    let prompt = sys(sent);
    assert.match(prompt, /"traTheoMaDon":true/);
    assert.match(prompt, new RegExp(`"maDon":"${order.code}"`));
    assert.doesNotMatch(JSON.stringify(sent), /vanglai@test\.vn|0977000111|977 000 111|Khách Vãng Lai/);
    const keys = res.body.data.orderKeys;
    assert.deepEqual(keys.map((k) => k.code), [order.code]);
    assert.equal((await request(app).get(`${P}/orders/${order.code}`).query({ key: keys[0].key })).status, 200);

    // Lượt sau: trình duyệt gửi orderKeys như thường
    sent = gemini([{ text: "Đơn đang chờ xác nhận." }]);
    await ask({ messages: [{ role: "user", content: "đơn hàng của mình giao chưa" }], orderKeys: keys });
    assert.match(sys(sent), new RegExp(`"maDon":"${order.code}"`));

    // Mã đơn đúng nhưng liên hệ sai → không khớp, không lộ
    sent = gemini([{ text: "Không khớp." }]);
    res = await ask({ messages: [{ role: "user", content: `tra cứu đơn ${order.code} sđt 0911222333` }] });
    assert.match(sys(sent), /"khongKhopMaDon":true/);
    assert.doesNotMatch(sys(sent), /"maDon"/);
    assert.equal(res.body.data.orderKeys, undefined);
    _resetContactLimit();
  });

  test("admin: danh mục 15 công cụ kèm thống kê, nhật ký lọc theo nguồn / lỗi; cần quyền chatbot", async () => {
    assert.equal((await request(app).get(`${P}/admin/chatbot/tools`)).status, 401);
    const auth = { Authorization: `Bearer ${ownerToken}` };
    const tools = (await request(app).get(`${P}/admin/chatbot/tools?days=7`).set(auth)).body.data;
    assert.equal(tools.length, 15);
    const attr = tools.find((t) => t.tool === "AttributeSearchTool");
    assert.ok(attr.calls >= 2 && attr.router >= 2);
    assert.ok(attr.functions.find((f) => f.name === "tim_theo_dac_diem").routed);
    assert.equal(tools.find((t) => t.tool === "PricingTool").errors >= 1, true);

    const failed = (await request(app).get(`${P}/admin/chatbot/tool-logs?ok=false`).set(auth)).body;
    assert.ok(failed.data.length >= 1 && failed.data.every((l) => l.ok === false));
    const routed = (await request(app).get(`${P}/admin/chatbot/tool-logs?source=router&tool=AttributeSearchTool`).set(auth)).body;
    assert.ok(routed.meta.total >= 2 && routed.data.every((l) => l.source === "router"));
  });
});
