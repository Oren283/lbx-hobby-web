import { Header } from "@/components/Header";
import { NavBar } from "@/components/NavBar";
import { Footer } from "@/components/Footer";
import { CartDrawer } from "@/components/CartDrawer";
import { ChatBot } from "@/components/ChatBot";
import { FloatingContact, MemberPill } from "@/components/Floating";
import { getCategories, getStores } from "@/lib/catalog";

/** Layout cửa hàng: Header + NavBar đỏ + nội dung (max 1440) + Footer + nút nổi. */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [categories, stores] = await Promise.all([getCategories(), getStores()]);
  return (
    <>
      <Header />
      <NavBar categories={categories} />
      <main className="mx-auto max-w-page">{children}</main>
      <Footer stores={stores} />
      <FloatingContact />
      <MemberPill />
      <CartDrawer />
      <ChatBot />
    </>
  );
}
