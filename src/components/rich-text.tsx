import { Fragment } from "react";
import { parseDescription, type Inline, type TextSize } from "@/lib/rich-text";
import { cn } from "@/lib/utils/cn";

/**
 * Shows a product description written in the markup of src/lib/rich-text.
 * Text only ever becomes React text nodes (escaped), and sizes become fixed
 * class names: nothing from the description reaches HTML, attributes or CSS.
 * Works in server and client components.
 */

const SIZE_CLASS: Record<TextSize, string> = {
  sm: "text-[0.85em]",
  lg: "text-[1.2em] leading-[1.6]",
  xl: "text-[1.45em] leading-[1.5]",
};

function InlineNodes({ nodes }: { nodes: Inline[] }) {
  return nodes.map((n, i) =>
    n.type === "text" ? (
      <Fragment key={i}>{n.text}</Fragment>
    ) : (
      <span key={i} className={SIZE_CLASS[n.size]}>
        <InlineNodes nodes={n.children} />
      </span>
    ),
  );
}

function StarMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-[0.45em] size-[0.85em] shrink-0 fill-brand-orange">
      <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
    </svg>
  );
}

function DotMark() {
  return <span aria-hidden="true" className="mt-[0.7em] size-[0.4em] shrink-0 rounded-full bg-brand-orange" />;
}

export function RichText({ text, className, testId }: { text: string | null | undefined; className?: string; testId?: string }) {
  const blocks = parseDescription(text);
  if (blocks.length === 0) return null;
  return (
    <div className={cn("space-y-2 break-words", className)} data-testid={testId}>
      {blocks.map((b, i) =>
        b.type === "paragraph" ? (
          <p key={i}>
            {b.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 ? <br /> : null}
                <InlineNodes nodes={line} />
              </Fragment>
            ))}
          </p>
        ) : (
          <ul key={i} className="space-y-1" data-bullet={b.bullet}>
            {b.items.map((item, j) => (
              <li key={j} className="flex items-start gap-2">
                {b.bullet === "star" ? <StarMark /> : <DotMark />}
                <span className="min-w-0 flex-1">
                  <InlineNodes nodes={item} />
                </span>
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
