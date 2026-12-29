"use server";

import type { FormState } from "@/components/form";
import { readUnsubscribeToken, unsubscribe } from "@/lib/emails";

export async function confirmUnsubscribe(_: FormState, data: FormData): Promise<FormState> {
  const hash = readUnsubscribeToken(String(data.get("token") ?? ""));
  if (!hash) return { error: "This link is not valid." };
  await unsubscribe(hash);
  return { done: "You are unsubscribed. No more automatic emails will come to this address." };
}
