/**
 * POST /api/revalidate — backend gọi sau mỗi thay đổi ở admin để storefront hiện dữ liệu mới ngay,
 * thay vì chờ tối đa 60 giây (ISR). Body: { "tags": ["products", "categories", "stores", "posts"] }.
 * Bảo vệ bằng header x-revalidate-secret = REVALIDATE_SECRET (cùng giá trị trong server/.env).
 */
import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { CACHE_TAGS, type CacheTag } from "@/lib/catalog";

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !sameSecret(req.headers.get("x-revalidate-secret") ?? "", secret)) {
    return Response.json({ error: { code: "UNAUTHENTICATED", message: "Sai khóa revalidate." } }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { tags?: unknown } | null;
  const tags = Array.isArray(body?.tags) ? body.tags.filter((t): t is CacheTag => (CACHE_TAGS as readonly unknown[]).includes(t)) : [];
  // expire: 0 → lượt xem kế tiếp lấy dữ liệu mới luôn (không trả bản cũ trong lúc làm mới)
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: tags });
}
