"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/form";
import { setUp, setupSchema } from "@/lib/access";
import { fieldErrors } from "@/lib/forms";
import { openSession, requestAddress } from "@/lib/session";

export async function claim(_: FormState, data: FormData): Promise<FormState> {
  const input = setupSchema.safeParse(Object.fromEntries(data));
  if (!input.success) return { fields: fieldErrors(input.error) };
  const result = await setUp(input.data, await requestAddress());
  if ("ownerId" in result) {
    await openSession(result.ownerId);
    redirect("/");
  }
  if (result.problem === "code") return { fields: { code: "This code is wrong. It is SETUP_CODE in the .env file or the settings of your server." } };
  if (result.problem === "limit") return { error: "Too many attempts. Try again in 15 minutes." };
  redirect("/sign-in");
}
