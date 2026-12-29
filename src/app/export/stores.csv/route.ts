import { exportStoresCsv } from "@/lib/data-control";
import { isUnsubscribed } from "@/lib/emails";
import { requireOwner } from "@/lib/session";

export async function GET() {
  await requireOwner();
  return new Response(await exportStoresCsv(isUnsubscribed), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="stores.csv"', "cache-control": "no-store" },
  });
}
