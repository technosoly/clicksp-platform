import "server-only";
import { cache } from "react";
import en from "../../../../messages/en.json";
import fa from "../../../../messages/fa.json";
import { db, transaction } from "@/lib/db";
import { logger } from "@/lib/logger";
import { recordAudit } from "@/modules/audit/service/audit";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { cleanDocument, dropRetired, EMPTY_DOCUMENT, LookDocument, readDocument, validateDocument, type DocumentProblem } from "../domain/document";
import { editableTexts, messageAt, type Messages } from "../domain/messages";
import { PAGE_KEYS, type PageKey } from "../domain/registry";
import { insertRevision, latestRevision, listRevisions, lockDraft, readDraft, revisionByNo, writeDraft } from "../repo/appearance-repo";

/**
 * The page appearance editor (Super Admin only):
 * - appearance.edit     open the editor and save the working draft;
 * - appearance.code     change a page's custom CSS (fresh two-factor check);
 * - appearance.publish  publish the draft or take back an older version (fresh two-factor check).
 * All three can only be held at level 1 (permission catalogue + database guard).
 * Visitors see the newest published revision; the draft never reaches them.
 */

const MESSAGES = { fa: fa as Messages, en: en as Messages };
const builtIn = (key: string, locale: "fa" | "en") => messageAt(MESSAGES[locale], key);

async function allow(actor: Actor, permission: "appearance.edit" | "appearance.code" | "appearance.publish"): Promise<string> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError(permission, "not_admin");
  await authorize(actor, permission);
  return actor.userId;
}

/** Pages whose custom CSS differs between two documents ("global" when the site-wide custom code does). */
function codeChanges(before: LookDocument, after: LookDocument): (PageKey | "global")[] {
  const pages: (PageKey | "global")[] = PAGE_KEYS.filter((p) => (before.pages[p]?.css ?? "") !== (after.pages[p]?.css ?? ""));
  if ((before.global?.code ?? "") !== (after.global?.code ?? "")) pages.push("global");
  return pages;
}
const codeOf = (doc: LookDocument, p: PageKey | "global") => (p === "global" ? (doc.global?.code ?? "") : (doc.pages[p]?.css ?? ""));

// Editor ----------------------------------------------------------------------------------------

export type EditorData = {
  draft: LookDocument;
  version: number;
  published: LookDocument;
  publishedNo: number | null;
  publishedAt: Date | null;
  history: { revisionNo: number; restoredFrom: number | null; publishedAt: Date; by: string }[];
  texts: Record<PageKey, { key: string; fa: string; en: string }[]>;
};

export async function appearanceEditor(actor: Actor): Promise<EditorData> {
  await allow(actor, "appearance.edit");
  const [draft, latest, history] = await Promise.all([readDraft(db()), latestRevision(db()), listRevisions(db(), 30)]);
  const published = latest ? readDocument(latest.document) : EMPTY_DOCUMENT;
  return {
    draft: draft ? readDocument(draft.document) : published,
    version: draft?.version ?? 0,
    published,
    publishedNo: latest?.revisionNo ?? null,
    publishedAt: latest?.publishedAt ?? null,
    history: history.map((h) => ({ revisionNo: h.revisionNo, restoredFrom: h.restoredFrom, publishedAt: h.publishedAt, by: h.publishedBy.name || h.publishedBy.username || "" })),
    texts: Object.fromEntries(PAGE_KEYS.map((p) => [p, editableTexts(p, MESSAGES.fa, MESSAGES.en)])) as EditorData["texts"],
  };
}

export type SaveResult = { status: "ok"; version: number } | { status: "conflict" } | { status: "invalid"; error: DocumentProblem };

