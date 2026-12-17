// Công cụ kiến thức và chính sách của LBX Bot (API.md §6.8 Tool registry): RAG trên tài liệu, tin tức,
// chính sách (phí ship, thanh toán, cọc) và cửa hàng.
import { z } from "zod";
import { listPublic as listPosts, getPublic as getPost } from "../../posts/post.service.js";
import { Store } from "../../stores/store.model.js";
import { vnpayEnabled } from "../../orders/vnpay.js";
import { retrieve } from "../rag.service.js";
import { env } from "../../../config/env.js";
import { str } from "./shared.js";

/** Đoạn tài liệu (không phải sản phẩm) gần nghĩa nhất với câu hỏi. */
async function documents(question, ctx, k) {
  const hits = await retrieve(question, k + 4, ctx.settings.minScore);
  return hits.filter((h) => !h.sku).slice(0, k).map((h) => h.text.slice(0, 1500));
}

export const knowledgeFunctions = [
  {
    tool: "KnowledgeBaseTool",
    name: "tra_cuu_kien_thuc",
    description: "Tra cứu tài liệu của shop (hướng dẫn lắp ráp, dụng cụ, bảo quản, giới thiệu, câu hỏi thường gặp) theo câu hỏi. Không chứa giá / tồn kho.",
    parameters: { type: "OBJECT", properties: { cauHoi: { type: "STRING", description: "Câu hỏi hoặc chủ đề" } }, required: ["cauHoi"] },
    schema: z.object({ cauHoi: str(300).min(1) }),
    run: async ({ cauHoi }, ctx) => {
      const taiLieu = await documents(cauHoi, ctx, 4);
      return taiLieu.length ? { taiLieu } : { taiLieu, khongCoTaiLieu: true };
    },
  },
  {
    tool: "KnowledgeBaseTool",
    name: "tin_tuc",
    description: "Tin tức của shop. Không có slug: danh sách bài mới nhất. Có slug: nội dung một bài.",
    parameters: { type: "OBJECT", properties: { slug: { type: "STRING" } } },
    schema: z.object({ slug: str(200).optional() }),
    run: async ({ slug }) => {
      if (!slug) return { items: (await listPosts({ page: 1, limit: 5 })).items.map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt })) };
      const p = await getPost(slug);
      return { title: p.title, body: (p.body ?? []).join("\n").slice(0, 4000) };
    },
  },
  {
    tool: "PolicyTool",
    name: "chinh_sach",
    description: "Chính sách cửa hàng: phí vận chuyển, phương thức thanh toán, đặt cọc hàng order, COD, đổi trả, bảo hành, hủy đơn, trả góp (số liệu cấu hình + tài liệu chính sách liên quan).",
    parameters: { type: "OBJECT", properties: { chuDe: { type: "STRING", description: "Chủ đề khách hỏi, vd. đổi trả, bảo hành, phí ship" } } },
    schema: z.object({ chuDe: str(200).optional() }),
    run: async ({ chuDe }, ctx) => ({
      phiVanChuyen: { haNoiVaTpHcm: env.SHIPPING_FEE_INNER, tinhKhac: env.SHIPPING_FEE_OUTER, nhanTaiCuaHang: 0 },
      thanhToan: [
        "Chuyển khoản VietQR (ghi mã đơn trong nội dung)",
        ...(vnpayEnabled() ? ["VNPay"] : []),
        "COD (thanh toán khi nhận hàng), không áp dụng cho đơn có hàng đặt trước",
      ],
      hangDatTruoc: "Đơn có hàng đặt trước trả trước tiền cọc online; phần còn lại thanh toán khi hàng về.",
      taiLieu: await documents(`chính sách ${chuDe ?? ""}`.trim(), ctx, 3),
    }),
  },
  {
    tool: "PolicyTool",
    name: "danh_sach_cua_hang",
    description: "Các cửa hàng đang mở: tên, tỉnh thành, địa chỉ, điện thoại.",
    run: async () => (await Store.find({ status: "OPEN" }).lean()).map(({ name, province, address, phone }) => ({ name, province, address, phone })),
  },
];
