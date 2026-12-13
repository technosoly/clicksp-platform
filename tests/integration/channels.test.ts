import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db as prisma } from "@/lib/db";
import { addProductImage } from "@/modules/catalog/service/product-images";
import { createProduct, setProductStatus } from "@/modules/catalog/service/products";
import { sha256Hex } from "@/lib/security/tokens";
import { acceptGitHubCallback, channelsForAdmin, CHANNEL_OUTBOX_HANDLERS, productChannelPosts, resendProduct, setAutopost } from "@/modules/channels/service/autopost";
import { dispatchOutbox } from "@/modules/jobs/service/outbox";
import { AuthzError } from "@/modules/rbac/service/authorize";
import type { Actor } from "@/modules/rbac/domain/actor";
import { actorFor, q } from "./admin-actors";
import { uid } from "./helpers";
import { ok, setup } from "./order-fixtures";

const handlers = new Map<string, (typeof CHANNEL_OUTBOX_HANDLERS)[number][1]>(CHANNEL_OUTBOX_HANDLERS);

interface Sent {
  channel: "telegram" | "bale";
  method: string;
  chatId: string;
  text: string;
  parseMode: string | null;
  photo: File | null;
  messageId: number | null;
  replyTo: number | null;
}
const sent: Sent[] = [];
/** What each messenger answers next: a message id, or an error. */
const replies: { telegram: () => Response; bale: () => Response } = { telegram: () => okReply(), bale: () => okReply() };
let nextId = 100;
const okReply = () => Response.json({ ok: true, result: { message_id: nextId++ } });
const errorReply = (status: number, description: string) => () => Response.json({ ok: false, error_code: status, description }, { status });

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const address = String(url);
    const channel = address.startsWith("https://api.telegram.org/bot") ? "telegram" : address.startsWith("https://tapi.bale.ai/bot") ? "bale" : null;
    if (!channel) throw new Error(`unexpected request to ${address}`);
    const method = address.split("/").pop()!;
    if (init?.body instanceof FormData) {
      const f = init.body;
      const first = f.get("media") ? (JSON.parse(String(f.get("media"))) as { caption?: string; parse_mode?: string }[])[0]! : { caption: f.get("caption") ?? undefined, parse_mode: f.get("parse_mode") ?? undefined };
      sent.push({ channel, method, chatId: String(f.get("chat_id")), text: String(first.caption ?? ""), parseMode: (first.parse_mode as string) ?? null, photo: (f.get("photo") ?? f.get("photo0")) as File, messageId: null, replyTo: null });
    } else {
      const body = JSON.parse(String(init?.body)) as { chat_id: string; text?: string; caption?: string; parse_mode?: string; message_id?: number; reply_parameters?: { message_id: number }; reply_to_message_id?: number };
      sent.push({
        channel,
        method,
        chatId: body.chat_id,
        text: body.text ?? body.caption ?? "",
        parseMode: body.parse_mode ?? null,
        photo: null,
        messageId: body.message_id ?? null,
        replyTo: body.reply_parameters?.message_id ?? body.reply_to_message_id ?? null,
      });
    }
    return replies[channel]();
  });
  // Publish events other suites left behind are not this suite's business.
  await q("UPDATE outbox_events SET status = 'done' WHERE topic LIKE 'channels.%' AND status <> 'done'");
});

afterAll(async () => {
  const ba = await actorFor("business_admin");
  await setAutopost(ba, "telegram", false);
  await setAutopost(ba, "bale", false);
  vi.unstubAllGlobals();
  await prisma().$disconnect();
});

beforeEach(() => {
  sent.length = 0;
  replies.telegram = () => okReply();
  replies.bale = () => okReply();
});

const channelEvents = (productId: string) =>
  q<{ id: string; topic: string; status: string; attempts: number; available_at: Date; payload: unknown }>("SELECT id, topic, status, attempts, available_at, payload FROM outbox_events WHERE topic LIKE 'channels.%' AND aggregate_id = $1 ORDER BY seq", [productId]);
/** Makes the product's waiting channel events due now (they wait a minute after publishing). */
const due = (productId: string) => q("UPDATE outbox_events SET available_at = now() - interval '1 second' WHERE topic LIKE 'channels.%' AND aggregate_id = $1 AND status = 'pending'", [productId]);
const posts = (productId: string) =>
  q<{ channel: string; status: string; chat_id: string; message_id: string | null; text_message_id: string | null; event_id: string; last_error: string | null }>(
    "SELECT channel, status, chat_id, message_id::text, text_message_id::text, event_id, last_error FROM channel_posts WHERE product_id = $1 ORDER BY channel",
    [productId],
  );

