"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/form";
import { signIn } from "@/lib/access";
import { openSession, requestAddress } from "@/lib/session";

export async function enter(_: FormState, data: FormData): Promise<FormState> {
  const email = String(data.get("email") ?? "").trim().toLowerCase().slice(0, 320);
  const password = String(data.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { error: "Enter your email and password." };
  const result = await signIn(email, password, await requestAddress());
  if ("problem" in result) return { error: result.problem === "limit" ? "Too many attempts. Try again in 15 minutes." : "This email and password do not match." };
  await openSession(result.ownerId);
  redirect("/");
}
