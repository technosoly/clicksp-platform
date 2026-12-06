import { describe, expect, it } from "vitest";
import { codeOf, emptyDocument, validateDocument, type BuilderDocument, type Node } from "../domain/document";
import { documentCss } from "../domain/css";
import { ELEMENTS } from "../domain/elements";
import { sanitizeHtml } from "../domain/html";
import { checkSlug, defaultDocument, SYSTEM_PAGES } from "../domain/pages";
import { safeHref } from "../domain/rich-text";
import { declarations, effectiveStyle, scopedCss } from "../domain/style";
import { createNode, duplicateNode, findNode, insertNode, moveNode, PRESETS, removeNode } from "../domain/tree";

const node = (id: string, type: string, props: Record<string, unknown>, extra: Partial<Node> = {}): Node => ({ id, type, props, ...extra });
const doc = (nodes: Node[], settings: BuilderDocument["settings"] = {}): BuilderDocument => ({ v: 1, nodes, settings });

describe("element registry", () => {
  it("gives every element valid default settings", () => {
    for (const def of ELEMENTS) {
      if (def.type === "native") continue;
      const n = createNode(def.type);
      expect(validateDocument(doc([n]), []), def.type).toHaveProperty("document");
    }
    for (const make of Object.values(PRESETS)) expect(validateDocument(doc([make()]), [])).toHaveProperty("document");
  });

  it("starts every store page as its built-in parts, valid for that page only", () => {
    for (const p of SYSTEM_PAGES) {
      const d = defaultDocument(p.key);
      expect(d.nodes.map((n) => n.props.key)).toEqual(p.natives);
      expect(validateDocument(d, p.natives)).toHaveProperty("document");
      expect(validateDocument(d, [])).toMatchObject({ error: { problem: "native" } });
    }
  });
});

describe("document validation", () => {
  const heading = node("abc123", "heading", { text: { fa: "سلام" }, tag: "h2" });
  it("accepts a valid tree and refuses broken ones", () => {
    expect(validateDocument(doc([node("box001", "container", { tag: "div" }, { children: [heading] })]), [])).toHaveProperty("document");
    expect(validateDocument(doc([heading, { ...heading }]), [])).toMatchObject({ error: { problem: "duplicate_id" } });
    expect(validateDocument(doc([node("abc124", "nope", {})]), [])).toMatchObject({ error: { problem: "unknown_type" } });
    expect(validateDocument(doc([{ ...heading, children: [] }]), [])).toMatchObject({ error: { problem: "not_container" } });
    expect(validateDocument(doc([node("abc125", "heading", { text: {}, tag: "script" })]), [])).toMatchObject({ error: { problem: "invalid_props" } });
    expect(validateDocument(doc([node("abc126", "button", { text: {}, iconPosition: "start", variant: "primary", size: "md", link: { href: "javascript:alert(1)" } })]), [])).toMatchObject({ error: { problem: "invalid_props" } });
    expect(validateDocument({ v: 1, nodes: [], settings: {}, extra: 1 }, [])).toMatchObject({ error: { problem: "invalid" } });
  });

  it("refuses unsafe style values and CSS", () => {
    const bad = (style: unknown) => validateDocument(doc([{ ...heading, style: { desktop: style } as Node["style"] }]), []);
    expect(bad({ color: "red;}body{display:none" })).toHaveProperty("error");
    expect(bad({ width: "10px;x:y" })).toHaveProperty("error");
    expect(bad({ backgroundImage: "//evil.test/x.png" })).toHaveProperty("error");
    expect(bad({ backgroundImage: "/media/../x" })).toHaveProperty("error");
    expect(bad({ color: "var(--primary)", width: "50%" })).toHaveProperty("document");
    expect(validateDocument(doc([{ ...heading, css: "background:url(https://evil.test)" }]), [])).toMatchObject({ error: { problem: "css" } });
    expect(validateDocument(doc([], { css: "</style><script>" }), [])).toMatchObject({ error: { path: "settings.css" } });
  });

  it("sanitizes custom HTML blocks on save", () => {
    const r = validateDocument(doc([node("html01", "customHtml", { html: '<p onclick="x()">hi<script>alert(1)</script></p>' })]), []);
    expect("document" in r && r.document.nodes[0]!.props.html).toBe("<p>hi</p>");
  });

  it("lists code so code changes can be told apart", () => {
    const a = doc([heading]);
    const b = doc([{ ...heading, css: "color:#fff" }]);
    expect(codeOf(a)).not.toBe(codeOf(b));
    expect(codeOf(a)).toBe(codeOf(doc([{ ...heading, props: { ...heading.props, text: { fa: "دیگر" } } }])));
    // Code split across elements can't look like the same code.
    const one = doc([node("html01", "html", { code: 'a\nhtml02:html:b', height: 0, title: {} })]);
    const two = doc([node("html01", "html", { code: "a", height: 0, title: {} }), node("html02", "html", { code: "b", height: 0, title: {} })]);
    expect(codeOf(one)).not.toBe(codeOf(two));
  });
});

