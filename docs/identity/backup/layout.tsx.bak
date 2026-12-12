import type { Metadata, Viewport } from "next";
import { Figtree, Fraunces } from "next/font/google";
import { I18nProvider } from "@/components/I18nProvider";
import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";
import "./globals.css";

// Fraunces : caractère d'affiche chaleureux (axe SOFT pour des formes arrondies). Figtree : texte très lisible.
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["SOFT", "WONK", "opsz"], display: "swap" });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], display: "swap" });

const messages = getMessages(DEFAULT_LOCALE);

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: messages.home.meta.title,
  description: messages.home.meta.description,
  openGraph: { title: messages.home.meta.title, description: messages.home.meta.description, type: "website", locale: "fr_FR" },
};

export const viewport: Viewport = { themeColor: "#fbf3e4", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={DEFAULT_LOCALE} data-scroll-behavior="smooth" className={`${fraunces.variable} ${figtree.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={DEFAULT_LOCALE} messages={messages}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
