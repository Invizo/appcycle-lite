import { answer, refuseRead } from "@/lib/api";
import { readAudit } from "@/lib/read-model";

export async function GET(request: Request) {
  const refused = await refuseRead(request);
  if (refused) return refused;
  const audit = await readAudit();
  return audit ? answer(200, audit) : answer(404, { error: "No audit has been run yet." });
}
