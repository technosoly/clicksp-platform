import { BuilderPage } from "@/components/builder/builder-page";
import { PageLook } from "@/components/look/page-look";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhoneLoginForm } from "@/components/auth/phone-login-form";
import { redirect } from "@/lib/i18n/navigation";
import { readSessionToken } from "@/modules/identity/api/cookies";
import { afterSignIn } from "@/modules/identity/api/after-sign-in";
import { getCustomer, isPhoneLoginAvailable } from "@/modules/identity/service/customer-auth";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "CustomerAuth" });
  return { title: t("title"), robots: { index: false } };
}

export default async function CustomerLoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string | string[] }> }) {
  const { locale } = await params;
  const next = afterSignIn((await searchParams).next);
  setRequestLocale(locale);
  if (await getCustomer(await readSessionToken("customer"))) redirect({ href: next, locale });
  const t = await getTranslations("CustomerAuth");
  const available = isPhoneLoginAvailable();
  const main = (
    <div className="mx-auto max-w-lg px-4 py-10" data-look="customerLogin.page">
      <PageLook page="customerLogin" />
      <div className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm sm:p-10" data-look="customerLogin.card">
        <div className="space-y-1">
          <h1 className="text-xl font-bold" data-testid="customer-login-heading">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground" data-look="customerLogin.subtitle">{t("subtitle")}</p>
        </div>
        {available ? (
          <PhoneLoginForm next={next} />
        ) : (
          <p role="status" data-testid="phone-login-unavailable" className="rounded-md bg-muted px-3 py-2 text-sm">
            {t("unavailable")}
          </p>
        )}
      </div>
    </div>
  );
  return <BuilderPage page="customerLogin" locale={locale === "en" ? "en" : "fa"} natives={{ "customerLogin.main": main }} />;
}
