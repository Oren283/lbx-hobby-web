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
 * Khái niệm khách hay hỏi bằng chữ khác với chữ admin nhập: so theo NGHĨA thay vì từng từ.
 * Vd. "mẫu nào lắp sẵn" ↔ "Tình trạng: Mô hình hoàn thiện sẵn" / danh mục "Mô hình hoàn thiện". So từng từ thì
 * "lắp" lại khớp "Mô hình lắp ráp" của mọi kit, ngang điểm với mẫu hoàn thiện, nên kit lấn hết kết quả.
 * `has` đủ chặt để "kích thước sau khi lắp hoàn thiện" của kit không bị tính là mô hình hoàn thiện.
 */
const SPEC_CONCEPTS = [
  {
    ask: / (lap (rap )?san|rap san|da (duoc )?lap( rap)?|lap hoan chinh|hoan thien|thanh pham|khong (can|phai) (tu )?lap( rap)?|khoi (phai )?lap|built ?up|prebuilt) /,
    has: / (hoan thien san|mo hinh hoan thien|thanh pham|khong (can|phai) lap( rap)?|lap (rap )?san|rap san|da lap rap|action figure) /,
  },
  {
    // "mẫu nào biến hình", "có 2 hình dạng biến đổi", "đổi dạng được" ↔ "Khả năng biến hình: Có", "Chế độ biến hình: …".
    // "Khả năng biến hình: Chưa xác nhận…" / "Không" KHÔNG tính; "Chế độ trang bị" (thay giáp) cũng không.
    ask: / (bien hinh|bien doi|bien dang|doi (hinh )?dang|chuyen (doi )?(hinh )?dang|(2|hai|nhieu) (hinh dang|dang|che do)|transform\w*) /,
    has: / (kha nang bien hinh co|che do bien hinh|che do chuyen doi|bien hinh duoc|transformable) /,
  },
];
const spaced = (s) => ` ${plainWords(s).join(" ")} `;

/**
 * Mức khớp đặc điểm của một sản phẩm với `wanted`: tỉ lệ từ (không dấu) của `wanted` có trong DÒNG khớp nhất
 * (một dòng specs "nhãn giá trị", một ý features, hoặc dòng thêm như "Danh mục: …"). 1 = có dòng chứa đủ các từ.
 * Vd. "xuất xứ Nhật Bản" với "Xuất xứ thương hiệu: Nhật Bản" = 1, với "…: Trung Quốc" = 0,5.
 * Câu thuộc một khái niệm (SPEC_CONCEPTS) thì chỉ dòng mang khái niệm đó mới khớp (1), không chấm theo từng từ.
 * @param {string[]} [extra] dòng thêm để so, vd. `Danh mục: Mô hình hoàn thiện`
 * @returns {{ score: number, lines: string[] }} lines: tối đa 3 dòng khớp nhất (để model tự xét theo nghĩa)
 */
export function specMatch(p, wanted, extra = []) {
  const source = [...(p.specs ?? []).map((s) => `${s.label}: ${s.value}`), ...(p.features ?? []), ...extra];
  const concept = SPEC_CONCEPTS.find((c) => c.ask.test(spaced(wanted)));
  if (concept) {
    const hits = source.filter((line) => concept.has.test(spaced(line)));
    return { score: hits.length ? 1 : 0, lines: hits.slice(0, 3).map((l) => l.slice(0, 300)) };
  }
  const all = plainWords(wanted);
  const need = all.filter((w) => !SPEC_FILLER.has(w));
  const words = need.length ? need : all;
  if (!words.length) return { score: 1, lines: [] };
  const lines = source.map((line) => {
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

/* ───────── Tìm lỏng: không dấu, đảo thứ tự từ, sai chính tả nhẹ, viết tắt ───────── */

/** Từ khóa viết tắt khách hay gõ → từ trong tên sản phẩm. */
const ALIAS = { mb: ["metal", "build"] };
/** Từ đệm trong câu tìm kiếm, không cần có trong sản phẩm. */
const QUERY_FILLER = new Set("mo hinh mau con cai bo loai shop ban co khong ko tim cho minh toi em anh chi".split(" "));

/** Khoảng cách sửa (Levenshtein) giữa hai từ, dừng sớm khi vượt `max`. */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Một từ của khách khớp một từ của sản phẩm: trùng, là đầu từ (3+ ký tự) hoặc sai 1 ký tự (5+), 2 ký tự (8+). */
function wordHits(w, have) {
  const typos = w.length >= 8 ? 2 : w.length >= 5 ? 1 : 0;
  return have.some((h) => h === w || (w.length >= 3 && h.startsWith(w)) || (typos && editDistance(w, h, typos) <= typos));
}

/**
 * Mức khớp lỏng của sản phẩm với từ khóa: tỉ lệ từ của khách khớp một từ trong tên / hãng / SKU / giá trị đặc điểm.
 * Vd. "zenon lbx", "gundum strike freedom", "mb lancelot" đều = 1 với đúng mẫu.
 */
export function looseScore(p, q) {
  const raw = plainWords(q).flatMap((w) => ALIAS[w] ?? [w]);
  const words = raw.filter((w) => !QUERY_FILLER.has(w));
  const need = words.length ? words : raw;
  if (!need.length) return 0;
  const have = [...new Set(plainWords(`${p.name} ${p.brand} ${p.sku} ${(p.specs ?? []).map((s) => s.value).join(" ")}`))];
  return need.filter((w) => wordHits(w, have)).length / need.length;
}
