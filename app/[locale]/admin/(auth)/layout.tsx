import Image from "next/image";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { PageLook } from "@/components/look/page-look";

export default async function AdminAuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("Admin");
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted px-4 py-10" data-look="adminLogin.page">
      {/* The sign-in screens' look from the page appearance editor (theme colours plus the "admin sign-in" page). */}
      <PageLook pages={["site", "adminLogin"]} />
      <div className="flex items-center gap-3" data-look="adminLogin.brand">
        <Image src="/brand/clicksp-logo-128.webp" alt="" width={56} height={56} className="size-14 object-contain" data-look="adminLogin.logo" />
        <span className="text-lg font-bold">{t("title")}</span>
      </div>
      <div className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-sm sm:p-10" data-look="adminLogin.card">
        {children}
      </div>
      <LanguageSwitcher />
    </main>
  );
}
