import { trackingRoute } from "@/lib/api";
import { installSchema, recordInstall } from "@/lib/tracking";

export const POST = trackingRoute(installSchema, (app, input) => recordInstall(app, input));
