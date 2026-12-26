import type { Metadata } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./font.css";
import "./globals.css";

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "SumProof — Receipt Verification & Filing Search",
  description:
    "Scan receipts, verify line-item arithmetic automatically, and search cited answers across SEC filings.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("sumproof-theme");if(t==="dark"||t==="light"){document.documentElement.setAttribute("data-theme",t);}else{document.documentElement.setAttribute("data-theme","light");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={plexMono.variable}>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
