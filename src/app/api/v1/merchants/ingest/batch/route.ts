import { answer, issuesOf, openTracking, withoutBlanks } from "@/lib/api";
import { installSchema, recordInstall } from "@/lib/tracking";

const MAX_MERCHANTS = 500;
const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  const opened = await openTracking(request, MAX_BYTES);
  if ("refused" in opened) return opened.refused;
  const { merchants } = opened.body;
  if (!Array.isArray(merchants) || !merchants.length) return answer(400, { error: 'Send { "merchants": [ ... ] } with at least one merchant.' });
  if (merchants.length > MAX_MERCHANTS) return answer(413, { error: `Send at most ${MAX_MERCHANTS} merchants per request (got ${merchants.length}). Nothing was stored.` });

  const results: Record<string, unknown>[] = [];
  // One after another, so a store that is listed twice ends up as its last entry.
  for (const [index, merchant] of merchants.entries()) {
    const input = installSchema.safeParse(merchant && typeof merchant === "object" ? withoutBlanks(merchant, ["trialEndsAt"]) : merchant);
    if (!input.success) {
      const [first] = issuesOf(input.error);
      results.push({ index, ok: false, status: 400, error: [first.field, first.message].filter(Boolean).join(": ") });
      continue;
    }
    try {
      const { status, body } = await recordInstall(opened.app, input.data, new Date(), { welcome: false });
      results.push(status === 200 ? { index, ok: true, status, merchantId: body.merchantId } : { index, ok: false, status, error: body.error });
    } catch (error) {
      console.error("A merchant of a batch could not be stored:", error instanceof Error ? error.message : error);
      results.push({ index, ok: false, status: 500, error: "Could not be stored. Send it again." });
    }
  }
  const stored = results.filter((result) => result.ok).length;
  return answer(200, { ok: stored === results.length, stored, failed: results.length - stored, results });
}
