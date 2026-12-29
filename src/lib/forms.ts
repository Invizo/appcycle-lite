import type { z } from "zod";
import type { Values } from "@/lib/email-text";

/** The first problem of each field, for the message below it. */
export function fieldErrors(error: z.ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[String(issue.path[0] ?? "")] ??= issue.message;
  return fields;
}

export const sampleValues = (appName: string): Values => ({
  store_name: "Example Store",
  app_name: appName,
  plan: "Example plan",
  trial_end_date: "24 Mar 2027",
});