async function draft(ba: Actor, options: { photo?: boolean; short?: string } = {}) {
  const { categoryId } = await setup();
  const title = `TEST لنت ترمز ${uid()}`;
  const created = ok(
    await createProduct(ba, { faTitle: title, faSlug: "", faShort: options.short ?? "لنت اصلی با دوام بالا", enTitle: "", enSlug: "", enShort: "", primaryCategoryId: categoryId, categoryIds: [], warrantyMonths: "", sku: `CH-${uid()}`, price: "120000", compareAtPrice: "150000" }),
  );
  if (options.photo) {
    const bytes = new Uint8Array(await sharp({ create: { width: 900, height: 600, channels: 3, background: "#e85d1a" } }).png().toBuffer());
    ok(await addProductImage(ba, created.id, { name: "p.png", bytes }, { fa: "", en: "" }));
  }
  return { id: created.id, title };
}

async function published(ba: Actor, options: { photo?: boolean; short?: string } = {}) {
  const product = await draft(ba, options);
  ok(await setProductStatus(ba, product.id, "active"));
  return product;
}

describe("posting published products to the store's channels", () => {
  it("publishing writes one channel event, held back a minute", async () => {
    const ba = await actorFor("business_admin");
    const before = Date.now();
    const product = await published(ba);
    const events = await channelEvents(product.id);
    expect(events.map((e) => e.topic)).toEqual(["channels.product_published"]);
    expect(events[0]!.available_at.getTime()).toBeGreaterThanOrEqual(before + 59_000);
    // Not due yet: nothing is posted.
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);
  });

  it("with auto-posting off, a publish is not posted (and not later when it is switched on)", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", false));
    ok(await setAutopost(ba, "bale", false));
    const product = await published(ba);
    await due(product.id);
    expect((await dispatchOutbox(handlers)).done).toBeGreaterThanOrEqual(1);
    expect(sent).toEqual([]);
    expect(await posts(product.id)).toEqual([]);
    ok(await setAutopost(ba, "telegram", true));
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);
  });

  it("posts once to each channel with the photos, title, code, price and link; a repeat or publishing again does not post twice", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", true));
    ok(await setAutopost(ba, "bale", true));
    const product = await published(ba, { photo: true });
    await due(product.id);
    await dispatchOutbox(handlers);

    // Telegram: the photo with the caption. Bale (no caption edits): the photo, then the text as a reply.
    expect(sent.map((s) => [s.channel, s.method, s.chatId, s.parseMode])).toEqual([
      ["telegram", "sendPhoto", "@clicksp_test", "HTML"],
      ["bale", "sendPhoto", "@clicksp_bale_test", null],
      ["bale", "sendMessage", "@clicksp_bale_test", null],
    ]);
    for (const s of sent.filter((x) => x.photo)) {
      expect(s.photo!.type).toBe("image/jpeg");
      expect((await sharp(Buffer.from(await s.photo!.arrayBuffer())).metadata()).format).toBe("jpeg");
    }
    expect(sent[1]!.text).toBe("");
    expect(sent[2]!.replyTo).not.toBeNull();
    for (const s of [sent[0]!, sent[2]!]) {
      expect(s.text).toContain(product.title);
      expect(s.text).toContain("کد کالا:");
      expect(s.text).toContain("لنت اصلی با دوام بالا");
      expect(s.text).toContain("۱۲۰٬۰۰۰ تومان");
      expect(s.text).toContain("۱۵۰٬۰۰۰ تومان");
      expect(s.text).toContain("http://localhost:3000/fa/p/");
    }
    const rows = await posts(product.id);
    expect(rows.map((r) => [r.channel, r.status, r.last_error])).toEqual([
      ["bale", "sent", null],
      ["telegram", "sent", null],
    ]);
    const [event] = await channelEvents(product.id);
    expect(event!.status).toBe("done");

    // The same event delivered again (a runner that died after posting).
    sent.length = 0;
    await q("UPDATE outbox_events SET status = 'pending', available_at = now() - interval '1 second' WHERE id = $1", [event!.id]);
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);

    // Unpublished and published again: a new event, but no new post (and no edit: the text is the same).
    ok(await setProductStatus(ba, product.id, "draft"));
    ok(await setProductStatus(ba, product.id, "active"));
    expect((await channelEvents(product.id)).filter((e) => e.topic === "channels.product_published")).toHaveLength(2);
    await due(product.id);
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);
    expect((await posts(product.id)).map((r) => r.message_id)).toEqual(rows.map((r) => r.message_id));
  });

  it("a change of the description or a price edits the posts; an unchanged product is not edited", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", true));
    ok(await setAutopost(ba, "bale", true));
    const product = await published(ba, { photo: true });
    await due(product.id);
    await dispatchOutbox(handlers);
    const [bale, telegram] = await posts(product.id);
    sent.length = 0;

    await q("UPDATE product_translations SET short_description = 'توضیحات تازه برای این لنت' WHERE product_id = $1 AND locale = 'fa'", [product.id]);
    await q("UPDATE product_variants SET price = 1350000 WHERE product_id = $1", [product.id]);
    const changed = (await channelEvents(product.id)).filter((e) => e.topic === "channels.product_changed" && e.status === "pending");
    expect(changed).toHaveLength(1); // two changes, one edit
    await due(product.id);
    await dispatchOutbox(handlers);
    expect(sent.map((s) => [s.channel, s.method, String(s.messageId)])).toEqual([
      ["bale", "editMessageText", bale!.text_message_id],
      ["telegram", "editMessageCaption", telegram!.message_id],
    ]);
    for (const s of sent) {
      expect(s.text).toContain("توضیحات تازه برای این لنت");
      expect(s.text).toContain("۱۳۵٬۰۰۰ تومان");
    }

    // Saved again without a change: the event comes, but nothing is edited.
    sent.length = 0;
    await q("UPDATE product_variants SET price = 1350000 WHERE product_id = $1", [product.id]);
    await due(product.id);
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);
  });

  it("the GitHub workflow's answer is taken once, only with the run's token, and triggers the edit check", async () => {
    const ba = await actorFor("business_admin");
    const product = await published(ba);
    const token = "run-token-0123456789abcdefghijklmnop";
    await q(
      "INSERT INTO channel_posts (product_id, channel, status, chat_id, event_id, sent_at, content_hash, callback_token_hash, awaiting_since) VALUES ($1, 'telegram', 'relayed', 'github', gen_uuid_v7(), now(), $2, $3, now())",
      [product.id, "a".repeat(64), sha256Hex(token)],
    );
    expect(await acceptGitHubCallback({ product_id: product.id, token: "wrong-token-0123456789abcdefghij", ok: true, message_id: 501 })).toBe("unknown");
    expect(await acceptGitHubCallback({ product_id: product.id, token, ok: true, message_id: "abc" })).toBe("invalid");
    expect(await acceptGitHubCallback({ product_id: product.id, token, ok: true, message_id: 501, text_message_id: 502, has_media: true })).toBe("ok");
    expect((await posts(product.id)).map((r) => [r.status, r.message_id, r.text_message_id])).toEqual([["sent", "501", "502"]]);
    expect((await channelEvents(product.id)).filter((e) => e.topic === "channels.product_changed")).toHaveLength(1);
    // The token works once.
    expect(await acceptGitHubCallback({ product_id: product.id, token, ok: true, message_id: 999 })).toBe("unknown");
    expect((await posts(product.id))[0]!.message_id).toBe("501");
    // Its fake message ids must not reach the next tests' messengers.
    await q("UPDATE outbox_events SET status = 'done' WHERE topic LIKE 'channels.%' AND aggregate_id = $1 AND status <> 'done'", [product.id]);
  });

  it("a product unpublished within the minute is not posted", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", true));
    const product = await published(ba);
    ok(await setProductStatus(ba, product.id, "draft"));
    await due(product.id);
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);
    expect(await posts(product.id)).toEqual([]);
  });

  it("a refused post is noted and not retried; a messenger that is down is retried, and only it", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", true));
    ok(await setAutopost(ba, "bale", true));
    replies.telegram = errorReply(502, "Bad Gateway");
    replies.bale = errorReply(403, "Forbidden: bot is not a member of the channel chat");
    const product = await published(ba);
    await due(product.id);
    expect((await dispatchOutbox(handlers)).retried).toBe(1);
    expect(sent.map((s) => [s.channel, s.method])).toEqual([
      ["telegram", "sendMessage"],
      ["bale", "sendMessage"],
    ]);
    const failed = await posts(product.id);
    expect(failed.map((r) => [r.channel, r.status])).toEqual([
      ["bale", "failed"],
      ["telegram", "failed"],
    ]);
    expect(failed[0]!.last_error).toBe("403: Forbidden: bot is not a member of the channel chat");
    const [event] = await channelEvents(product.id);
    expect(event).toMatchObject({ status: "pending", attempts: 1 });

    // Telegram answers again; Bale was fixed (bot made admin) in the meantime.
    sent.length = 0;
    replies.telegram = () => okReply();
    replies.bale = () => okReply();
    await due(product.id);
    expect((await dispatchOutbox(handlers)).done).toBe(1);
    expect((await posts(product.id)).map((r) => [r.channel, r.status, r.last_error])).toEqual([
      ["bale", "sent", null],
      ["telegram", "sent", null],
    ]);
  });

  it("send again posts anew to one channel, once, and is audited", async () => {
    const ba = await actorFor("business_admin");
    ok(await setAutopost(ba, "telegram", true));
    ok(await setAutopost(ba, "bale", false));
    const product = await published(ba);
    await due(product.id);
    await dispatchOutbox(handlers);
    const first = (await posts(product.id))[0]!;
    sent.length = 0;

    ok(await resendProduct(ba, product.id, "telegram"));
    const resend = (await channelEvents(product.id)).find((e) => e.topic === "channels.product_resend")!;
    expect(resend.payload).toEqual({ channels: ["telegram"] });
    await dispatchOutbox(handlers);
    expect(sent.map((s) => s.channel)).toEqual(["telegram"]);
    const second = (await posts(product.id))[0]!;
    expect(second.event_id).toBe(resend.id);
    expect(second.message_id).not.toBe(first.message_id);

    // Delivered again: no third post.
    sent.length = 0;
    await q("UPDATE outbox_events SET status = 'pending', available_at = now() - interval '1 second' WHERE id = $1", [resend.id]);
    await dispatchOutbox(handlers);
    expect(sent).toEqual([]);

    // Bale's switch is off, but "Send again" there still posts (the bot is set up).
    ok(await resendProduct(ba, product.id, "bale"));
    await dispatchOutbox(handlers);
    expect(sent.map((s) => s.channel)).toEqual(["bale"]);

    const audit = await q("SELECT 1 FROM audit_logs WHERE action = 'channel_post.resend_requested' AND entity_id = $1", [product.id]);
    expect(audit).toHaveLength(2);

    const view = await productChannelPosts(ba, product.id);
    expect(view!.find((c) => c.channel === "telegram")!.post).toMatchObject({ status: "sent", link: `https://t.me/clicksp_test/${second.message_id}` });
  });

  it("refuses unknown channels and unpublished products", async () => {
    const ba = await actorFor("business_admin");
    const product = await draft(ba);
    expect(await resendProduct(ba, product.id, "telegram")).toEqual({ status: "not_published" });
    expect(await resendProduct(ba, product.id, "whatsapp")).toEqual({ status: "not_found" });
    expect(await setAutopost(ba, "whatsapp", true)).toEqual({ status: "not_found" });
    expect(await channelEvents(product.id)).toEqual([]);
  });

  it("the channels page shows each bot as set up, with its channel and counts", async () => {
    const sa = await actorFor("super_admin");
    const list = await channelsForAdmin(sa);
    expect(list.map((c) => [c.channel, c.configured, c.chatId, c.route])).toEqual([
      ["telegram", true, "@clicksp_test", "direct"],
      ["bale", true, "@clicksp_bale_test", "direct"],
    ]);
    expect(list[0]!.sent).toBeGreaterThan(0);
  });

  it("Store Staff can neither see nor change the channels, nor send a product again", async () => {
    const ba = await actorFor("business_admin");
    const product = await published(ba);
    const { categoryId } = await setup();
    const staff = await actorFor("store_staff", [categoryId]);
    await expect(channelsForAdmin(staff)).rejects.toBeInstanceOf(AuthzError);
    await expect(setAutopost(staff, "telegram", true)).rejects.toBeInstanceOf(AuthzError);
    await expect(resendProduct(staff, product.id, "telegram")).rejects.toBeInstanceOf(AuthzError);
    expect(await productChannelPosts(staff, product.id)).toBeNull();
    expect((await channelEvents(product.id)).map((e) => e.topic)).toEqual(["channels.product_published"]);
  });
});
