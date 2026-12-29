import type { EmailKey, EmailTemplate, Store } from "@prisma/client";
import { keyedHash, sameText } from "@/lib/crypto";
import { addMs, formatDay, HOUR } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import type { Values } from "@/lib/email-text";

export const EMAILS: Record<EmailKey, { slug: string; name: string; when: string; offsetLabel: string; offsetHours: number; subject: string; body: string }> = {
  WELCOME: {
    slug: "welcome",
    name: "Welcome",
    when: "after a store installs your app",
    offsetLabel: "Hours after the install",
    offsetHours: 1,
    subject: "Getting started with {{app_name}}",
    body: "Hi,\n\nthank you for installing {{app_name}} on {{store_name}}.\n\nIf anything is unclear while you set it up, reply to this email. A person reads it.",
  },
  TRIAL_ENDING: {
    slug: "trial-ending",
    name: "Trial ending",
    when: "before a store's trial ends",
    offsetLabel: "Hours before the trial ends",
    offsetHours: 72,
    subject: "Your {{app_name}} trial ends on {{trial_end_date}}",
    body: "Hi,\n\nthe {{app_name}} trial of {{store_name}} ends on {{trial_end_date}}.\n\nIs something missing before you can decide? Reply and tell us.",
  },
  WIN_BACK: {
    slug: "win-back",
    name: "Win-back",
    when: "after a store uninstalls your app",
    offsetLabel: "Hours after the uninstall",
    offsetHours: 24,
    subject: "What was missing in {{app_name}}?",
    body: "Hi,\n\nyou removed {{app_name}} from {{store_name}}. What did it not do for you?\n\nOne sentence in reply helps us, and if it is something we can fix, we will write back.",
  },
};
export const EMAIL_KEYS = Object.keys(EMAILS) as EmailKey[];

export const emailKeyOf = (slug: string) => EMAIL_KEYS.find((key) => EMAILS[key].slug === slug) ?? null;

/** The three emails as saved, or as they come if the owner has not touched them. */
export async function loadTemplates(tx: Tx = db) {
  const saved = new Map((await tx.emailTemplate.findMany()).map((template) => [template.key, template]));
  return EMAIL_KEYS.map((key) => {
    const { offsetHours, subject, body } = EMAILS[key];
    return saved.get(key) ?? { key, enabled: false, offsetHours, subject, body, updatedAt: null };
  });
}

export const storeValues = (store: Pick<Store, "name" | "plan" | "trialEndsAt">, appName: string): Values => ({
  store_name: store.name,
  app_name: appName,
  plan: store.plan ?? "current plan",
  trial_end_date: store.trialEndsAt ? formatDay(store.trialEndsAt) : "soon",
});

export const emailHash = (email: string) => keyedHash("email", email.trim().toLowerCase());

/** The link carries only the hash and a signature, so it works after the store's data is gone. */
export function unsubscribeToken(email: string) {
  const hash = emailHash(email);
  return `${hash}.${keyedHash("unsubscribe", hash)}`;
}

/** The page a person opens, which asks once more. */
export const unsubscribePage = (token: string) => `${env().APP_URL}/u/${token}`;

/** The address a mail program posts to when its own unsubscribe button is pressed. */
export const unsubscribeOneClick = (token: string) => `${env().APP_URL}/api/unsubscribe/${token}`;

export function readUnsubscribeToken(token: string) {
  const [hash, signature] = token.split(".");
  return hash && signature && /^[0-9a-f]{64}$/.test(hash) && sameText(signature, keyedHash("unsubscribe", hash)) ? hash : null;
}

export async function unsubscribe(hash: string) {
  await db.suppression.upsert({ where: { emailHash: hash }, create: { emailHash: hash }, update: {} });
}

export const isUnsubscribed = async (email: string) => Boolean(await db.suppression.findUnique({ where: { emailHash: emailHash(email) } }));

/** The moment an email is about, or null when the store is not in the state it is meant for. */
export function eventFor(key: EmailKey, store: Pick<Store, "installed" | "installedAt" | "uninstalledAt" | "status" | "trialEndsAt">) {
  if (key === "WELCOME") return store.installed ? store.installedAt : null;
  if (key === "WIN_BACK") return store.installed ? null : store.uninstalledAt;
  return store.installed && store.status === "trial" ? store.trialEndsAt : null;
}

/** Queues an email for a store if that email is on and fits. One event never leads to two. */
export async function queueEmail(tx: Tx, key: EmailKey, store: Store, now = new Date()) {
  const template = await tx.emailTemplate.findUnique({ where: { key } });
  const eventAt = eventFor(key, store);
  if (!template?.enabled || !eventAt || !store.email) return;
  if (key === "TRIAL_ENDING" && eventAt <= now) return;
  const planned = addMs(eventAt, (key === "TRIAL_ENDING" ? -1 : 1) * template.offsetHours * HOUR);
  await tx.emailJob.createMany({ data: { key, storeId: store.id, eventAt, sendAt: planned < now ? now : planned }, skipDuplicates: true });
}

/** Turning on the trial email also covers trials that are running already. The other two only look ahead. */
export async function queueRunningTrials(tx: Tx, now = new Date()) {
  const stores = await tx.store.findMany({ where: { installed: true, status: "trial", trialEndsAt: { gt: now } } });
  for (const store of stores) await queueEmail(tx, "TRIAL_ENDING", store, now);
}

/** Why a due email must not go out, or null when it may. */
export function skipReason(input: { template: Pick<EmailTemplate, "enabled"> | null; key: EmailKey; eventAt: Date; store: Store; unsubscribed: boolean; now: Date }) {
  const { template, key, eventAt, store, unsubscribed, now } = input;
  if (!template?.enabled) return "This email is turned off.";
  if (!store.email) return "The store has no email address.";
  if (unsubscribed) return "The merchant unsubscribed.";
  if (eventFor(key, store)?.getTime() !== eventAt.getTime()) {
    return { WELCOME: "The store uninstalled or installed again before it was due.", WIN_BACK: "The store installed again.", TRIAL_ENDING: "The trial is over or its end date changed." }[key];
  }
  if (key === "TRIAL_ENDING" && eventAt <= now) return "The trial had already ended.";
  return null;
}
