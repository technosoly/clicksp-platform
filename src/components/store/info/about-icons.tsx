/**
 * Two-tone icons for the About page promises: a soft filled shape in the
 * card's tone under a crisp outline (inline SVG, colour from currentColor).
 */
const icons = {
  // A medal with a check: genuine, quality parts.
  genuine: {
    fill: "M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z",
    line: "M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm-2.5 6 1.8 1.8 3.2-3.3M8.6 13.9 7.2 21l4.8-2.4 4.8 2.4-1.4-7.1",
  },
  // A wrench: fitment checked.
  fitment: {
    fill: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z",
    line: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8Z",
  },
  // A parcel: delivery across the country.
  shipping: {
    fill: "M11 21.7a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4Z",
    line: "M11 21.7a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4ZM12 22V12M3.3 7 12 12l8.7-5M7.5 4.3l9 5.1",
  },
  // A speech bubble: expert advice.
  support: {
    fill: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z",
    line: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10ZM8 10h.01M12 10h.01M16 10h.01",
  },
} as const;

export type AboutIconName = keyof typeof icons;

export function AboutIcon({ name, className = "size-6" }: { name: AboutIconName; className?: string }) {
  const icon = icons[name];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={icon.fill} fill="currentColor" fillOpacity={0.18} stroke="none" />
      <path d={icon.line} />
    </svg>
  );
}
