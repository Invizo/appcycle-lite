import { trackingRoute } from "@/lib/api";
import { deleteSchema, deleteStore, otherAppProblem } from "@/lib/tracking";

/** For Shopify's shop/redact webhook. A store that is not here is as deleted as it can be, so that is no error. */
export const POST = trackingRoute(deleteSchema, async (app, input) => {
  const problem = otherAppProblem(app, input);
  if (problem) return { status: 400, body: { error: problem } };
  return { status: 200, body: { ok: true, deleted: await deleteStore(input.shop) } };
});
