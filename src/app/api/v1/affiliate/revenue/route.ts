import { trackingRoute } from "@/lib/api";
import { recordRevenue, revenueSchema } from "@/lib/tracking";

export const POST = trackingRoute(revenueSchema, recordRevenue);
