import { exportAll } from "@/lib/data-control";
import { requireOwner } from "@/lib/session";

export async function GET() {
  await requireOwner();
  return new Response(JSON.stringify(await exportAll(), null, 2), {
    headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="appcycle-lite.json"', "cache-control": "no-store" },
  });
}
