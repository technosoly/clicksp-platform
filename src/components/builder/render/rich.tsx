import type { ReactNode } from "react";
import { safeHref, type RichText, type Run } from "@/modules/pagebuilder/domain/rich-text";

/** Builder rich text as React elements: text is escaped by React, links keep only safe addresses. */

function RunView({ run }: { run: Run }): ReactNode {
  let node: ReactNode = run.t;
  if (run.b) node = <strong>{node}</strong>;
  if (run.i) node = <em>{node}</em>;
  if (run.u) node = <u>{node}</u>;
  if (run.s) node = <s>{node}</s>;
  const href = run.href ? safeHref(run.href) : null;
  if (href) {
    const external = /^https?:/i.test(href);
    node = (
      <a href={href} className="underline underline-offset-4" {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {node}
      </a>
    );
  }
  return node;
}

const runs = (list: readonly Run[]) => list.map((r, i) => <RunView key={i} run={r} />);

export function RichView({ blocks }: { blocks: RichText | undefined }) {
  return (
    <>
      {(blocks ?? []).map((b, i) => {
        switch (b.k) {
          case "h2":
            return <h2 key={i} className="text-[1.5em] leading-snug font-bold [&:not(:first-child)]:mt-4">{runs(b.c)}</h2>;
          case "h3":
            return <h3 key={i} className="text-[1.25em] leading-snug font-bold [&:not(:first-child)]:mt-3">{runs(b.c)}</h3>;
          case "h4":
            return <h4 key={i} className="text-[1.1em] font-bold [&:not(:first-child)]:mt-3">{runs(b.c)}</h4>;
          case "quote":
            return <blockquote key={i} className="border-s-4 border-current/30 ps-4 italic [&:not(:first-child)]:mt-3">{runs(b.c)}</blockquote>;
          case "ul":
          case "ol": {
            const List = b.k;
            return (
              <List key={i} className={`${b.k === "ul" ? "list-disc" : "list-decimal"} space-y-1 ps-6 [&:not(:first-child)]:mt-3`}>
                {b.items.map((item, j) => (
                  <li key={j}>{runs(item)}</li>
                ))}
              </List>
            );
          }
          default:
            return <p key={i} className="whitespace-pre-line [&:not(:first-child)]:mt-3">{runs(b.c)}</p>;
        }
      })}
    </>
  );
}
