import type { App, Partner, Store } from "@prisma/client";
import { z } from "zod";
import { addEvent } from "@/lib/timeline";
import { ADDRESS_WINDOW_MINUTES, assessReferral, chooseClick } from "@/lib/attribution";
import { keyedHash } from "@/lib/crypto";
import { addMs, MINUTE } from "@/lib/dates";
import { db, isUniqueConflict, lock, type Tx } from "@/lib/db";
import { queueEmail } from "@/lib/emails";
import { bookCommission } from "@/lib/ledger";
import { toCents } from "@/lib/money";
import { firstAddress } from "@/lib/request";

/*
 * The requests an app sends. Paths, field names and answers follow the ingest API of AppCycle's cloud, so an app can
 * switch between the two by changing the address and the key. `trialEndsAt` is an addition; the cloud ignores it.
 */

const text = z.string().trim().min(1).max(500);
const id = z.union([text, z.number()]).transform(String);
const appFields = { appSlug: text.optional(), appId: id.optional(), shopifyAppId: id.optional(), shopifyPartnerAppId: id.optional() };
const addressFields = { XFF: text.optional(), xff: text.optional(), xForwardedFor: text.optional(), x_forwarded_for: text.optional() };

export const installSchema = z.object({
  ...appFields,
  ...addressFields,
  appName: text.optional(),
  shop: text.optional(),
  shopName: text.optional(),
  merchantName: text.optional(),
  email: z.email().max(320).optional(),
  planName: text.optional(),
  plan: text.optional(),
  country: text.optional(),
  timezone: text.optional(),
  status: text.optional(),
  trialEndsAt: z.coerce.date().nullable().optional(),
  affiliateCode: text.optional(),
  affiliate_code: text.optional(),
  ref: text.optional(),
  affiliateClickId: text.optional(),
  invizoClickId: text.optional(),
  clickid: text.optional(),
  clickId: text.optional(),
});
export type InstallInput = z.infer<typeof installSchema>;

export const uninstallSchema = z.object({ ...appFields, ...addressFields, shop: text, reason: text.optional() });

export const deleteSchema = z.object({ ...appFields, shop: text });

export const revenueSchema = z.object({
  ...appFields,
  shop: text,
  eventId: text,
  amount: z.coerce.number().min(-1e7).max(1e7),
  currency: z.string().trim().length(3).toUpperCase().default("USD"),
  revenueType: text.max(80),
  occurredAt: z.coerce.date(),
  refundOfEventId: text.optional(),
});

export type Answer = { status: number; body: Record<string, unknown> };
const refuse = (status: number, error: string): Answer => ({ status, body: { error } });

const cleanShop = (shop: string) => shop.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export const addressHash = (address: string | null) => (address ? keyedHash("click", address) : null);

/** This copy is for one app. Data of a second one would mix up stores and commissions, so it is refused. */
export function otherAppProblem(app: App, input: { appSlug?: string; appId?: string; shopifyAppId?: string; shopifyPartnerAppId?: string }) {
  if (input.appSlug && input.appSlug.toLowerCase() !== app.slug) return `appSlug is "${input.appSlug}", but this copy tracks "${app.slug}" (Settings, App). AppCycle Lite covers one app.`;
  const appId = input.shopifyPartnerAppId ?? input.shopifyAppId ?? input.appId;
  if (appId && app.shopifyAppId && appId !== app.shopifyAppId) return "appId does not match the Shopify app ID in Settings. AppCycle Lite covers one app.";
  return null;
}

async function credit(tx: Tx, input: { store: Store; partner: Partner; clickId: string | null; clickAt: Date | null; source: string; now: Date }) {
  const { store, partner, now } = input;
  const owner = await tx.owner.findFirst({ select: { email: true } });
  const { status, reason } = assessReferral({ partnerEmail: partner.email, storeEmail: store.email, ownerEmail: owner?.email, firstInstalledAt: store.firstInstalledAt, clickAt: input.clickAt });
  if (input.clickAt) await addEvent(tx, store.id, "click", { partner: partner.name }, input.clickAt);
  await addEvent(tx, store.id, "referral", { partner: partner.name, status, reason }, now);
  return tx.referral.create({
    data: {
      partnerId: partner.id,
      storeId: store.id,
      clickId: input.clickId,
      source: input.source,
      status,
      reason,
      rateBps: partner.rateBps,
      holdDays: partner.holdDays,
      commissionMonths: partner.commissionMonths,
      effectiveAt: input.clickAt ?? now,
    },
  });
}

