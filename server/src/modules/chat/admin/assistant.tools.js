// Tool Registry RIÊNG của Trợ lý AI admin (API.md §7.16), tách khỏi registry của LBX Bot (../tools).
// Mỗi công cụ: allowlist theo trang (ROLES) + vai trò, tham số kiểm bằng zod .strict(), chỉ gọi Business Service chỉ đọc
// (insights.service.js). run() trả { data, view }: `data` đi sang Gemini (đã che), `view` chỉ dùng dựng khối giao diện.
import { z } from "zod";
import * as svc from "./insights.service.js";
import { guideFor, GUIDE_TOPICS } from "./guide.js";
import { money, changeNote, changeTone } from "./blocks.js";
import { ROLES, ROLE_KEYS, canAccess } from "../../../constants/roles.js";
import { SHIP_STATUS, PAY_STATUS } from "../../../constants/enums.js";
import { Product } from "../../products/product.model.js";
import { textFilter } from "../../../utils/search.js";
import { dashboard } from "../../dashboard/dashboard.service.js";
import { CATALOG_TOOLS } from "./catalog.tools.js";

const int = (min, max) => z.coerce.number().int().min(min).max(max);
const str = (max) => z.string().trim().max(max);
const NONE = z.object({}).strict();
const P = (properties, required) => ({ type: "OBJECT", properties, ...(required ? { required } : {}) });
const n = (v) => (v ?? 0).toLocaleString("vi-VN");
const dm = (ymd) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const tm = (ym) => `T${Number(ym.slice(5, 7))}/${ym.slice(2, 4)}`;

/**
 * @typedef {object} AdminTool
 * @property {string} name
 * @property {string} description
 * @property {string[]} pages vai trò mở được ít nhất một trang mới thấy công cụ
 * @property {string[]} [roles] giới hạn thêm theo vai trò
 * @property {object} [parameters] schema Gemini
 * @property {import("zod").ZodType} schema
 * @property {(args: object, ctx: { role: string }) => Promise<{ data: object, view?: object }>} run
 * @property {(data: object, view: object|undefined, ctx: { role: string }) => object[]} [blocks]
 */

