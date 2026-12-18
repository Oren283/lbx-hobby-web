// LBX Bot: tìm theo đặc điểm "lắp sẵn" phải ra mẫu hoàn thiện sẵn, không ra kit (API.md §6.8 Spec questions).
import { test } from "node:test";
import assert from "node:assert/strict";
import { specMatch } from "../src/modules/chat/mentions.js";
import { classifyIntent } from "../src/modules/chat/intent.js";

const lancelot = {
  sku: "MB0400",
  name: "METAL BUILD DRAGON SCALE Lancelot Albion",
  specs: [{ label: "Tình trạng", value: "Mô hình hoàn thiện sẵn" }, { label: "Xuất xứ", value: "Nhật Bản" }],
  features: [],
};
const kit = {
  sku: "BDI2155",
  name: "Mô hình lắp ráp HG Gundam",
  specs: [{ label: "Tình trạng", value: "Mô hình lắp ráp" }, { label: "Kích thước", value: "Cao 13cm sau khi lắp hoàn thiện" }],
  features: ["Mô hình lắp ráp cần tự ráp, không kèm keo"],
};
const figure = { sku: "FG01", name: "Figure A", specs: [], features: [] };

test("câu hỏi lắp sẵn khớp mẫu hoàn thiện sẵn, không khớp kit", () => {
  for (const q of ["lắp sẵn", "sản phẩm nào lắp sẵn", "mẫu đã lắp ráp sẵn", "ráp sẵn", "không cần lắp", "mô hình hoàn thiện", "thành phẩm"]) {
    assert.equal(specMatch(lancelot, q).score, 1, q);
    assert.deepEqual(specMatch(lancelot, q).lines, ["Tình trạng: Mô hình hoàn thiện sẵn"], q);
    assert.equal(specMatch(kit, q).score, 0, q); // "lắp hoàn thiện" của kit không tính
  }
});

test("tên danh mục được tính như một dòng đặc điểm", () => {
  assert.equal(specMatch(figure, "lắp sẵn").score, 0);
  assert.equal(specMatch(figure, "lắp sẵn", ["Danh mục: Mô hình hoàn thiện"]).score, 1);
  assert.equal(specMatch(kit, "lắp sẵn", ["Danh mục: High Grade"]).score, 0);
});

test("câu hỏi đặc điểm khác vẫn so theo từng từ như cũ", () => {
  assert.equal(specMatch(lancelot, "xuất xứ Nhật Bản").score, 1);
  assert.equal(specMatch(kit, "xuất xứ Nhật Bản").score, 0);
  assert.equal(specMatch(kit, "mô hình lắp ráp").score, 1);
});

test("ý định: hỏi lắp sẵn là đặc điểm, dùng tim_san_pham, không cần RAG", () => {
  for (const q of ["sản phẩm nào lắp sẵn", "có mẫu nào ráp sẵn không", "shop có mô hình hoàn thiện không"]) {
    const i = classifyIntent(q);
    assert.equal(i.id, "dac_diem", q);
    assert.ok(i.tools.includes("tim_san_pham"), q);
    assert.equal(i.rag, false, q);
  }
});

test("khái niệm biến hình: theo nghĩa, 'chưa xác nhận' và 'chế độ trang bị' không tính", () => {
  const odin = { specs: [{ label: "Khả năng biến hình", value: "Có" }, { label: "Chế độ biến hình", value: "Normal Mode, Flight Mode( máy bay)" }] };
  const unicorn = { specs: [{ label: "Chế độ biến hình", value: "Unicorn Mode, Destroy Mode" }] };
  const unsure = { specs: [{ label: "Khả năng biến hình", value: "Chưa xác nhận khả năng biến hình toàn thân" }] };
  const armor = { specs: [{ label: "Chế độ trang bị", value: "Chế độ liên kết, chế độ phòng thủ" }] };
  for (const q of ["biến hình", "biến đổi hình dạng", "2 hình dạng biến đổi", "đổi dạng được", "transformable"]) {
    assert.equal(specMatch(odin, q).score, 1, q);
    assert.equal(specMatch(unicorn, q).score, 1, q);
    assert.equal(specMatch(unsure, q).score, 0, q);
    assert.equal(specMatch(armor, q).score, 0, q);
  }
});
