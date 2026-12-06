import { redirect } from "@/lib/i18n/navigation";

/** The page appearance editor became the page builder (ADR 0005); old links lead there. */
export default async function AppearanceEditorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect({ href: "/admin/builder", locale: locale === "en" ? "en" : "fa" });
}