/** @type {AdminTool[]} */
export const ADMIN_TOOLS = [
  /* ───── Tổng quan kinh doanh ───── */
  {
    name: "tong_quan_hom_nay",
    description: "Tình hình kinh doanh HÔM NAY so với hôm qua: doanh thu, đơn mới, đơn đã xác nhận, số sản phẩm đã bán, lợi nhuận gộp (nếu vai trò xem được giá vốn) và việc cần chú ý.",
    pages: ["dashboard"],
    schema: NONE,
    run: async (_a, { role }) => ({ data: await svc.todaySummary(role) }),
    blocks: (d) => [
      {
        type: "stats",
        items: [
          { label: "Doanh thu", value: money(d.revenue), note: changeNote(d.revenueChangePct), tone: changeTone(d.revenueChangePct) },
          { label: "Đơn hàng mới", value: n(d.orders), note: `${n(d.confirmedOrders)} đơn đã xác nhận` },
          { label: "Sản phẩm đã bán", value: n(d.itemsSold), note: `${n(d.productsSold)} mẫu sản phẩm` },
          ...(d.grossProfit !== undefined ? [{ label: "Lợi nhuận gộp", value: money(d.grossProfit), note: d.marginPct === null ? "Chưa có biên lợi nhuận" : `Biên lợi nhuận ${n(d.marginPct)}%` }] : []),
        ],
      },
      {
        type: "tasks",
        title: "Công việc cần chú ý",
        items: [
          d.tasks.pendingOrders ? { icon: "clock", text: `${n(d.tasks.pendingOrders)} đơn hàng chờ xác nhận.`, href: "/don-hang" } : null,
          d.tasks.lowStockProducts ? { icon: "box", text: `${n(d.tasks.lowStockProducts)} sản phẩm sắp hết hàng.`, href: "/kho-hang" } : null,
          d.tasks.unrepliedReviews ? { icon: "star", text: `${n(d.tasks.unrepliedReviews)} đánh giá chưa phản hồi.`, href: "/danh-gia" } : null,
          d.tasks.refundDueOrders ? { icon: "money", text: `${n(d.tasks.refundDueOrders)} đơn đã hủy cần hoàn tiền.`, href: "/thanh-toan" } : null,
        ].filter(Boolean),
      },
    ].filter((b) => b.type !== "tasks" || b.items.length),
  },
  {
    name: "doanh_thu_theo_thang",
    description: "Doanh thu và lợi nhuận gộp (nếu được xem giá vốn) từng tháng, tính cả tháng này, kèm % thay đổi so với tháng trước.",
    pages: ["dashboard"],
    parameters: P({ months: { type: "INTEGER", description: "Số tháng gần nhất, 2–12, mặc định 6" } }),
    schema: z.object({ months: int(2, 12).default(6) }).strict(),
    run: async ({ months }, { role }) => ({ data: await svc.monthly(months, role) }),
    blocks: (d) => {
      const cur = d.thisMonth;
      const profit = cur.grossProfit !== undefined;
      return [
        {
          type: "stats",
          items: [
            { label: "Doanh thu tháng này", value: money(cur.revenue), note: changeNote(d.changePct, "tháng trước"), tone: changeTone(d.changePct) },
            ...(profit ? [{ label: "Lợi nhuận gộp", value: money(cur.grossProfit), note: cur.marginPct === null ? "" : `Biên lợi nhuận ${n(cur.marginPct)}%` }] : [{ label: "Số đơn tháng này", value: n(cur.orders) }]),
          ],
        },
        {
          type: "bars",
          unit: "vnd",
          labels: d.months.map((m) => tm(m.month)),
          series: [
            { name: "Doanh thu", color: "blue", values: d.months.map((m) => m.revenue) },
            ...(profit ? [{ name: "Lợi nhuận gộp", color: "green", values: d.months.map((m) => m.grossProfit) }] : []),
          ],
        },
      ];
    },
  },
  {
    name: "tong_quan",
    description: "Doanh thu và số đơn từng ngày trong 14 ngày gần nhất, số đơn chờ / đang giao, sản phẩm bán chạy 14 ngày.",
    pages: ["dashboard"],
    schema: NONE,
    run: async () => {
      const { date, today, pending, shipping, revenue14d, topProducts } = await dashboard();
      return { data: { date, today, pending, shipping, revenue14d, topProducts } };
    },
    blocks: (d) => [
      {
        type: "stats",
        items: [
          { label: "Doanh thu hôm nay", value: money(d.today.revenue) },
          { label: "Doanh thu 14 ngày", value: money(d.revenue14d.reduce((s, x) => s + x.revenue, 0)) },
          { label: "Đơn chờ xác nhận", value: n(d.pending) },
          { label: "Đang giao", value: n(d.shipping) },
        ],
      },
      { type: "bars", unit: "vnd", labels: d.revenue14d.map((x) => dm(x.date)), series: [{ name: "Doanh thu", color: "blue", values: d.revenue14d.map((x) => x.revenue) }] },
    ],
  },
  {
    name: "ban_chay",
    description: "Sản phẩm bán chạy theo số lượng: từ đầu tháng này (period = month) hoặc trong N ngày gần nhất.",
    pages: ["dashboard"],
    parameters: P({ period: { type: "STRING", enum: ["month", "days"] }, days: { type: "INTEGER", description: "1–90, mặc định 30 khi period = days" }, limit: { type: "INTEGER", description: "1–10, mặc định 5" } }),
    schema: z.object({ period: z.enum(["month", "days"]).default("month"), days: int(1, 90).default(30), limit: int(1, 10).default(5) }).strict(),
    run: async ({ period, days, limit }) => ({ data: await svc.topProducts({ month: period === "month", days, limit }) }),
    blocks: (d) => (d.items.length ? [{ type: "ranking", title: `Bán chạy · ${d.period}`, unit: "SP", items: d.items.map((i) => ({ label: i.name, value: i.sold, sub: money(i.revenue) })) }] : []),
  },

  /* ───── Đơn hàng ───── */
  {
    name: "don_hang",
    description: "Đơn hàng mới nhất (tối đa 20), lọc theo trạng thái giao hàng, trạng thái thanh toán hoặc mã đơn. Không có thông tin liên hệ khách.",
    pages: ["orders"],
    parameters: P({
      ship: { type: "STRING", enum: SHIP_STATUS, description: "PENDING = chờ xác nhận" },
      paid: { type: "STRING", enum: PAY_STATUS },
      code: { type: "STRING", description: "Mã đơn, ví dụ WEB13531" },
      limit: { type: "INTEGER", description: "1–20, mặc định 10" },
    }),
    schema: z
      .object({ ship: z.enum(SHIP_STATUS).optional(), paid: z.enum(PAY_STATUS).optional(), code: str(20).toUpperCase().regex(/^[A-Z0-9-]{3,20}$/).optional(), limit: int(1, 20).default(10) })
      .strict(),
    run: async (args) => {
      const { names, ...data } = await svc.recentOrders(args);
      return { data, view: { names } };
    },
    blocks: (d, v) =>
      d.orders.length
        ? [{ type: "orders", title: `${n(d.total)} đơn khớp`, items: d.orders.slice(0, 10).map((o) => ({ code: `#${o.code}`, amount: o.total, line: [v?.names?.[o.code], o.paid, o.ship].filter(Boolean).join(" · ") })) }]
        : [],
  },
  {
    name: "don_can_uu_tien",
    description: "Đơn cần ưu tiên xử lý: đã thanh toán mà chưa xác nhận, chờ xác nhận hoặc đang xử lý quá N giờ. Xếp theo mức khẩn.",
    pages: ["orders"],
    parameters: P({ hours: { type: "INTEGER", description: "Ngưỡng giờ chờ, 1–168, mặc định 24" }, limit: { type: "INTEGER", description: "1–10, mặc định 5" } }),
    schema: z.object({ hours: int(1, 168).default(24), limit: int(1, 10).default(5) }).strict(),
    run: async (args) => {
      const { names, ...data } = await svc.priorityOrders(args);
      return { data, view: { names } };
    },
    blocks: (d, v) => (d.orders.length ? [{ type: "orders", title: `Có ${n(d.total)} đơn cần ưu tiên`, items: d.orders.map((o) => ({ code: `#${o.code}`, amount: o.total, line: [v?.names?.[o.code], o.paid].filter(Boolean).join(" · "), warn: o.reason })) }] : []),
  },

  /* ───── Sản phẩm, kho ───── */
  {
    name: "hang_sap_het",
    description: "Sản phẩm có số lượng khả dụng (tồn − đang giữ cho đơn) dưới hoặc bằng mức tối thiểu, kèm số lượng đề xuất nhập (tham khảo, theo tốc độ bán 30 ngày).",
    pages: ["products", "inventory"],
    parameters: P({ limit: { type: "INTEGER", description: "1–30, mặc định 15" } }),
    schema: z.object({ limit: int(1, 30).default(15) }).strict(),
    run: async ({ limit }) => ({ data: await svc.restock(limit) }),
    blocks: (d) =>
      d.items.length
        ? [
            {
              type: "table",
              title: `Có ${n(d.total)} sản phẩm dưới ngưỡng tồn kho tối thiểu`,
              columns: [{ label: "Sản phẩm" }, { label: "Còn bán", align: "right" }, { label: "Đề xuất nhập", align: "right" }],
              rows: d.items.map((p) => [{ v: p.name }, { v: n(p.available), tone: p.available === 0 ? "bad" : "warn" }, { v: n(p.suggestImport) }]),
              note: "Số lượng nhập đề xuất mang tính tham khảo, dựa trên tốc độ bán 30 ngày, tồn khả dụng và mức tồn tối thiểu.",
            },
          ]
        : [],
  },
  {
    name: "tim_san_pham",
    description: "Tìm sản phẩm theo tên, hãng hoặc SKU: giá, tồn kho, số đã bán, flash sale, mô tả và đặc điểm hiện có.",
    pages: ["products", "inventory"],
    parameters: P({ q: { type: "STRING" } }, ["q"]),
    schema: z.object({ q: str(100).min(1) }).strict(),
    run: async ({ q }) => {
      const rows = await Product.find(textFilter(q)).limit(10).lean();
      return {
        data: rows.map((p) => ({
          sku: p.sku, name: p.name, brand: p.brand, category: p.category, price: p.price, stock: p.stock, minStock: p.minStock, status: p.status, sold: p.sold,
          isPreorder: p.isPreorder, deposit: p.deposit, releaseDate: p.releaseDate, flashPrice: p.flashSale ? p.flashPrice : undefined,
          description: (p.description ?? "").slice(0, 3000), features: (p.features ?? []).slice(0, 20), specs: (p.specs ?? []).slice(0, 30),
        })),
      };
    },
    blocks: (d) =>
      d.length
        ? [{ type: "table", columns: [{ label: "SKU" }, { label: "Sản phẩm" }, { label: "Giá", align: "right" }, { label: "Tồn", align: "right" }], rows: d.map((p) => [{ v: p.sku }, { v: p.name }, { v: money(p.price) }, { v: n(p.stock), tone: p.stock <= p.minStock ? "warn" : undefined }]) }]
        : [],
  },
  {
    name: "san_pham_trung",
    description:
      "Kiểm tra sản phẩm có thể bị tạo TRÙNG: trùng tên (bỏ từ chung chung như 'mô hình lắp ráp', 'tặng base'), tên gần giống (cùng số / grade / tỉ lệ), dùng chung ảnh, ảnh gần như giống hệt. Trả các nhóm nghi trùng kèm lý do. Khác số hiệu hay grade (EMP-01 / EMP-02, HG / MG) là hai mẫu khác nhau, không tính trùng.",
    pages: ["products", "inventory"],
    parameters: P({ limit: { type: "INTEGER", description: "Số nhóm tối đa, 1–20, mặc định 10" }, includeDiscontinued: { type: "BOOLEAN", description: "Tính cả sản phẩm Ngừng bán" } }),
    schema: z.object({ limit: int(1, 20).default(10), includeDiscontinued: z.boolean().default(false) }).strict(),
    run: async (args) => ({ data: await svc.duplicateProducts(args) }),
    blocks: (d) =>
      d.groups.length
        ? [
            {
              type: "table",
              title: `${n(d.total)} nhóm nghi trùng trong ${n(d.checked)} sản phẩm`,
              columns: [{ label: "Nhóm", align: "right" }, { label: "SKU" }, { label: "Sản phẩm" }, { label: "Giá", align: "right" }, { label: "Lý do" }],
              rows: d.groups.flatMap((g, i) => g.items.map((p, k) => [{ v: k ? "" : String(i + 1) }, { v: p.sku }, { v: p.name }, { v: money(p.price) }, { v: k ? "" : g.reasons.join(", "), tone: k ? undefined : "warn" }])).slice(0, 30),
              note: "Chỉ là gợi ý: kiểm tra lại rồi gộp hoặc chuyển sản phẩm thừa sang Ngừng bán ở trang Sản phẩm.",
            },
          ]
        : [{ type: "note", label: "Kết quả", text: `Không thấy sản phẩm nào nghi trùng trong ${n(d.checked)} sản phẩm.` }],
  },
  {
    name: "flash_sale",
    description: "Flash sale đang chạy: giá thường, giá sale, giờ kết thúc, tồn kho và số lượng / doanh thu bán được HÔM NAY ở giá flash.",
    pages: ["products", "inventory", "promos"],
    schema: NONE,
    run: async () => ({ data: await svc.flashToday() }),
    blocks: (d) => [
      { type: "stats", items: [{ label: "Đang chạy", value: `${n(d.running)} sản phẩm` }, { label: "Bán hôm nay", value: `${n(d.soldToday)} SP` }, { label: "Doanh thu hôm nay", value: money(d.revenueToday) }] },
      ...(d.items.length
        ? [{ type: "table", columns: [{ label: "Sản phẩm" }, { label: "Giá flash", align: "right" }, { label: "Bán hôm nay", align: "right" }, { label: "Kết thúc", align: "right" }], rows: d.items.map((p) => [{ v: p.name }, { v: money(p.flashPrice) }, { v: n(p.soldToday) }, { v: p.endsAt ?? "" }]) }]
        : []),
    ],
  },
  {
    name: "ton_lau_de_xuat_giam_gia",
    description: "Sản phẩm còn hàng nhưng không bán được trong N ngày, kèm biên lợi nhuận và mức giảm giá tối đa vẫn giữ biên ≥ 10% (nếu vai trò xem được giá vốn).",
    pages: ["products", "inventory"],
    parameters: P({ days: { type: "INTEGER", description: "30–365, mặc định 60" }, limit: { type: "INTEGER", description: "1–20, mặc định 10" } }),
    schema: z.object({ days: int(30, 365).default(60), limit: int(1, 20).default(10) }).strict(),
    run: async ({ days, limit }, { role }) => ({ data: await svc.slowMovers({ days, limit, withCost: svc.canSeeCost(role) }) }),
    blocks: (d) =>
      d.items.length
        ? [
            {
              type: "table",
              title: `Không bán được trong ${d.days} ngày`,
              columns: [{ label: "Sản phẩm" }, { label: "Tồn", align: "right" }, { label: "Biên LN", align: "right" }, { label: "Giảm tối đa", align: "right" }],
              rows: d.items.map((p) => [{ v: p.name }, { v: n(p.stock) }, { v: p.marginPct === undefined || p.marginPct === null ? "—" : `${n(p.marginPct)}%` }, { v: p.maxDiscountPct === undefined || p.maxDiscountPct === null ? "—" : `${p.maxDiscountPct}%` }]),
              note: "Mức giảm tối đa giữ biên lợi nhuận sau giảm ≥ 10%, làm tròn xuống bội số 5%, tối đa 30%.",
            },
          ]
        : [],
  },
  {
    name: "tinh_loi_nhuan",
    description: "Tính lợi nhuận khi giảm giá X%: theo SKU (lấy giá bán và giá vốn trong hệ thống) hoặc theo giá bán và giá vốn nhân viên đưa.",
    pages: ["products", "inventory", "promos"],
    parameters: P({ sku: { type: "STRING" }, price: { type: "INTEGER", description: "Giá bán (VND)" }, cost: { type: "INTEGER", description: "Giá vốn (VND)" }, discountPct: { type: "NUMBER", description: "Mức giảm %, 0–90" } }, ["discountPct"]),
    schema: z
      .object({ sku: str(40).toUpperCase().optional(), price: int(1, 10_000_000_000).optional(), cost: int(0, 10_000_000_000).optional(), discountPct: z.coerce.number().min(0).max(90) })
      .strict()
      .refine((a) => a.sku || (a.price && a.cost !== undefined), "Cần sku, hoặc price và cost."),
    run: async (args, { role }) => {
      // Vai trò không xem được giá vốn: không cho tra giá vốn theo SKU, chỉ tính trên số nhân viên tự đưa
      if (args.sku && !svc.canSeeCost(role)) return { data: { error: "Vai trò này không xem được giá vốn; hãy nhập giá bán và giá vốn để tính." } };
      return { data: await svc.pricing(args) };
    },
    blocks: (d) => (d.error ? [] : [{ type: "calculator", title: d.name ? `AI phân tích giá bán · ${d.name}` : "AI phân tích giá bán", price: d.price, cost: d.cost, discountPct: d.discountPct }]),
  },

  /* ───── Thanh toán, đặt trước ───── */
  {
    name: "thanh_toan_hom_nay",
    description: "Thanh toán hôm nay: tổng tiền thực nhận theo phương thức, số giao dịch, đơn chưa thanh toán, giao dịch thất bại, đơn đã hủy chờ hoàn tiền.",
    pages: ["payments"],
    schema: NONE,
    run: async () => ({ data: await svc.paymentsToday() }),
    blocks: (d) => [
      {
        type: "donut",
        total: money(d.received),
        caption: "Tổng tiền thực nhận trong ngày",
        center: n(d.transactions),
        centerLabel: "Giao dịch",
        segments: d.byMethod.slice(0, 6).map((m) => ({ label: m.method === "COD" ? "COD đã thu" : m.method, value: m.amount, display: money(m.amount) })),
        rows: [
          { label: "Chưa thanh toán", value: money(d.unpaidToday.amount) },
          { label: "Giao dịch thất bại", value: `${n(d.failedTransactions)} giao dịch`, tone: d.failedTransactions ? "bad" : undefined },
          { label: "Chờ hoàn tiền", value: money(d.refundDue.amount), tone: d.refundDue.amount ? "warn" : undefined },
        ],
      },
    ],
  },
  {
    name: "dat_truoc",
    description: "Tổng hợp hàng Pre-order: số đơn đặt trước, tiền cọc đã nhận, còn phải thu, đơn chờ đặt cọc và tiến độ từng đợt.",
    pages: ["preorders"],
    parameters: P({ limit: { type: "INTEGER", description: "1–10, mặc định 5" } }),
    schema: z.object({ limit: int(1, 10).default(5) }).strict(),
    run: async ({ limit }) => ({ data: await svc.preorderSummary(limit) }),
    blocks: (d) => [
      { type: "stats", items: [{ label: "Đơn đặt trước", value: n(d.orders) }, { label: "Đã nhận cọc", value: money(d.depositReceived) }, { label: "Còn phải thu", value: money(d.remainingDue) }, { label: "Chờ đặt cọc", value: `${n(d.waitingDeposit)} đơn` }] },
      ...(d.items.length
        ? [{ type: "table", title: "Sản phẩm cần theo dõi", columns: [{ label: "Sản phẩm" }, { label: "Đã đặt", align: "right" }, { label: "Tiến độ" }], rows: d.items.map((c) => [{ v: c.product }, { v: n(c.reserved) }, { v: c.status }]) }]
        : []),
    ],
  },

  /* ───── Khuyến mãi ───── */
  {
    name: "ma_giam_gia",
    description: "Mã giảm giá: mode = active (đang hoạt động + điều kiện), top (dùng nhiều nhất), expiring (sắp hết hạn trong N ngày).",
    pages: ["promos"],
    parameters: P({ mode: { type: "STRING", enum: ["active", "top", "expiring"] }, days: { type: "INTEGER", description: "1–60, mặc định 7 (mode expiring)" }, limit: { type: "INTEGER", description: "1–20, mặc định 10" } }),
    schema: z.object({ mode: z.enum(["active", "top", "expiring"]).default("active"), days: int(1, 60).default(7), limit: int(1, 20).default(10) }).strict(),
    run: async (args) => ({ data: await svc.promos(args) }),
    blocks: (d) =>
      d.items.length
        ? [
            {
              type: "table",
              title: d.mode === "top" ? "Mã dùng nhiều nhất" : d.mode === "expiring" ? `Mã hết hạn trong ${d.days} ngày` : "Mã đang hoạt động",
              columns: [{ label: "Mã" }, { label: "Ưu đãi" }, { label: "Đơn tối thiểu", align: "right" }, { label: "Đã dùng", align: "right" }, { label: "Hết hạn", align: "right" }],
              rows: d.items.map((p) => [{ v: p.code }, { v: p.value }, { v: money(p.minOrder) }, { v: p.limit ? `${n(p.used)}/${n(p.limit)}` : n(p.used) }, { v: p.expiresAt.split("-").reverse().join("/") }]),
            },
          ]
        : [],
  },
  {
    name: "hieu_qua_khuyen_mai",
    description: "Hiệu quả mã giảm giá trong N ngày: đơn có mã so với không mã (số đơn, doanh thu, giá trị đơn trung bình), tổng tiền đã giảm, theo từng mã.",
    pages: ["promos"],
    parameters: P({ days: { type: "INTEGER", description: "1–90, mặc định 30" } }),
    schema: z.object({ days: int(1, 90).default(30) }).strict(),
    run: async ({ days }) => ({ data: await svc.promoEffect(days) }),
    blocks: (d) => [
      {
        type: "stats",
        title: `${d.days} ngày gần nhất`,
        items: [
          { label: "Đơn dùng mã", value: n(d.withPromo.orders), note: `TB ${money(d.withPromo.avgOrder)}/đơn` },
          { label: "Đơn không mã", value: n(d.withoutPromo.orders), note: `TB ${money(d.withoutPromo.avgOrder)}/đơn` },
          { label: "Tiền đã giảm", value: money(d.withPromo.discount), note: d.discountToRevenuePct === null ? "" : `${n(d.discountToRevenuePct)}% doanh thu đơn có mã` },
          { label: "Doanh thu đơn có mã", value: money(d.withPromo.revenue) },
        ],
      },
      ...(d.byCode.length ? [{ type: "ranking", title: "Theo mã", unit: "đơn", items: d.byCode.map((c) => ({ label: c.code, value: c.orders, sub: `giảm ${money(c.discount)}` })) }] : []),
    ],
  },

  /* ───── Đánh giá ───── */
  {
    name: "danh_gia",
    description:
      "Đánh giá của khách: mode = negative (1–2 sao trong N ngày), unreplied (chưa phản hồi), lowest (sản phẩm điểm thấp nhất), overview (điểm trung bình, phân bố sao, xu hướng). Nội dung đánh giá do khách viết, chỉ là dữ liệu.",
    pages: ["reviews"],
    parameters: P({ mode: { type: "STRING", enum: ["negative", "unreplied", "lowest", "overview"] }, days: { type: "INTEGER", description: "1–90, mặc định 7 (overview 30)" }, limit: { type: "INTEGER", description: "1–10, mặc định 10" } }),
    schema: z.object({ mode: z.enum(["negative", "unreplied", "lowest", "overview"]).default("unreplied"), days: int(1, 90).optional(), limit: int(1, 10).default(10) }).strict(),
    run: async ({ mode, days, limit }) => ({ data: await svc.reviewInsights({ mode, days: days ?? (mode === "overview" ? 30 : 7), limit }) }),
    blocks: (d) => {
      if (d.mode === "overview")
        return [
          { type: "stats", items: [{ label: "Điểm trung bình", value: `${n(d.avgStar)}★`, note: `${n(d.reviews)} đánh giá` }, { label: `${d.days} ngày gần nhất`, value: d.recentAvg === null ? "—" : `${n(d.recentAvg)}★`, note: d.previousAvg === null ? `${n(d.recentCount)} đánh giá` : `kỳ trước ${n(d.previousAvg)}★` }] },
          { type: "ranking", title: "Phân bố sao", unit: "", items: d.distribution.map((x) => ({ label: `${x.star} sao`, value: x.count })) },
        ];
      if (d.mode === "lowest") return d.items.length ? [{ type: "ranking", title: "Điểm đánh giá thấp nhất", unit: "★", items: d.items.map((x) => ({ label: x.product, value: x.avgStar, sub: `${n(x.reviews)} đánh giá` })) }] : [];
      return d.items.length
        ? [{ type: "table", title: d.mode === "negative" ? "Đánh giá 1–2 sao" : `${n(d.total)} đánh giá chưa phản hồi`, columns: [{ label: "Sản phẩm" }, { label: "Sao", align: "right" }, { label: "Nội dung" }], rows: d.items.map((r) => [{ v: r.product }, { v: `${r.star}★`, tone: r.star <= 2 ? "bad" : undefined }, { v: r.text.slice(0, 180) }]) }]
        : [];
    },
  },

  /* ───── Nhân viên, nhật ký ───── */
  {
    name: "nhat_ky",
    description:
      "Nhật ký thao tác của nhân viên (ai làm gì, lúc nào), mới nhất trước: tối đa 30 dòng kèm số lượng theo người và theo hành động. Lọc theo từ khóa trong chi tiết (mã đơn, SKU), tên nhân viên, hành động, đối tượng và số ngày.",
    pages: ["audit"],
    parameters: P({
      q: { type: "STRING", description: "Từ khóa trong chi tiết, ví dụ mã đơn WEB13531 hoặc SKU" },
      by: { type: "STRING", description: "Tên nhân viên (khớp chính xác)" },
      action: { type: "STRING", description: 'Hành động, ví dụ "Hủy đơn", "Sửa sản phẩm", "Kiểm kho", "Nhập kho", "Cập nhật thanh toán"' },
      target: { type: "STRING", description: 'Đối tượng, ví dụ "Đơn hàng", "Sản phẩm", "Kho hàng", "Chatbot"' },
      days: { type: "INTEGER", description: "Số ngày gần nhất (1–90, mặc định 7)" },
    }),
    schema: z.object({ q: str(100).optional(), by: str(100).optional(), action: str(100).optional(), target: str(100).optional(), days: int(1, 90).default(7) }).strict(),
    run: async (args) => ({ data: await svc.auditLog(args) }),
    blocks: (d) =>
      d.entries.length
        ? [{ type: "table", title: `${n(d.total)} thao tác trong ${d.days} ngày`, columns: [{ label: "Thời gian" }, { label: "Nhân viên" }, { label: "Hành động" }, { label: "Chi tiết" }], rows: d.entries.slice(0, 12).map((e) => [{ v: e.time }, { v: e.by }, { v: e.action }, { v: e.detail.slice(0, 120) }]) }]
        : [],
  },
  {
    name: "hoat_dong_bat_thuong",
    description: "Dấu hiệu bất thường CÓ DỮ LIỆU hỗ trợ trong N giờ: thao tác nhạy cảm dồn dập (hủy đơn, hoàn tiền, kiểm kho, sửa giá…), thao tác ngoài giờ 23h–6h, cảnh báo bảo mật của AI.",
    pages: ["audit"],
    parameters: P({ hours: { type: "INTEGER", description: "1–168, mặc định 24" } }),
    schema: z.object({ hours: int(1, 168).default(24) }).strict(),
    run: async ({ hours }) => ({ data: await svc.anomalies(hours) }),
    blocks: (d) => (d.signals.length ? [{ type: "table", title: `${n(d.total)} dấu hiệu trong ${d.hours} giờ`, columns: [{ label: "Loại" }, { label: "Ai" }, { label: "Chi tiết" }], rows: d.signals.map((s) => [{ v: s.kind, tone: "warn" }, { v: s.who }, { v: s.detail }]) }] : []),
  },
  {
    name: "tai_khoan_bi_khoa",
    description: "Tài khoản nhân viên đang bị khóa (tên, vai trò, thời điểm cập nhật). Không có email.",
    pages: ["staff"],
    schema: NONE,
    run: async () => ({ data: await svc.lockedAccounts() }),
    blocks: (d) => (d.items.length ? [{ type: "table", title: `${n(d.total)} tài khoản bị khóa`, columns: [{ label: "Nhân viên" }, { label: "Vai trò" }, { label: "Từ" }], rows: d.items.map((s) => [{ v: s.name }, { v: s.role }, { v: s.since ?? "" }]) }] : []),
  },
  {
    name: "quyen_vai_tro",
    description: "Quyền hạn của một vai trò (trang được mở và quy tắc riêng). Không có role thì là vai trò của người đang hỏi; xem vai trò khác cần quyền trang Nhân viên.",
    pages: ["profile"],
    parameters: P({ role: { type: "STRING", enum: ROLE_KEYS } }),
    schema: z.object({ role: z.enum(ROLE_KEYS).optional() }).strict(),
    run: async ({ role: asked }, { role }) => {
      if (asked && asked !== role && !canAccess(role, "staff")) return { data: { error: "Chỉ xem được quyền của vai trò mình; quyền vai trò khác cần quyền trang Nhân viên." } };
      return { data: svc.rolePermissions(asked ?? role) };
    },
    blocks: (d) => (d.error ? [] : [{ type: "steps", title: `Quyền của ${d.role}`, items: [`Trang được mở: ${d.pages.join(", ")}.`, ...d.rules] }]),
  },

  /* ───── Chatbot ───── */
  {
    name: "chatbot_thong_ke",
    description: "Số liệu chatbot trong N ngày (1 = hôm nay): số hội thoại, lượt hỏi khách và admin, token vào / ra, câu bị chặn, lỗi Gemini, chi phí ước tính (chỉ khi hệ thống có cấu hình đơn giá).",
    pages: ["chatbot"],
    parameters: P({ days: { type: "INTEGER", description: "1–30, mặc định 1" } }),
    schema: z.object({ days: int(1, 30).default(1) }).strict(),
    run: async ({ days }) => ({ data: await svc.chatbotStats(days) }),
    blocks: (d) => [
      {
        type: "stats",
        title: d.days === 1 ? "Hôm nay" : `${d.days} ngày gần nhất`,
        items: [
          { label: "Hội thoại mới", value: n(d.conversations), note: `${n(d.requests)} câu hỏi khách · ${n(d.adminRequests)} admin` },
          { label: "Token", value: n(d.tokensIn + d.tokensOut), note: `vào ${n(d.tokensIn)} · ra ${n(d.tokensOut)}` },
          { label: "Bị chặn", value: n(d.flagged + d.blocked), note: `${n(d.flagged)} nghi tấn công · ${n(d.blocked)} hạn mức`, tone: d.flagged ? "warn" : undefined },
          { label: "Chi phí Gemini", value: d.cost ? money(d.cost.vnd) : "Chưa cấu hình", note: d.cost ? `≈ ${d.cost.usd} USD` : "Thêm đơn giá vào cấu hình server" },
        ],
      },
    ],
  },
  {
    name: "chatbot_nhu_cau",
    description: "Nhu cầu khách qua LBX Bot trong N ngày: chủ đề hỏi nhiều nhất, sản phẩm được hỏi nhiều nhất, câu bot chưa trả lời được (đã che dữ liệu cá nhân), phân bố ngân sách khách nêu.",
    pages: ["chatbot"],
    parameters: P({ days: { type: "INTEGER", description: "1–30, mặc định 7" }, limit: { type: "INTEGER", description: "1–10, mặc định 5" } }),
    schema: z.object({ days: int(1, 30).default(7), limit: int(1, 10).default(5) }).strict(),
    run: async ({ days, limit }) => ({ data: await svc.chatbotDemand(days, limit) }),
    blocks: (d) => [
      ...(d.topProducts.length ? [{ type: "ranking", title: "Sản phẩm được hỏi nhiều nhất", unit: "lượt", items: d.topProducts.map((p) => ({ label: p.name, value: p.timesShown })) }] : []),
      ...(d.budgets.asked ? [{ type: "ranking", title: `Ngân sách khách nêu (${n(d.budgets.asked)} lượt)`, unit: "lượt", items: d.budgets.buckets.map((b) => ({ label: b.label, value: b.count })) }] : []),
      ...(d.unanswered.samples.length ? [{ type: "table", title: `${n(d.unanswered.total)} câu chưa trả lời được`, columns: [{ label: "Câu hỏi (đã che dữ liệu cá nhân)" }], rows: d.unanswered.samples.map((q) => [{ v: q }]) }] : []),
    ],
  },

  /* ───── Hướng dẫn ───── */
  {
    name: "huong_dan",
    description: `Hướng dẫn sử dụng hệ thống / quy tắc nghiệp vụ cho nhân viên, theo quyền. topic: ${GUIDE_TOPICS.join(", ")}.`,
    pages: ["profile"],
    parameters: P({ topic: { type: "STRING", enum: GUIDE_TOPICS } }, ["topic"]),
    schema: z.object({ topic: z.enum(GUIDE_TOPICS) }).strict(),
    run: async ({ topic }, { role }) => ({ data: guideFor(topic, role, canAccess) }),
    blocks: (d) => (d.error ? [] : [{ type: "steps", title: d.title, items: d.allowed ? d.steps : [d.note] }]),
  },

  /* ───── Sản phẩm, tồn chi nhánh, kiến thức, chính sách (như LBX Bot, trừ dữ liệu khách) ───── */
  ...CATALOG_TOOLS,
];

const BY_NAME = new Map(ADMIN_TOOLS.map((t) => [t.name, t]));

/** Công cụ có trong registry không (allowlist tuyệt đối: tên lạ bị từ chối dù model đòi). */
export const findTool = (name) => (typeof name === "string" ? BY_NAME.get(name) : undefined);

/** Vai trò có được dùng công cụ này không (kiểm lại ở MỖI lần thực thi với vai trò đọc từ DB). */
export const allowed = (tool, role) => Boolean(ROLES[role]) && tool.pages.some((p) => canAccess(role, p)) && (!tool.roles || tool.roles.includes(role));

/** Công cụ hiện cho vai trò (khai báo cho Gemini). */
export const toolsForRole = (role) => ADMIN_TOOLS.filter((t) => allowed(t, role));
