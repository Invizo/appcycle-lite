import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { Audit } from "@/lib/audit/rules";
import { db } from "@/lib/db";
import { partnerLink, listPartners } from "@/lib/partners";
import { overview, revenueOf, STORE_VIEWS, storeState, storeWhere } from "@/lib/stores";
import { describeEvent } from "@/lib/timeline";

/* What the read API and the MCP server answer. Both use these functions, so they cannot say different things. */

export const storesQuery = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.enum(STORE_VIEWS).optional(),
  partner: z.string().trim().toLowerCase().max(40).optional(),
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const withPartner = { referral: { include: { partner: { select: { code: true, name: true } } } } } satisfies Prisma.StoreInclude;
type StoreRow = Prisma.StoreGetPayload<{ include: typeof withPartner }>;

const amounts = (totals: { amountCents: number; currency: string }[] = []) => totals.map((total) => ({ amount: total.amountCents / 100, currency: total.currency }));

const storeJson = (store: StoreRow, revenue: { amountCents: number; currency: string }[] | undefined) => ({
  id: store.id,
  shop: store.shop,
  name: store.name,
  email: store.email,
  plan: store.plan,
  status: storeState(store),
  reportedStatus: store.status,
  country: store.country,
  timezone: store.timezone,
  firstInstalledAt: store.firstInstalledAt,
  installedAt: store.installedAt,
  uninstalledAt: store.uninstalledAt,
  uninstallReason: store.uninstallReason,
  trialEndsAt: store.trialEndsAt,
  partner: store.referral && { ...store.referral.partner, referral: store.referral.status.toLowerCase() },
  revenue: amounts(revenue),
});

export async function readOverview() {
  const [app, { trialsEnding, last30Days, ...now }] = await Promise.all([db.app.findUniqueOrThrow({ where: { id: 1 } }), overview()]);
  return {
    app: { name: app.name, slug: app.slug },
    ...now,
    trialsEndingWithin7Days: trialsEnding.map((store) => ({ shop: store.shop, name: store.name, trialEndsAt: store.trialEndsAt })),
    last30Days: { ...last30Days, revenue: amounts(last30Days.revenue), partnerRevenue: amounts(last30Days.partnerRevenue) },
  };
}

export async function readStores(query: z.infer<typeof storesQuery>) {
  const partner = query.partner ? await db.partner.findUnique({ where: { code: query.partner }, select: { id: true } }) : null;
  if (query.partner && !partner) return { data: [], nextCursor: null };
  const rows = await db.store.findMany({
    where: { AND: [storeWhere({ search: query.search, view: query.status, partnerId: partner?.id }), query.cursor ? { id: { gt: query.cursor } } : {}] },
    orderBy: { id: "asc" },
    take: query.limit + 1,
    include: withPartner,
  });
  const page = rows.slice(0, query.limit);
  const revenue = await revenueOf(page.map((store) => store.id));
  return { data: page.map((store) => storeJson(store, revenue.get(store.id))), nextCursor: rows.length > page.length ? String(page.at(-1)!.id) : null };
}

export async function readStore(shop: string) {
  const store = await db.store.findUnique({ where: { shop: shop.toLowerCase() }, include: { ...withPartner, events: { orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 200 } } });
  if (!store) return null;
  const revenue = await revenueOf([store.id]);
  return { ...storeJson(store, revenue.get(store.id)), timeline: store.events.map((event) => ({ at: event.occurredAt, kind: event.kind, ...describeEvent(event.kind, event.data) })) };
}

export async function readPartners() {
  return {
    data: (await listPartners()).map((partner) => ({
      name: partner.name,
      email: partner.email,
      code: partner.code,
      link: partnerLink(partner.code),
      ratePercent: partner.rateBps / 100,
      holdDays: partner.holdDays,
      commissionMonths: partner.commissionMonths,
      archived: Boolean(partner.archivedAt),
      stores: partner.stores,
      waitingForDecision: partner.held,
      balances: partner.balances.map(({ currency, pending, payable, paid }) => ({ currency, pending: pending / 100, payable: payable / 100, paid: paid / 100 })),
    })),
  };
}

export async function readAudit() {
  const run = await db.auditRun.findFirst({ orderBy: { createdAt: "desc" } });
  if (!run) return null;
  const { name, checks, rating, reviews } = run.result as unknown as Audit;
  return { at: run.createdAt, listing: `https://apps.shopify.com/${run.handle}`, name, score: run.score, rating, reviews, checks };
}
