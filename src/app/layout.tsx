import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ekip Takvimi",
  description: "Kişisel planlar ve ekip etkinlikleri.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="tr"><body><main>{children}</main></body></html>;
}
