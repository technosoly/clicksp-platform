/**
 * Studio photos for the three main categories, made from the owner's
 * originals as square WebP files at three widths in
 * public/home/categories/v1 (the folder name is a version). A category is
 * matched by words in its name or slug, the same way as its icon. Used by
 * the home page tiles and the phone categories sheet when the owner has not
 * uploaded a picture for the category.
 */
const PHOTOS: { words: string[]; name: string }[] = [
  { words: ["مصرفی", "consumable"], name: "consumables" },
  { words: ["بدنه", "body"], name: "body" },
  { words: ["اکسسوری", "accessor"], name: "accessories" },
];
const WIDTHS = [480, 768, 1080] as const;

export type CategoryPhoto = { src: string; srcSet: string };

export function categoryPhoto(name: string, slug: string): CategoryPhoto | undefined {
  const text = `${name} ${slug}`.toLowerCase();
  const photo = PHOTOS.find((p) => p.words.some((w) => text.includes(w)))?.name;
  if (!photo) return undefined;
  return {
    src: `/home/categories/v1/${photo}-480.webp`,
    srcSet: WIDTHS.map((w) => `/home/categories/v1/${photo}-${w}.webp ${w}w`).join(", "),
  };
}