async function attribute(tx: Tx, store: Store, input: InstallInput, now: Date) {
  const clickId = input.affiliateClickId ?? input.invizoClickId ?? input.clickid ?? input.clickId;
  const ipHash = addressHash(firstAddress(input.XFF ?? input.xff ?? input.xForwardedFor ?? input.x_forwarded_for));
  // A click that already brought a store is used up.
  const usable = { referral: null, partner: { archivedAt: null } };
  const [byId, byAddress] = await Promise.all([
    clickId ? tx.click.findFirst({ where: { id: clickId, ...usable } }) : null,
    ipHash ? tx.click.findMany({ where: { ipHash, createdAt: { gte: addMs(now, -ADDRESS_WINDOW_MINUTES * MINUTE) }, ...usable }, orderBy: { createdAt: "desc" }, take: 20 }) : [],
  ]);
  const choice = chooseClick({ now, byId, byAddress });
  if (choice) {
    const partner = await tx.partner.findUniqueOrThrow({ where: { id: choice.click.partnerId } });
    return credit(tx, { store, partner, clickId: choice.click.id, clickAt: choice.click.createdAt, source: choice.source, now });
  }
  const code = input.affiliateCode ?? input.affiliate_code ?? input.ref;
  const partner = code ? await tx.partner.findFirst({ where: { code: code.toLowerCase(), archivedAt: null } }) : null;
  return partner ? credit(tx, { store, partner, clickId: null, clickAt: null, source: "code", now }) : null;
}

/** Works out status and trial end from what the app sent and what is known already. */
export function nextTrial(input: Pick<InstallInput, "status" | "trialEndsAt">, before: Pick<Store, "installed" | "status" | "trialEndsAt"> | null, now: Date) {
  const status = input.status?.toLowerCase();
  if (status && status !== "trial") return { status, trialEndsAt: null };
  const known = before?.installed ? before : null;
  if (input.trialEndsAt === null && !status) return { status: "active", trialEndsAt: null };
  const trialEndsAt = input.trialEndsAt ?? (known?.status === "trial" ? known.trialEndsAt : null);
  if (status === "trial") return { status, trialEndsAt };
  if (trialEndsAt) return trialEndsAt > now ? { status: "trial", trialEndsAt } : { status: "active", trialEndsAt: null };
  return { status: known?.status ?? "active", trialEndsAt: null };
}

