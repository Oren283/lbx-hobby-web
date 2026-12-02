// Định dạng giống frontend: tiền "1.150.000", ngày "dd/mm/yyyy hh:mm" giờ Việt Nam.
export const vnd = (n) => Math.round(n).toLocaleString("de-DE");

const dtf = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function fmtDateVN(d) {
  const p = Object.fromEntries(dtf.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Bộ lọc ngày: "2026-11-23" → đầu/cuối ngày giờ VN; datetime ISO giữ nguyên. */
export const dayBoundVN = (s, end) => (s.length === 10 ? new Date(`${s}T${end ? "23:59:59.999" : "00:00:00.000"}+07:00`) : new Date(s));

/** { $gte, $lte } cho createdAt từ query from/to, hoặc undefined. */
export const dateRange = (from, to) =>
  from || to ? { ...(from ? { $gte: dayBoundVN(from, false) } : {}), ...(to ? { $lte: dayBoundVN(to, true) } : {}) } : undefined;

/** Thời điểm 23:59:59.999 (giờ VN) của ngày chứa `d` theo lịch VN. */
export function endOfDayVN(d) {
  const p = Object.fromEntries(dtf.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, 23, 59, 59, 999) - 7 * 3600 * 1000);
}
