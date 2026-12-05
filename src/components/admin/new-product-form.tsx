"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ActionFeedback } from "@/components/admin/action-form";
import { Badge } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/i18n/numbers";
import { useRouter } from "@/lib/i18n/navigation";
import { addProductImageAction, createProductAction, setProductStatusAction, variantImageAction, type NewProductState } from "@/modules/catalog/api/catalog-actions";

const MEDIA_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime";

interface PickedMedia {
  key: string;
  file: File;
  url: string;
  kind: "image" | "video";
}

type Step = { kind: "idle" } | { kind: "saving" } | { kind: "uploading"; done: number; total: number } | { kind: "finishing" };

/**
 * The new product form: everything the full edit page has (details,
 * categories, brand and model, photos and videos, versions with their own
 * prices, stock and photo, publishing) filled in once. Submitting saves the
 * product with its versions, then uploads the photos one by one (each request
 * stays under the upload limit) and opens the product's page. The server
 * checks and authorizes every step.
 */
export function NewProductForm({
  details,
  mainVersion,
  extraVersions,
  mediaLimit,
  canPublish,
  testId,
}: {
  details: ReactNode;
  mainVersion: ReactNode;
  /** Field sets for extra versions, one per slot (slot n has fields named `v{n}-...`). */
  extraVersions: ReactNode[];
  mediaLimit: number;
  canPublish: boolean;
  testId?: string;
}) {
  const t = useTranslations("AdminCatalog");
  const common = useTranslations("AdminForms");
  const locale = useLocale();
  const loc = locale === "en" ? "en" : "fa";
  const router = useRouter();
  const [state, setState] = useState<NewProductState>({});
  const [step, setStep] = useState<Step>({ kind: "idle" });
  // Active extra version slots (1-based), in the order they were added.
  const [slots, setSlots] = useState<number[]>([]);
  // Bumped when a slot is removed, so its fields start empty if it is used again.
  const [slotKeys, setSlotKeys] = useState<Record<number, number>>({});
  const [media, setMedia] = useState<PickedMedia[]>([]);
  // The photo shown for each version (slot 0 is the main version), by media key.
  const [photoFor, setPhotoFor] = useState<Record<number, string>>({});
  const mediaRef = useRef(media);
  mediaRef.current = media;
  useEffect(() => () => mediaRef.current.forEach((m) => URL.revokeObjectURL(m.url)), []);

  const pending = step.kind !== "idle";
  const photos = media.filter((m) => m.kind === "image");
  const freeSlot = Array.from({ length: extraVersions.length }, (_, i) => i + 1).find((s) => !slots.includes(s));
  const pickPhotos = slots.length > 0 && photos.length > 0;

  function addMedia(files: FileList | null) {
    if (!files) return;
    const room = mediaLimit - media.length;
    const picked = Array.from(files)
      .slice(0, Math.max(0, room))
      .map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, url: URL.createObjectURL(file), kind: file.type.startsWith("video/") ? ("video" as const) : ("image" as const) }));
    setMedia((list) => [...list, ...picked]);
  }

  function moveMedia(index: number, to: number) {
    setMedia((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }

  function removeMedia(key: string) {
    setMedia((list) => {
      const gone = list.find((m) => m.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      return list.filter((m) => m.key !== key);
    });
    setPhotoFor((map) => Object.fromEntries(Object.entries(map).filter(([, k]) => k !== key)));
  }

  function removeSlot(slot: number) {
    setSlots((list) => list.filter((s) => s !== slot));
    setSlotKeys((keys) => ({ ...keys, [slot]: (keys[slot] ?? 0) + 1 }));
    setPhotoFor((map) => Object.fromEntries(Object.entries(map).filter(([s]) => Number(s) !== slot)));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const publish = data.get("publishNow") === "on";
    data.delete("publishNow");
    setState({});
    setStep({ kind: "saving" });
    let result: NewProductState;
    try {
      result = await createProductAction({}, data);
    } catch {
      result = { error: "unexpected" };
    }
    if (!result.ok || !result.productId) {
      setState(result);
      setStep({ kind: "idle" });
      if (result.slot) form.querySelector(`[data-version-slot="${result.slot}"]`)?.scrollIntoView({ block: "center" });
      return;
    }
    const productId = result.productId;
    const base = () => {
      const fd = new FormData();
      fd.set("locale", locale);
      fd.set("productId", productId);
      return fd;
    };
    let message = result.message ?? "productCreated";
    const imageIds = new Map<string, string>();
    for (const [i, item] of media.entries()) {
      setStep({ kind: "uploading", done: i + 1, total: media.length });
      const fd = base();
      fd.set("image", item.file);
      const uploaded = await addProductImageAction({}, fd).catch(() => ({ error: "unexpected" }) as NewProductState);
      if (uploaded.ok && uploaded.id) imageIds.set(item.key, uploaded.id);
      else message = "productCreatedMediaFailed";
    }
    setStep({ kind: "finishing" });
    for (const [slot, key] of Object.entries(photoFor)) {
      const variantId = result.variantIds?.[Number(slot)];
      const imageId = imageIds.get(key);
      if (!variantId || !imageId) continue;
      const fd = base();
      fd.set("variantId", variantId);
      fd.set("imageId", imageId);
      await variantImageAction({}, fd).catch(() => null);
    }
    if (publish) {
      const fd = base();
      fd.set("status", "active");
      const published = await setProductStatusAction({}, fd).catch(() => ({ error: "unexpected" }) as NewProductState);
      if (!published.ok && message === "productCreated") message = "productCreatedNotPublished";
    }
    router.push(`/admin/products/${productId}?created=${message}`);
  }

  const versionTitle = (slot: number) => t("versionNumber", { number: formatCount(slots.indexOf(slot) + 2, loc) });

  const photoPicker = (slot: number) =>
    pickPhotos ? (
      <div className="mt-3 rounded-lg border bg-muted/30 p-3" data-testid="admin-new-variant-image">
        <p className="text-sm font-medium">{t("variantImageTitle")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("variantImageHelp")}</p>
        <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-8" role="radiogroup" aria-label={t("variantImageTitle")}>
          <button
            type="button"
            role="radio"
            aria-checked={!photoFor[slot]}
            onClick={() => setPhotoFor((map) => Object.fromEntries(Object.entries(map).filter(([s]) => Number(s) !== slot)))}
            className="flex aspect-square items-center justify-center rounded-lg border-2 bg-background p-1 text-center text-xs text-muted-foreground aria-checked:border-brand-orange-strong aria-checked:bg-brand-orange/10 aria-checked:text-foreground"
          >
            {t("variantImageNone")}
          </button>
          {photos.map((p, i) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={photoFor[slot] === p.key}
              aria-label={t("variantImageFor", { name: formatCount(i + 1, loc) })}
              onClick={() => setPhotoFor((map) => ({ ...map, [slot]: p.key }))}
              className="relative block aspect-square overflow-hidden rounded-lg border-2 bg-background aria-checked:border-brand-orange-strong aria-checked:shadow-md"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL), not a served image */}
              <img src={p.url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate data-testid={testId}>
      <input type="hidden" name="locale" value={locale} />

      <section className="rounded-xl border bg-card p-5" aria-labelledby="new-product-details">
        <h2 id="new-product-details" className="mb-3 text-lg font-semibold">
          {t("detailsTitle")}
        </h2>
        {details}
      </section>

      <section className="rounded-xl border bg-card p-5" data-testid="admin-new-product-media" aria-labelledby="new-product-media">
        <h2 id="new-product-media" className="text-lg font-semibold">
          {t("galleryTitle")}
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">{t("galleryNewHelp", { count: formatCount(mediaLimit, loc) })}</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {media.map((item, index) => {
            const primary = item.kind === "image" && photos[0]?.key === item.key;
            return (
              <li key={item.key} className="space-y-2" data-testid="admin-new-media-row">
                <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
                  {item.kind === "video" ? (
                    <video src={item.url} className="size-full object-cover" muted playsInline preload="metadata" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL), not a served image
                    <img src={item.url} alt="" className="size-full object-cover" />
                  )}
                  <span className="absolute start-1.5 top-1.5 flex gap-1">
                    {primary ? <Badge tone="success">{t("primaryImage")}</Badge> : null}
                    {item.kind === "video" ? <Badge tone="brand">{t("video")}</Badge> : null}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {item.kind === "image" && !primary ? (
                    <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => moveMedia(index, 0)}>
                      {t("makePrimary")}
                    </Button>
                  ) : null}
                  {index > 0 ? (
                    <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => moveMedia(index, index - 1)} aria-label={t("moveUp")}>
                      →
                    </Button>
                  ) : null}
                  {index < media.length - 1 ? (
                    <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => moveMedia(index, index + 1)} aria-label={t("moveDown")}>
                      ←
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => removeMedia(item.key)}>
                    {t("remove")}
                  </Button>
                </div>
              </li>
            );
          })}
          {media.length < mediaLimit ? (
            <li>
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-2 text-center text-xs text-muted-foreground hover:border-brand-orange hover:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring" data-testid="admin-new-media-add">
                <span aria-hidden className="text-2xl leading-none">
                  +
                </span>
                <span>{t("addMedia")}</span>
                <input
                  type="file"
                  accept={MEDIA_ACCEPT}
                  multiple
                  className="sr-only"
                  disabled={pending}
                  onChange={(e) => {
                    addMedia(e.currentTarget.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </li>
          ) : null}
        </ul>
      </section>

      <section className="space-y-3" data-testid="admin-new-product-variants">
        <div>
          <h2 className="text-lg font-semibold">{t("variantsTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("variantsNewHelp")}</p>
        </div>
        <fieldset className="rounded-xl border bg-card p-5" data-version-slot="0">
          <legend className="sr-only">{t("mainVariant")}</legend>
          <p className="mb-3 flex items-center gap-2 font-semibold">
            {t("mainVariant")} <Badge tone="brand">{t("versionNumber", { number: formatCount(1, loc) })}</Badge>
          </p>
          {mainVersion}
          {photoPicker(0)}
        </fieldset>
        {extraVersions.map((fields, i) => {
          const slot = i + 1;
          const active = slots.includes(slot);
          return (
            <fieldset key={`${slot}-${slotKeys[slot] ?? 0}`} disabled={!active || pending} hidden={!active} className="rounded-xl border bg-card p-5" data-version-slot={slot} data-testid="admin-new-variant">
              <legend className="sr-only">{active ? versionTitle(slot) : null}</legend>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{active ? versionTitle(slot) : null}</p>
                <Button type="button" size="sm" variant="destructive" onClick={() => removeSlot(slot)} data-testid="admin-new-variant-remove">
                  {t("removeVariant")}
                </Button>
              </div>
              {fields}
              {active ? photoPicker(slot) : null}
            </fieldset>
          );
        })}
        {freeSlot ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setSlots((list) => [...list, freeSlot])} data-testid="admin-new-variant-add">
            {t("addVariant")}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t("versionsFull")}</p>
        )}
      </section>

      <div className="space-y-3 rounded-xl border bg-card p-5">
        {canPublish ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="publishNow" className="size-4 accent-brand-orange" disabled={pending} data-testid="admin-product-publish-now" />
            {t("publishNow")}
          </label>
        ) : null}
        <p className="text-xs text-muted-foreground">{t("draftNote")}</p>
        {state.error && state.slot ? (
          <p className="text-sm font-medium text-destructive">{t("versionProblem", { number: formatCount(slots.indexOf(state.slot) + 2, loc) })}</p>
        ) : null}
        <ActionFeedback state={state} namespace="AdminCatalog" />
        {step.kind !== "idle" ? (
          <p role="status" className="text-sm text-muted-foreground" data-testid="admin-product-create-progress">
            {step.kind === "uploading" ? t("uploadingMedia", { done: formatCount(step.done, loc), total: formatCount(step.total, loc) }) : common("working")}
          </p>
        ) : null}
        <Button type="submit" disabled={pending} aria-disabled={pending} data-testid={testId ? `${testId}-submit` : undefined}>
          {pending ? common("working") : t("createProduct")}
        </Button>
      </div>
    </form>
  );
}
