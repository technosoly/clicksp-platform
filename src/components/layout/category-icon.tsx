import type { ReactNode } from "react";

/**
 * A line icon for a product category, chosen from words in its name or slug
 * (engine, brakes, wheels, electrics, oil, body, accessories, riding gear,
 * transmission, suspension), with a wrench for anything else. Used when the
 * owner has not uploaded a picture for the category.
 */
const DROP = <path d="M12 3s-6 6.6-6 11a6 6 0 0 0 12 0c0-4.4-6-11-6-11Z" />;
const BODY = (
  <>
    <path d="M4 15c1.5-4 4.5-6.5 9-6.5h3l4 6.5v2.5H4Z" />
    <circle cx="8.5" cy="17.5" r="2" />
    <circle cx="16" cy="17.5" r="2" />
  </>
);
const STAR = <path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4l-5.3 3 1.2-6-4.5-4.1 6-.7Z" />;

const ICONS: { words: string[]; draw: ReactNode }[] = [
  // The three main categories come first: their names also contain «موتور»
  // (motorcycle), which would otherwise pick the engine icon.
  { words: ["مصرفی", "consumable"], draw: DROP },
  { words: ["بدنه", "body"], draw: BODY },
  { words: ["اکسسوری", "accessor"], draw: STAR },
  {
    words: ["ترمز", "لنت", "دیسک", "brake"],
    draw: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" />
      </>
    ),
  },
  {
    words: ["لاستیک", "تایر", "رینگ", "چرخ", "تیوب", "tire", "tyre", "wheel", "rim"],
    draw: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <path d="M12 7v3M12 14v3M7 12h3M14 12h3" />
      </>
    ),
  },
  {
    words: ["برق", "باتری", "چراغ", "سیم", "استارت", "کوئل", "electric", "battery", "light", "lamp"],
    draw: <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8Z" />,
  },
  {
    words: ["روغن", "فیلتر", "oil", "filter", "lubric"],
    draw: DROP,
  },
  {
    words: ["زنجیر", "کلاچ", "گیربکس", "دنده", "استارتر", "chain", "clutch", "gear", "sprocket", "transmission"],
    draw: (
      <>
        <rect x="2.5" y="8.5" width="10" height="7" rx="3.5" />
        <rect x="11.5" y="8.5" width="10" height="7" rx="3.5" />
      </>
    ),
  },
  {
    words: ["کمک", "فنر", "دوشاخ", "سیبک", "suspension", "shock", "fork", "spring"],
    draw: <path d="M12 2.5v3M12 18.5v3M8 5.5h8M8 18.5h8M8 8.5l8 2M8 10.5l8 2M8 12.5l8 2M8 14.5l8 2" />,
  },
  {
    words: ["موتور", "پیستون", "سیلندر", "سرسیلندر", "کاربراتور", "انژکتور", "engine", "piston", "cylinder", "carb"],
    draw: (
      <>
        <rect x="4" y="8" width="13" height="10" rx="1.5" />
        <path d="M7 8V5.5h7V8M17 11h2.5v4H17M4 12H2.5M8 12h5M8 15h5" />
      </>
    ),
  },
  {
    words: ["کلاه", "لباس", "دستکش", "کاپشن", "ایمنی", "helmet", "glove", "jacket", "apparel", "gear-"],
    draw: <path d="M3.5 15.5a8.5 8.5 0 0 1 17 0v2h-9l-2-4H3.5ZM12 7.5c2.5 0 4.5 1.5 5.5 3.5" />,
  },
  {
    words: ["قاب", "گلگیر", "زین", "باک", "آینه", "fairing", "seat", "mirror", "tank"],
    draw: BODY,
  },
  {
    words: ["جانبی", "تزئینی"],
    draw: STAR,
  },
];

const WRENCH = <path d="M14.5 4.5a4.5 4.5 0 0 0-4.3 5.8L3.5 17v3.5H7l6.7-6.7a4.5 4.5 0 0 0 5.8-5.8l-2.8 2.8-2.7-.8-.8-2.7Z" />;

export function categoryIcon(name: string, slug: string): ReactNode {
  const text = `${name} ${slug}`.toLowerCase();
  return ICONS.find((i) => i.words.some((w) => text.includes(w)))?.draw ?? WRENCH;
}

export function CategoryIcon({ name, slug, className }: { name: string; slug: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {categoryIcon(name, slug)}
    </svg>
  );
}
