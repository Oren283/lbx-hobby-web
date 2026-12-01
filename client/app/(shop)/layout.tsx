import { Header } from "@/components/Header";
import { NavBar } from "@/components/NavBar";
import { Footer } from "@/components/Footer";
import { CartDrawer } from "@/components/CartDrawer";
import { ChatBot } from "@/components/ChatBot";
import { FloatingContact, MemberPill } from "@/components/Floating";

/** Layout cửa hàng: Header + NavBar đỏ + nội dung (max 1440) + Footer + nút nổi. */
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <NavBar />
      <main className="mx-auto max-w-page">{children}</main>
      <Footer />
      <FloatingContact />
      <MemberPill />
      <CartDrawer />
      <ChatBot />
    </>
  );
}