/** `welcome: false` is for lists of stores that may have installed long ago. */
export async function recordInstall(app: App, input: InstallInput, now = new Date(), { welcome = true } = {}): Promise<Answer> {
  const problem = otherAppProblem(app, input);
  if (problem) return refuse(400, problem);
  const shop = cleanShop(input.shop ?? input.shopName ?? "");
  if (!shop) return refuse(400, "shop or shopName is required");

  return db.$transaction(async (tx) => {
    await lock(tx, `store:${shop}`);
    const before = await tx.store.findUnique({ where: { shop } });
    const isInstall = !before?.installed;
    const planName = input.planName ?? input.plan;
    const { status, trialEndsAt } = nextTrial(input, before, now);

    // Fields the app left out keep their known value.
    const details = {
      ...(input.merchantName ? { name: input.merchantName } : {}),
      ...(input.email ? { email: input.email.toLowerCase() } : {}),
      ...(planName ? { plan: planName } : {}),
      ...(input.country ? { country: input.country } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
      status,
      trialEndsAt,
      installed: true,
      ...(isInstall ? { installedAt: now, uninstalledAt: null, uninstallReason: null } : {}),
    };
    const store = await tx.store.upsert({
      where: { shop },
      create: { name: shop, firstInstalledAt: now, installedAt: now, ...details, shop },
      update: details,
    });

    if (isInstall) await addEvent(tx, store.id, "install", { plan: store.plan, again: Boolean(before) }, now);
    else if (before.plan !== store.plan) await addEvent(tx, store.id, "plan", { from: before.plan, to: store.plan }, now);
    const trialBefore = before?.installed && before.status === "trial" ? (before.trialEndsAt?.getTime() ?? 0) : null;
    const trialNow = store.status === "trial" ? (store.trialEndsAt?.getTime() ?? 0) : null;
    // Zero stands for a trial without an end date; there is nothing to say about it yet.
    if (trialBefore !== trialNow && trialNow !== 0) {
      await addEvent(tx, store.id, "trial", { endsAt: trialNow === null ? null : (store.trialEndsAt?.toISOString() ?? null) }, now);
    }

    const known = await tx.referral.findUnique({ where: { storeId: store.id } });
    const referral = known ?? (isInstall ? await attribute(tx, store, input, now) : null);

    if (isInstall && welcome) await queueEmail(tx, "WELCOME", store, now);
    await queueEmail(tx, "TRIAL_ENDING", store, now);

    return {
      status: 200,
      body: { ok: true, merchantId: store.id, affiliateReferralId: isInstall && !known ? (referral?.id ?? null) : null, affiliateAttributionSource: isInstall && !known ? (referral?.source ?? null) : null },
    };
  });
}

export async function recordUninstall(app: App, input: z.infer<typeof uninstallSchema>, now = new Date()): Promise<Answer> {
  const problem = otherAppProblem(app, input);
  if (problem) return refuse(400, problem);
  const shop = cleanShop(input.shop);
  return db.$transaction(async (tx) => {
    await lock(tx, `store:${shop}`);
    const before = await tx.store.findUnique({ where: { shop } });
    if (!before) return refuse(404, "Merchant not found");
    // Shopify may deliver the same webhook more than once.
    if (!before.installed) return { status: 200, body: { ok: true, merchantId: before.id, exitQueued: false } };
    const store = await tx.store.update({ where: { shop }, data: { installed: false, uninstalledAt: now, uninstallReason: input.reason ?? null, status: "uninstalled", trialEndsAt: null } });
    await addEvent(tx, store.id, "uninstall", { reason: input.reason ?? null }, now);
    await queueEmail(tx, "WIN_BACK", store, now);
    const queued = await tx.emailJob.count({ where: { key: "WIN_BACK", storeId: store.id, status: "QUEUED" } });
    return { status: 200, body: { ok: true, merchantId: store.id, exitQueued: queued > 0 } };
  });
}

export async function recordRevenue(app: App, input: z.infer<typeof revenueSchema>): Promise<Answer> {
  const problem = otherAppProblem(app, input);
  if (problem) return refuse(400, problem);
  const amountCents = toCents(input.amount);
  if (!amountCents) return refuse(400, "amount must not be zero");
  const answer = (duplicate: boolean, event: { id: string; storeId: number | null }, commissionId: string | null): Answer => ({
    status: 200,
    body: { ok: true, duplicate, revenueEventId: event.id, commissionId, merchantId: event.storeId },
  });
  try {
    return await db.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { shop: cleanShop(input.shop) } });
      const event = await tx.revenueEvent.create({
        data: { externalId: input.eventId, storeId: store?.id, amountCents, currency: input.currency, type: input.revenueType, refundOf: input.refundOfEventId, occurredAt: input.occurredAt },
      });
      if (!store) return answer(false, event, null);
      await addEvent(tx, store.id, "revenue", { amountCents, currency: input.currency, type: input.revenueType }, input.occurredAt);
      await bookCommission(tx, store.id);
      const line = await tx.ledgerLine.findUnique({ where: { revenueEventId: event.id }, select: { id: true } });
      return answer(false, event, line?.id ?? null);
    });
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    const event = await db.revenueEvent.findUniqueOrThrow({ where: { externalId: input.eventId }, include: { ledgerLine: { select: { id: true } } } });
    return answer(true, event, event.ledgerLine?.id ?? null);
  }
}

/** Deletes a store with its timeline and emails. Revenue and commission stay, without saying whose they were. */
export async function deleteStore(shop: string) {
  const { count } = await db.store.deleteMany({ where: { shop: cleanShop(shop) } });
  return count > 0;
}
