import { getTranslations } from "next-intl/server";
import { PageLook } from "@/components/look/page-look";
import { VisitBeacon } from "@/components/store/visit-beacon";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("NotFound");
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center" data-look="notFound.page">
      <PageLook pages={["site", "notFound"]} />
      <VisitBeacon notFound />
      <h1 className="text-2xl font-bold" data-look="notFound.title">
        {t("title")}
      </h1>
      <p className="text-muted-foreground" data-look="notFound.description">
        {t("description")}
      </p>
      <Button asChild data-look="notFound.button">
        <Link href="/">{t("backHome")}</Link>
      </Button>
    </main>
  );
}
