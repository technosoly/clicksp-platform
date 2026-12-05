import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { Link, redirect } from "@/lib/i18n/navigation";
import { currentAdmin } from "@/modules/identity/api/admin-guard";

export default async function AdminLoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ "look-preview"?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const admin = await currentAdmin();
  // In the appearance editor's preview the form shows even though the Super Admin is signed in.
  const preview = (await searchParams)["look-preview"] === "1";
  if (admin?.mfa === "ok" && !preview) redirect({ href: "/admin", locale });
  const t = await getTranslations("AdminAuth");
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-bold" data-testid="admin-login-heading">
          {t("loginTitle")}
        </h1>
        <p className="text-sm text-muted-foreground" data-look="adminLogin.subtitle">{t("loginSubtitle")}</p>
      </div>
      <AdminLoginForm />
      <Link href="/admin/forgot-password" className="block text-center text-sm text-brand-orange-strong underline" data-testid="admin-forgot-password">
        {t("forgotLink")}
      </Link>
    </div>
  );
}