describe("CSS output", () => {
  it("writes desktop values first and smaller screens in media queries, with hover and visibility", () => {
    const n = node("abc123", "heading", { text: {}, tag: "h2" }, { style: { desktop: { fontSize: "32px", padding: ["1px", "2px", "3px", "4px"] }, mobile: { fontSize: "20px" } }, hover: { color: "#ff0000" }, hide: { tablet: true } });
    const css = documentCss(doc([n]));
    expect(css).toContain(".pb-abc123{font-size:32px;padding-block:1px 3px;padding-inline:4px 2px}");
    expect(css).toMatch(/@media \(max-width: 639\.98px\)\{\n\.pb-abc123\{font-size:20px\}/);
    expect(css).toContain(".pb-abc123:hover{color:#ff0000}");
    expect(css).toContain("@media (min-width: 640px) and (max-width: 1023.98px){.pb-abc123{display:none!important}}");
    expect(documentCss(doc([n]), "editor")).not.toContain("display:none");
  });

  it("puts a button's box styles on the button itself and scopes element CSS", () => {
    const b = node("btn001", "button", { text: {}, iconPosition: "start", variant: "primary", size: "md" }, { style: { desktop: { background: "#000000", margin: ["0", "0", "8px", "0"] } }, css: "selector:hover{opacity:.5}" });
    const css = documentCss(doc([b]));
    expect(css).toContain(".pb-btn001>.pb-in,.pb-btn001>a>.pb-in{background-color:#000000}");
    expect(css).toContain(".pb-btn001{margin-block:0 8px;margin-inline:0 0}");
    expect(css).toContain(".pb-btn001:hover{opacity:.5}");
    expect(scopedCss("color:red", ".pb-x")).toBe(".pb-x{color:red}");
    expect(scopedCss("@import url(x)", ".pb-x")).toBeNull();
  });

  it("lets smaller screens inherit larger ones", () => {
    const r = { desktop: { fontSize: "30px", color: "#000000" }, tablet: { fontSize: "24px" }, mobile: { color: "#ffffff" } };
    expect(effectiveStyle(r, "mobile")).toEqual({ fontSize: "24px", color: "#ffffff" });
    expect(declarations({ gridColumns: 3 })).toEqual(["grid-template-columns:repeat(3,minmax(0,1fr))"]);
  });
});

describe("custom HTML", () => {
  it("keeps allowed markup and drops scripts, handlers and unsafe addresses", () => {
    expect(sanitizeHtml('<b>x</b><img src=x onerror="alert(1)">')).toBe("<b>x</b>");
    expect(sanitizeHtml('<a href="javascript:alert(1)">a</a>')).toBe("<a>a</a>");
    expect(sanitizeHtml('<a href="jav&#x61;script:alert(1)">a</a>')).toBe("<a>a</a>");
    expect(sanitizeHtml('<a href="https://x.test" target="_blank">a</a>')).toBe('<a href="https://x.test" target="_blank" rel="noopener noreferrer">a</a>');
    expect(sanitizeHtml("<style>body{}</style><iframe src=//x></iframe>t")).toBe("t");
    expect(sanitizeHtml('<div style="color:red">a</div><div style="background:url(x)">b</div>')).toBe('<div style="color:red">a</div><div>b</div>');
    expect(sanitizeHtml("<p>a<!-- c --><svg><script>1</script></svg>b")).toBe("<p>ab</p>");
    expect(sanitizeHtml('<img src="/media/a.webp" alt="x">')).toBe('<img src="/media/a.webp" alt="x">');
    expect(sanitizeHtml("a < b & c")).toBe("a &lt; b &amp; c");
    expect(sanitizeHtml('<div data-x="1" data-pb-action="{}">a</div>')).toBe('<div data-x="1">a</div>');
    // A broken tag is shown as text, never as markup.
    expect(sanitizeHtml('<p title="a"b">x')).not.toContain("<");
  });

  it("accepts only safe link addresses", () => {
    expect(safeHref("/shop")).toBe("/shop");
    expect(safeHref("#top")).toBe("#top");
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("tel:+989121234567")).toBe("tel:+989121234567");
    for (const bad of ["javascript:x", "//evil.test", "data:text/html,x", "/a b", "vbscript:x"]) expect(safeHref(bad)).toBeNull();
  });
});

describe("tree changes", () => {
  it("inserts, moves, duplicates and removes elements", () => {
    const box = createNode("container");
    const h = createNode("heading");
    let d = insertNode(emptyDocument(), null, 0, box);
    d = insertNode(d, null, 1, h);
    d = moveNode(d, h.id, box.id, 0);
    expect(findNode(d.nodes, box.id)?.children?.[0]?.id).toBe(h.id);
    // An element can't go inside itself, and only containers hold children.
    expect(moveNode(d, box.id, h.id, 0)).toBe(d);
    expect(insertNode(d, h.id, 0, createNode("text"))).toBe(d);
    const dup = duplicateNode(d, box.id);
    expect(dup.doc.nodes).toHaveLength(2);
    expect(dup.id).not.toBe(box.id);
    expect(dup.doc.nodes[1]!.children?.[0]?.id).not.toBe(h.id);
    expect(validateDocument(dup.doc, [])).toHaveProperty("document");
    expect(removeNode(dup.doc, box.id).nodes).toHaveLength(1);
    // Built-in parts can't be copied (each shows once).
    expect(duplicateNode(defaultDocument("cart"), defaultDocument("cart").nodes[0]!.id).id).toBeNull();
  });
});

describe("page addresses", () => {
  it("checks new page addresses", () => {
    expect(checkSlug("spring-sale")).toBeNull();
    expect(checkSlug("Spring")).toBe("slug_format");
    expect(checkSlug("a--b")).toBe("slug_format");
    expect(checkSlug("shop")).toBe("slug_reserved");
    expect(checkSlug("admin")).toBe("slug_reserved");
  });
});
