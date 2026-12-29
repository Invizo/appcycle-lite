import { answer, refuseRead } from "@/lib/api";
import { readPartners } from "@/lib/read-model";

export const GET = async (request: Request) => (await refuseRead(request)) ?? answer(200, await readPartners());
