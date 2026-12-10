import { getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card } from "@/components/admin/admin-ui";
import { formatDate } from "@/lib/i18n/dates";
import type { Locale } from "@/lib/i18n/config";
import { resendProductAction } from "@/modules/channels/api/channel-actions";
import type { productChannelPosts } from "@/modules/channels/service/autopost";

type Posts = NonNullable<Awaited<ReturnType<typeof productChannelPosts>>>;

/** On the product admin page: where the product was posted (Telegram, Bale), and "Send again". */
export async function ProductChannelPosts({ productId, posts, published, locale }: { productId: string; posts: Posts; published: boolean; locale: Locale }) {
  const t = await getTranslations("AdminChannels");
  const when = (date: Date) => formatDate(date, locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <Card title={t("productTitle")} description={t("productHelp")} testId="admin-product-channels">
      <ul className="divide-y">
        {posts.map((c) => (
          <li key={c.channel} className="flex flex-wrap items-start justify-between gap-3 py-3" data-testid={`admin-product-channel-${c.channel}`}>
            <span className="flex flex-col gap-1 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{t(`names.${c.channel}`)}</span>
                {c.post?.status === "sent" ? <Badge tone="success">{t("posted")}</Badge> : c.post?.status === "relayed" ? <Badge tone="success">{t("relayed")}</Badge> : c.post?.status === "failed" ? <Badge tone="danger">{t("failed")}</Badge> : <Badge>{t("notPosted")}</Badge>}
                {c.configured ? null : <Badge tone="danger">{t("notOnServer")}</Badge>}
              </span>
              {c.post?.status !== "failed" && c.post?.sentAt ? (
                <span className="text-muted-foreground">
                  {t("postedAt", { time: when(c.post.sentAt) })}
                  {c.post.link ? (
                    <>
                      {" · "}
                      <a href={c.post.link} target="_blank" rel="noopener noreferrer" className="underline">
                        {t("viewPost")}
                      </a>
                    </>
                  ) : null}
                </span>
              ) : null}
              {c.post?.lastError ? (
                <span className="text-destructive" data-testid="admin-product-channel-error">
                  {t("lastError", { time: when(c.post.triedAt) })} <span dir="ltr">{c.post.lastError}</span>
                </span>
              ) : null}
              {!c.post && c.configured && !c.autopost ? <span className="text-muted-foreground">{t("autopostOff")}</span> : null}
            </span>
            {c.configured && published ? (
              <ActionForm action={resendProductAction} submitLabel={c.post && c.post.status !== "failed" ? t("sendAgain") : t("sendNow")} submitVariant="outline" testId={`admin-product-channel-send-${c.channel}`} namespace="AdminChannels">
                <input type="hidden" name="productId" value={productId} />
                <input type="hidden" name="channel" value={c.channel} />
              </ActionForm>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