/** Saves the working draft. Changing any page's custom CSS also needs appearance.code (fresh two-factor check). */
export async function saveAppearanceDraft(actor: Actor, input: unknown, version: number): Promise<SaveResult> {
  const userId = await allow(actor, "appearance.edit");
  const parsed = LookDocument.safeParse(input);
  const checked = validateDocument(parsed.success ? dropRetired(parsed.data as LookDocument) : input, builtIn);
  if ("error" in checked) return { status: "invalid", error: checked.error };
  const current = await readDraft(db());
  const before = current ? readDocument(current.document) : readDocument((await latestRevision(db()))?.document);
  const code = codeChanges(before, checked.document);
  if (code.length > 0) await allow(actor, "appearance.code");
  return transaction(async (tx) => {
    const saved = await writeDraft(tx, { document: checked.document, version, userId });
    if (saved === null) return { status: "conflict" } as const;
    if (code.length > 0) {
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "appearance.code_changed",
        entityType: "appearance",
        entityId: null,
        before: { pages: Object.fromEntries(code.map((p) => [p, codeOf(before, p)])) },
        after: { pages: Object.fromEntries(code.map((p) => [p, codeOf(checked.document, p)])) },
      });
    }
    return { status: "ok", version: saved } as const;
  });
}

export type PublishResult = { status: "ok"; revisionNo: number } | { status: "conflict" } | { status: "nothing" };

/** Publishes the draft as a new revision (appearance.publish, fresh two-factor check). */
export async function publishAppearance(actor: Actor, version: number): Promise<PublishResult> {
  const userId = await allow(actor, "appearance.publish");
  const result = await transaction(async (tx) => {
    const draft = await lockDraft(tx);
    if (!draft) return { status: "nothing" } as const;
    if (draft.version !== version) return { status: "conflict" } as const;
    const document = cleanDocument(readDocument(draft.document));
    const before = await latestRevision(tx);
    const revisionNo = await insertRevision(tx, { document, userId, restoredFrom: null });
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "appearance.published",
      entityType: "appearance",
      entityId: null,
      before: before ? { revisionNo: before.revisionNo } : undefined,
      after: { revisionNo, document },
    });
    return { status: "ok", revisionNo } as const;
  });
  if (result.status === "ok") forgetPublished();
  return result;
}

/** Puts an older published version back in the draft (appearance.publish); publishing it is a separate step. */
export async function restoreAppearanceRevision(actor: Actor, revisionNo: number, version: number): Promise<SaveResult | { status: "not_found" }> {
  const userId = await allow(actor, "appearance.publish");
  const revision = Number.isInteger(revisionNo) && revisionNo > 0 ? await revisionByNo(db(), revisionNo) : null;
  if (!revision) return { status: "not_found" };
  const document = readDocument(revision.document);
  return transaction(async (tx) => {
    const saved = await writeDraft(tx, { document, version, userId });
    if (saved === null) return { status: "conflict" } as const;
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "appearance.restored_to_draft", entityType: "appearance", entityId: null, after: { revisionNo } });
    return { status: "ok", version: saved } as const;
  });
}

// Visitors --------------------------------------------------------------------------------------

const TTL_MS = 30_000;
let memo: { at: number; doc: LookDocument } | null = null;

function forgetPublished() {
  memo = null;
}

/**
 * The published look for every visitor (no actor: public), read at most
 * every 30 seconds per server process and at once after a publish here.
 * Any failure (no database during a build, for example) means "no custom
 * look", never a broken page.
 */
export async function publishedLook(now = Date.now()): Promise<LookDocument> {
  if (memo && now - memo.at < TTL_MS) return memo.doc;
  if (process.env.NEXT_PHASE === "phase-production-build") return EMPTY_DOCUMENT;
  try {
    const latest = await latestRevision(db());
    const doc = latest ? readDocument(latest.document) : EMPTY_DOCUMENT;
    memo = { at: now, doc };
    return doc;
  } catch (error) {
    logger.error("appearance: published look unavailable", { error: String(error) });
    return memo?.doc ?? EMPTY_DOCUMENT;
  }
}

/** One read per request. */
export const shopLook = cache(() => publishedLook());

/**
 * The working draft of the look, for the page builder's preview frame only
 * (appearance.edit): it is shown to the Super Admin, never to visitors.
 */
export async function draftLook(actor: Actor): Promise<LookDocument> {
  await allow(actor, "appearance.edit");
  const draft = await readDraft(db());
  if (draft) return readDocument(draft.document);
  return publishedLook();
}

/** The site-wide custom code for its isolated frame: published (public) or the draft (appearance.edit, builder preview). */
export async function globalCode(draftFor: Actor | null): Promise<string> {
  const doc = draftFor ? await draftLook(draftFor) : await publishedLook();
  return doc.global?.code ?? "";
}
