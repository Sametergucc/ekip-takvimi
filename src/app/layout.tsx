import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import "@fontsource-variable/manrope";
import "@fontsource/caveat/latin-ext-600.css";
import "@fontsource/caveat/latin-600.css";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import "./globals.css";
import "./calendar.css";
import "./tear-off.css";

export const metadata: Metadata = {
  title: "Ekip Takvimi",
  description: "Kişisel planlar ve ekip etkinlikleri.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="tr"><body><Theme theme={neutralTheme} mode="light"><main id="uygulama">{children}</main></Theme></body></html>;
}
