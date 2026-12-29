import { trackingRoute } from "@/lib/api";
import { recordUninstall, uninstallSchema } from "@/lib/tracking";

export const POST = trackingRoute(uninstallSchema, (app, input) => recordUninstall(app, input));
