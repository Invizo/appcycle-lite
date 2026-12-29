import { answer, refuseRead } from "@/lib/api";
import { readStore } from "@/lib/read-model";

export async function GET(request: Request, { params }: { params: Promise<{ shop: string }> }) {
  const refused = await refuseRead(request);
  if (refused) return refused;
  const store = await readStore((await params).shop);
  return store ? answer(200, store) : answer(404, { error: "Merchant not found" });
}
