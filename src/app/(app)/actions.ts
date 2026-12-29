"use server";

import type { KeyKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/form";
import { changePassword, handleField, passwordField } from "@/lib/access";
import { runAudit } from "@/lib/audit/run";
import { eraseAll } from "@/lib/data-control";
import { db } from "@/lib/db";
import { renderEmail, unknownVariables, VARIABLES } from "@/lib/email-text";
import { emailKeyOf, EMAILS, queueRunningTrials } from "@/lib/emails";
import { fieldErrors, sampleValues } from "@/lib/forms";
import { createKey } from "@/lib/keys";
import { recordPayout } from "@/lib/ledger";
import { missingMailSettings, readMailError, sendMail } from "@/lib/mailer";
import { addPartner, codeField, decideReferral, editPartner, LIMIT_MESSAGE, partnerSchema, setArchived } from "@/lib/partners";
import { hit } from "@/lib/rate-limit";
import { closeSession, requireApp, requireOwner, sessionToken } from "@/lib/session";
import { addEvent } from "@/lib/timeline";
import { deleteStore } from "@/lib/tracking";
import { env } from "@/lib/env";

/* Everything the owner can change. A server action can be called by anyone who knows its address, so each one checks the session itself. */

const refresh = () => revalidatePath("/", "layout");
const textOf = (data: FormData, name: string) => String(data.get(name) ?? "");

export async function signOut() {
  await closeSession();
  redirect("/sign-in");
}

// Stores

export async function addNote(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const text = textOf(data, "text").trim();
  if (!text) return { fields: { text: "Write something first." } };
  if (text.length > 5000) return { fields: { text: "Keep a note under 5,000 characters." } };
  const store = await db.store.findUnique({ where: { id: Number(data.get("storeId")) }, select: { id: true } });
  if (!store) return { error: "This store was deleted." };
  await addEvent(db, store.id, "note", { text });
  refresh();
  return { done: "Note added." };
}

export async function removeStore(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  await deleteStore(textOf(data, "shop"));
  refresh();
  redirect("/stores");
}

// Partners

const PROBLEMS = {
  limit: { error: LIMIT_MESSAGE },
  email: { fields: { email: "Another partner has this email address." } },
  code: { fields: { code: "Another partner has this code." } },
  gone: { error: "This partner does not exist any more." },
} satisfies Record<string, FormState>;

export async function createPartner(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const input = partnerSchema.extend({ code: codeField }).safeParse(Object.fromEntries(data));
  if (!input.success) return { fields: fieldErrors(input.error) };
  const saved = await addPartner(input.data);
  if ("problem" in saved) return PROBLEMS[saved.problem];
  refresh();
  redirect(`/partners/${saved.id}`);
}

export async function savePartner(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const input = partnerSchema.safeParse(Object.fromEntries(data));
  if (!input.success) return { fields: fieldErrors(input.error) };
  const saved = await editPartner(textOf(data, "id"), input.data);
  if ("problem" in saved) return PROBLEMS[saved.problem];
  refresh();
  return { done: "Saved. New terms count for stores that arrive from now on." };
}

export async function archivePartner(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const saved = await setArchived(textOf(data, "id"), data.get("archived") === "true");
  if ("problem" in saved) return PROBLEMS[saved.problem];
  refresh();
  return null;
}

export async function decide(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const decided = await decideReferral(textOf(data, "id"), data.get("decision") === "approve");
  refresh();
  return decided ? null : { error: "This one was decided already." };
}

export async function payPartner(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const payout = await recordPayout({ partnerId: textOf(data, "id"), currency: textOf(data, "currency"), reference: textOf(data, "reference").trim().slice(0, 200) || null });
  refresh();
  return payout ? { done: "Recorded as paid." } : { error: "Nothing is payable any more. It may have been recorded already." };
}

// Emails

const templateSchema = z.object({
  subject: z.string().trim().min(1, "Enter a subject.").max(200, "Keep the subject under 200 characters."),
  body: z.string().trim().min(1, "Write the email first.").max(10_000, "Keep the text under 10,000 characters."),
  offsetHours: z.coerce.number({ error: "Enter a number of hours." }).int("Enter whole hours.").min(0, "Enter 0 or more.").max(24 * 60, "Enter 1440 or less."),
});

export async function saveEmail(_: FormState, data: FormData): Promise<FormState> {
  const { owner, app } = await requireApp();
  const key = emailKeyOf(textOf(data, "email"));
  if (!key) return { error: "This email does not exist." };
  const input = templateSchema.safeParse(Object.fromEntries(data));
  if (!input.success) return { fields: fieldErrors(input.error) };
  for (const name of ["subject", "body"] as const) {
    const [unknown] = unknownVariables(input.data[name]);
    if (unknown !== undefined) return { fields: { [name]: `{{${unknown}}} is not a placeholder. Use one of: ${Object.keys(VARIABLES).map((variable) => `{{${variable}}}`).join(", ")}.` } };
  }

  if (data.get("intent") === "test") {
    if (missingMailSettings().length) return { error: "No mail server is set up, so a test cannot be sent." };
    if (!hit("test-email", 10, 600).allowed) return { error: "Ten tests went out in the last ten minutes. Wait a little." };
    const mail = renderEmail({ ...input.data, values: sampleValues(app.name), postalAddress: app.postalAddress, unsubscribeUrl: `${env().APP_URL}/u/example` });
    try {
      await sendMail({ to: owner.email, ...mail, subject: `[Test] ${mail.subject}` });
    } catch (error) {
      return { error: `The mail server refused it: ${readMailError(error).message}` };
    }
    return { done: `Test sent to ${owner.email}. Your changes are not saved yet.` };
  }

  const enabled = data.get("enabled") === "on";
  if (enabled && missingMailSettings().length) return { error: "Set up a mail server before you turn this on." };
  await db.$transaction(async (tx) => {
    const before = await tx.emailTemplate.findUnique({ where: { key } });
    await tx.emailTemplate.upsert({ where: { key }, create: { key, enabled, ...input.data }, update: { enabled, ...input.data } });
    if (enabled && !before?.enabled && key === "TRIAL_ENDING") await queueRunningTrials(tx);
  });
  refresh();
  return { done: enabled ? `Saved. It goes out ${EMAILS[key].when}.` : "Saved. It is off, so nothing goes out." };
}

// Listing

export async function audit(): Promise<FormState> {
  const { app } = await requireApp();
  if (!hit("audit", 6, 600).allowed) return { error: "Six audits in ten minutes are enough. The App Store shows changes after a while anyway." };
  const outcome = await runAudit(app.listingHandle);
  if (!outcome.ok) return { error: outcome.problem };
  refresh();
  return { done: "Audit saved." };
}

// Settings

const appSchema = z.object({
  name: z.string().trim().min(1, "Enter your app's name.").max(100),
  listing: handleField,
  slug: z.string().trim().toLowerCase().min(1, "Enter the slug your app sends.").max(100),
  shopifyAppId: z.string().trim().regex(/^\d*$/, "The ID has digits only.").transform((value) => value || null),
  postalAddress: z.string().trim().max(500, "Keep it under 500 characters."),
});

export async function saveApp(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const input = appSchema.safeParse(Object.fromEntries(data));
  if (!input.success) return { fields: fieldErrors(input.error) };
  const { listing, ...app } = input.data;
  await db.app.update({ where: { id: 1 }, data: { ...app, listingHandle: listing } });
  refresh();
  return { done: "Saved." };
}

export async function addKey(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  const kind = textOf(data, "kind");
  if (kind !== "TRACKING" && kind !== "READ") return { error: "Choose what the key is for." };
  const label = textOf(data, "label").trim().slice(0, 60);
  if (!label) return { fields: { label: "Name it after the place that will use it." } };
  const { secret } = await createKey(kind satisfies KeyKind, label);
  refresh();
  return { done: "This is the only time the key is shown. Copy it now.", secret };
}

export async function revokeKey(_: FormState, data: FormData): Promise<FormState> {
  await requireOwner();
  await db.apiKey.updateMany({ where: { id: textOf(data, "id"), revokedAt: null }, data: { revokedAt: new Date() } });
  refresh();
  return null;
}

export async function savePassword(_: FormState, data: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const next = passwordField.safeParse(data.get("next"));
  if (!next.success) return { fields: { next: next.error.issues[0].message } };
  const result = await changePassword(owner.id, textOf(data, "current"), next.data, await sessionToken());
  if (result === "limit") return { error: "Too many attempts. Try again in 15 minutes." };
  if (result === "wrong") return { fields: { current: "This is not your current password." } };
  return { done: "Password changed. Other devices are signed out." };
}

export async function eraseEverything(_: FormState, data: FormData): Promise<FormState> {
  const { app } = await requireApp();
  if (textOf(data, "name").trim() !== app.name) return { fields: { name: `Type ${app.name} exactly as it is written here. Nothing was deleted.` } };
  await eraseAll();
  await closeSession();
  redirect("/setup");
}
