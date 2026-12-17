// Nhận diện ý định (Customer Intent) của LBX Bot bằng luật, không tốn lượt gọi Gemini (API.md §6.8 Intents).
// Kết quả dùng để: gợi ý công cụ cho model, bỏ bước RAG khi không cần (tiết kiệm token), và gợi ý câu hỏi tiếp theo.

const fold = (s) =>
  ` ${String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, " ")
    .trim()} `;

/**
 * Theo thứ tự ưu tiên: luật đầu tiên khớp thắng. Mẫu viết trên chữ KHÔNG DẤU, có khoảng trắng hai đầu
 * (nên " con hang " không dính "con hang order"). `tools`: công cụ nên gọi; `rag`: có cần tài liệu không.
 */
export const INTENTS = [
  { id: "don_hang", re: /\b(don hang|don cua (toi|minh|em)|ma don|web\d+|van don|giao toi dau|da giao|huy don)\b/, tools: ["don_hang_cua_toi"], rag: false },
  { id: "so_sanh", re: /\b(so sanh|khac (gi|nhau)|con nao (hon|tot hon|dep hon)|nen chon (con|mau) nao|vs)\b/, tools: ["so_sanh_san_pham"], rag: false },
  { id: "tuong_tu", re: /\b(tuong tu|giong (con|mau)|thay the|mau khac (giong|cung)|cung loai|cung dong)\b/, tools: ["san_pham_tuong_tu"], rag: false },
  { id: "ton_kho", re: /\b(con hang|het hang|con khong|con ko|co san|ton kho|con bao nhieu)\b/, tools: ["chi_tiet_san_pham", "tim_san_pham"], rag: false },
  { id: "dat_truoc", re: /\b(order|dat truoc|pre ?order|preorder|tien coc|dat coc|bao gio ve|khi nao ve|phat hanh)\b/, tools: ["tim_san_pham"], rag: true },
  { id: "khuyen_mai", re: /\b(khuyen mai|giam gia|flash ?sale|sale|ma giam|voucher|uu dai|deal)\b/, tools: ["san_pham_flash_sale", "ma_giam_gia"], rag: false },
  { id: "nguoi_moi", re: /\b(nguoi moi|moi choi|moi bat dau|lan dau|de lap|newbie|nhap mon|chua lap bao gio)\b/, tools: ["tim_san_pham"], rag: true },
  { id: "dung_cu", re: /\b(dung cu|kim cat|dao got|giay nham|keo dan|son|huong dan lap|cach lap|lap rap the nao|tool)\b/, tools: ["tim_san_pham"], rag: true },
  { id: "bao_quan", re: /\b(bao quan|ve sinh|lau chui|bui|am moc|o vang|tu kinh|trung bay)\b/, tools: [], rag: true },
  { id: "ngan_sach", re: /\b(ngan sach|tam gia|duoi \d|tren \d|khoang \d|\d+ ?(k|tr|trieu|nghin|ngan)\b|re nhat|gia re|tu van (giup|mo hinh|mau))/, tools: ["tim_san_pham"], rag: false },
  { id: "moi", re: /\b(moi ve|hang moi|san pham moi|mau moi|moi nhat|vua ve)\b/, tools: ["tim_san_pham"], rag: false },
  { id: "ban_chay", re: /\b(ban chay|hot|pho bien|nhieu nguoi mua|best ?seller)\b/, tools: ["tim_san_pham"], rag: false },
  { id: "dac_diem", re: /\b(xuat xu|chat lieu|kich thuoc|chieu cao|cao bao nhieu|ti le|ty le|1\/\d+|phu kien|(?<!da )nang bao nhieu|trong luong|series|grade|lap (rap )?san|rap san|hoan thien|thanh pham|khong can lap)\b/, tools: ["chi_tiet_san_pham", "tim_san_pham"], rag: false },
  { id: "cua_hang", re: /\b(cua hang|dia chi|chi nhanh|showroom|o dau|gio mo cua)\b/, tools: ["danh_sach_cua_hang"], rag: true },
  { id: "chinh_sach", re: /\b(ship|giao hang|van chuyen|doi tra|bao hanh|tra gop|thanh toan|chinh sach)\b/, tools: ["tinh_tien"], rag: true },
  { id: "chi_tiet", re: /\b(chi tiet|thong so|mo ta|dac diem|review|danh gia|tu van them|the nao|ra sao)\b/, tools: ["chi_tiet_san_pham"], rag: true },
  { id: "tim_kiem", re: /\b(tim|co (ban|mau|con)|mau nao|con nao|gundam|metal build|mgex|lbx|hg|rg|mg|pg|sd|figure|mo hinh)\b/, tools: ["tim_san_pham"], rag: true },
];

/** Câu nối tiếp ("con này", "mẫu kia", "rẻ hơn"): giữ ý định trước nếu câu này không tự rõ ý. */
const FOLLOW_UP = /\b(con nay|mau nay|con kia|mau kia|no|cai nay|re hon|mac hon|dat hon|xin hon|con thu (hai|2))\b/;

/**
 * @param {string} text câu hỏi mới nhất của khách
 * @param {string} [previous] ý định của câu trước (để hiểu câu nối tiếp)
 * @returns {{ id: string, tools: string[], rag: boolean, followUp: boolean }}
 */
export function classifyIntent(text, previous) {
  const t = fold(text);
  const followUp = FOLLOW_UP.test(t);
  const hit = INTENTS.find((x) => x.re.test(t));
  if (hit) return { id: hit.id, tools: hit.tools, rag: hit.rag, followUp };
  if (followUp && previous) {
    const prev = INTENTS.find((x) => x.id === previous);
    if (prev) return { id: prev.id, tools: prev.tools, rag: prev.rag, followUp };
  }
  return { id: "khac", tools: [], rag: true, followUp };
}

/** Câu hỏi gợi ý tiếp theo (nút bấm dưới câu trả lời), theo ý định và sản phẩm đang hiện. */
export function suggestionsFor(intent, { detail, compare = [], cards = [] } = {}) {
  const one = detail ?? cards[0];
  const out = [];
  if (compare.length >= 2) out.push("Mẫu nào hợp người mới hơn?", "Còn hàng cả hai không?", "Tìm mẫu tương tự");
  else if (one) {
    out.push("Còn hàng không?", "Có mẫu nào rẻ hơn không?", "Tìm mẫu tương tự");
    if (cards.length >= 2) out.push("So sánh hai mẫu đầu");
    else if (!detail) out.push("Xem chi tiết mẫu này");
  } else if (intent === "nguoi_moi" || intent === "ngan_sach") out.push("Dưới 1 triệu", "Từ 1 đến 3 triệu", "Trên 3 triệu");
  else if (intent === "dung_cu") out.push("Shop có bán kìm cắt không?", "Hướng dẫn bảo quản mô hình");
  else if (intent === "bao_quan") out.push("Dụng cụ lắp ráp cần gì?");
  else if (intent === "don_hang") out.push("Phí ship bao nhiêu?", "Cửa hàng ở đâu?");
  return out.slice(0, 4);
}
