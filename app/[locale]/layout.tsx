import { SITE_OG_IMAGE } from "@/components/store/seo";
import "@fontsource-variable/vazirmatn/wght.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { LookPreviewBridge } from "@/components/look/look-preview-bridge";
import { NoPageZoom } from "@/components/no-page-zoom";
import { localeDirection, type Locale } from "@/lib/i18n/config";
import { routing } from "@/lib/i18n/routing";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: "#17191c",
  width: "device-width",
  initialScale: 1,
  // Lets the phone tab bar pad itself above the home indicator (safe-area insets).
  viewportFit: "cover",
  // Owner's choice: the page itself doesn't pinch- or double-tap-zoom, like a
  // native app. Opened photos keep their own zoom (ProductLightbox, ZoomableImage).
  // Also stops iOS zooming in when an input gets focus.
  maximumScale: 1,
  userScalable: false,
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  return {
    metadataBase: new URL(appUrl),
    title: { default: t("title"), template: `%s | ${t("siteName")}` },
    description: t("description"),
    applicationName: t("siteName"),
    alternates: {
      canonical: `/${locale}`,
      languages: { fa: "/fa", en: "/en", "x-default": "/fa" },
    },
    openGraph: {
      siteName: t("siteName"),
      locale: locale === "fa" ? "fa_IR" : "en_US",
      type: "website",
      images: [SITE_OG_IMAGE],
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
        { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: "/brand/apple-touch-icon.png",
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Common" });

  return (
    <html lang={locale === "fa" ? "fa-IR" : "en"} dir={localeDirection[locale as Locale]}>
      <head>
        {/* Enamad (e-namad trust seal) site ownership check: must be in the server-rendered <head>. */}
        <meta name="enamad" content="763104948" />
      </head>
      <body className="min-h-dvh antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
        >
          {t("skipToContent")}
        </a>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        {/* Only does something inside the page appearance editor's preview frame. */}
        <LookPreviewBridge />
        <NoPageZoom />
      </body>
    </html>
  );
}
