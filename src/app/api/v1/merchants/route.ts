import { answer, issuesOf, refuseRead } from "@/lib/api";
import { readStores, storesQuery } from "@/lib/read-model";

export async function GET(request: Request) {
  const refused = await refuseRead(request);
  if (refused) return refused;
  const query = storesQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  return query.success ? answer(200, await readStores(query.data)) : answer(400, { error: "Invalid query", issues: issuesOf(query.error) });
}
