import type { Metadata } from "next";
import { getStores } from "@/lib/catalog";
import { StoresView } from "./StoresView";

export const metadata: Metadata = { title: "Hệ Thống Cửa Hàng" };

export default async function StoresPage() {
  return <StoresView stores={await getStores()} />;
}
