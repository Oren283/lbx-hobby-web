import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import { AdminProvider } from "@/lib/store";
import "./globals.css";

const lexend = Lexend({ subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700", "900"], variable: "--font-lexend" });

export const metadata: Metadata = {
  title: { default: "Quản trị LBX HOBBY", template: "%s · Quản trị LBX HOBBY" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={lexend.variable} suppressHydrationWarning>
      <head>
        {/* đặt theme trước khi vẽ để không nháy sáng/tối */}
        <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=JSON.parse(localStorage.getItem('lbx-adm-theme'))||'light'}catch(e){}` }} />
      </head>
      <body>
        <AdminProvider>{children}</AdminProvider>
      </body>
    </html>
  );
}
