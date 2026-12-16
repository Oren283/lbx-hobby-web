// Sản phẩm nào câu trả lời của LBX Bot thực sự nhắc tới, để chỉ hiện thẻ của đúng các mẫu đó (API.md §6.8).
// Bot hay viết tắt tên ("Mô hình lắp ráp LBX Zenon" thay vì đủ tên), nên so theo cụm 2 từ đặc trưng của tên,
// bỏ các từ chung (mô hình, lắp ráp, chính hãng…) và các cụm trùng giữa nhiều sản phẩm (vd. "trai cay").

const STOP = new Set(
  "mo hinh lap rap model kit plastic chinh hang cua va co tang kem ban phien the of and with figure do choi hang order dat truoc".split(" "),
);

const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

/** Từ (không dấu, chữ thường) của một chuỗi, không bỏ từ nào. */
export const plainWords = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Từ đệm trong câu hỏi đặc điểm, không cần có trong dòng đặc điểm ("mẫu nào ĐÃ lắp sẵn", "LOẠI có khớp"). */
const SPEC_FILLER = new Set("da duoc la cac nhung mau loai nao gi hang san pham shop co khong ko the".split(" "));
// "san" (sẵn) và "co" (có) mang nghĩa trong đặc điểm, chỉ bỏ khi đứng một mình như từ đệm → giữ "san", bỏ "co"
SPEC_FILLER.delete("san");

/**
 * Mức khớp đặc điểm của một sản phẩm với `wanted`: tỉ lệ từ (không dấu) của `wanted` có trong DÒNG khớp nhất
 * (một dòng specs "nhãn giá trị" hoặc một ý features). 1 = có dòng chứa đủ các từ.
 * Vd. "xuất xứ Nhật Bản" với "Xuất xứ thương hiệu: Nhật Bản" = 1, với "…: Trung Quốc" = 0,5.
 * @returns {{ score: number, lines: string[] }} lines: tối đa 3 dòng khớp nhất (để model tự xét theo nghĩa)
 */
export function specMatch(p, wanted) {
  const all = plainWords(wanted);
  const need = all.filter((w) => !SPEC_FILLER.has(w));
  const words = need.length ? need : all;
  if (!words.length) return { score: 1, lines: [] };
  const lines = [...(p.specs ?? []).map((s) => `${s.label}: ${s.value}`), ...(p.features ?? [])].map((line) => {
    const have = new Set(plainWords(line));
    return { line, score: words.filter((w) => have.has(w)).length / words.length };
  });
  lines.sort((a, b) => b.score - a.score);
  const best = lines[0]?.score ?? 0;
  return { score: best, lines: lines.filter((l) => l.score > 0).slice(0, 3).map((l) => l.line.slice(0, 300)) };
}

/** Có dòng đặc điểm chứa đủ các từ của `wanted` (không dấu, bỏ từ đệm). */
export const matchesSpec = (p, wanted) => specMatch(p, wanted).score === 1;

const words = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));

const pairs = (ws) => ws.slice(1).map((w, i) => `${ws[i]} ${w}`);

/**
 * @param {string} text câu trả lời
 * @param {{ sku: string, name: string }[]} products ứng viên (kết quả công cụ, danh sách hàng khi tìm theo ảnh…)
 * @returns {Set<string>} sku được nhắc tới (theo SKU, hoặc một cụm 2 từ / 1 từ ≥ 4 ký tự chỉ sản phẩm đó có)
 */
export function mentionedSkus(text, products) {
  const said = ` ${words(text).join(" ")} `;
  const upper = String(text ?? "").toUpperCase();
  const keys = products.map((p) => {
    const ws = words(p.name);
    return { sku: p.sku, pairs: new Set(pairs(ws)), singles: new Set(ws.filter((w) => w.length >= 4 && !/^\d+$/.test(w))) };
  });
  const count = (field) => {
    const n = new Map();
    for (const k of keys) for (const x of k[field]) n.set(x, (n.get(x) ?? 0) + 1);
    return n;
  };
  const pairCount = count("pairs");
  const singleCount = count("singles");
  const out = new Set();
  for (const k of keys) {
    const uniquePairs = [...k.pairs].filter((x) => pairCount.get(x) === 1);
    const hit =
      upper.includes(k.sku) ||
      uniquePairs.some((x) => said.includes(` ${x} `)) ||
      // Tên chỉ có một từ đặc trưng (vd. "LBX Zenon" → "zenon" vẫn nằm trong cặp, nhưng phòng tên rất ngắn)
      (!uniquePairs.length && [...k.singles].some((x) => singleCount.get(x) === 1 && said.includes(` ${x} `)));
    if (hit) out.add(k.sku);
  }
  return out;
}
