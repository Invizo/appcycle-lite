import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { REPOSITORY_URL } from "@/lib/limits";
import { readListing, UnreadableListing } from "./listing";
import { auditListing } from "./rules";

const MAX_BYTES = 5_000_000;

export type AuditOutcome = { ok: true; id: string } | { ok: false; problem: string };

/** Reads the one listing this copy is set up for, scores it and keeps the result. */
export async function runAudit(handle: string, fetchPage: typeof fetch = fetch): Promise<AuditOutcome> {
  let html: string;
  try {
    const response = await fetchPage(`https://apps.shopify.com/${encodeURIComponent(handle)}?locale=en`, {
      headers: { "user-agent": `AppCycleLite (+${REPOSITORY_URL})`, accept: "text/html" },
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    if (response.status === 404) return { ok: false, problem: `There is no listing at apps.shopify.com/${handle}. Check the address in Settings.` };
    if (!response.ok) return { ok: false, problem: `The App Store answered with an error (${response.status}). Nothing was saved. Try again in a few minutes.` };
    html = await response.text();
  } catch {
    return { ok: false, problem: "The App Store did not answer. Nothing was saved. Check that this server can reach apps.shopify.com, then try again." };
  }
  try {
    if (html.length > MAX_BYTES) throw new UnreadableListing();
    const audit = auditListing(readListing(html));
    const run = await db.auditRun.create({ data: { handle, score: audit.score, result: audit as unknown as Prisma.InputJsonObject } });
    return { ok: true, id: run.id };
  } catch (error) {
    if (error instanceof UnreadableListing) return { ok: false, problem: "The page looks different from what this version understands, so there is no score. A newer version may read it." };
    throw error;
  }
}
