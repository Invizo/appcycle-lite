export async function register() {
  // Next.js also builds this file for its edge runtime, which has no process to stop and no timers.
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node");
}
