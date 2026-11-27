import type { Metadata } from "next";
import { Lexend, Roboto } from "next/font/google";
import { ShopProvider } from "@/lib/store";
import "./globals.css";

const lexend = Lexend({ subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700", "900"], variable: "--font-lexend" });
const roboto = Roboto({ subsets: ["latin", "vietnamese"], weight: ["400", "500", "700"], variable: "--font-roboto" });

export const metadata: Metadata = {
  title: { default: "LBX HOBBY – Mô hình Gundam, Metal Build, Model Kit", template: "%s | LBX HOBBY" },
  description: "Cửa hàng mô hình Gunpla, Metal Build, Model Kit, Action Figure và dụng cụ hobby chính hãng.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${lexend.variable} ${roboto.variable}`}>
      <body>
        <ShopProvider>{children}</ShopProvider>
      </body>
    </html>
  );
}
