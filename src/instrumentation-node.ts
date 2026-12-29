import { env } from "@/lib/env";
import { startBackgroundWork } from "@/lib/sender";

try {
  env();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
startBackgroundWork();
