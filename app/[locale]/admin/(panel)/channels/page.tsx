import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, PageHeader } from "@/components/admin/admin-ui";
import { isLocale } from "@/lib/i18n/config";
import { formatCount } from "@/lib/i18n/numbers";
import { setAutopostAction } from "@/modules/channels/api/channel-actions";
import { channelsForAdmin } from "@/modules/channels/service/autopost";
import { adminPage } from "@/modules/identity/api/admin-page";

export default async function AdminChannelsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data } = await adminPage(locale, (actor) => channelsForAdmin(actor), "/admin/channels");
  const t = await getTranslations("AdminChannels");
  const loc = isLocale(locale) ? locale : "fa";

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} testId="admin-channels-heading" />
      <Card title={t("channelsTitle")} description={t("channelsHelp")} testId="admin-channels-list">
        <ul className="divide-y">
          {data.map((c) => (
            <li key={c.channel} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`admin-channel-${c.channel}`}>
              <span className="flex flex-col gap-1 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t(`names.${c.channel}`)}</span>
                  {c.configured ? (
                    c.autopost ? (
                      <Badge tone="success">{t("on")}</Badge>
                    ) : (
                      <Badge>{t("off")}</Badge>
                    )
                  ) : (
                    <Badge tone="danger">{t("notOnServer")}</Badge>
                  )}
                  {c.configured && c.route !== "direct" ? <Badge tone="orange">{t(`route.${c.route}`)}</Badge> : null}
                </span>
                {c.chatId ? (
                  <span className="text-muted-foreground" dir="ltr">
                    {c.chatId}
                  </span>
                ) : null}
                <span className="text-muted-foreground">{t("counts", { sent: formatCount(c.sent, loc), failed: formatCount(c.failed, loc) })}</span>
              </span>
              {c.configured || c.autopost ? (
                <ActionForm action={setAutopostAction} submitLabel={c.autopost ? t("switchOff") : t("switchOn")} submitVariant="outline" testId={`admin-channel-toggle-${c.channel}`} namespace="AdminChannels">
                  <input type="hidden" name="channel" value={c.channel} />
                  <input type="hidden" name="autopost" value={c.autopost ? "off" : "on"} />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t("howTitle")}>
        <ol className="list-decimal space-y-2 ps-5 text-sm text-muted-foreground">
          <li>{t("how1")}</li>
          <li>{t("how2")}</li>
          <li>{t("how3")}</li>
          <li>{t("how4")}</li>
          <li>{t("how5")}</li>
        </ol>
      </Card>
    </>
  );
}
