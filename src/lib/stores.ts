import { Prisma } from "@prisma/client";
import { DAY } from "@/lib/dates";
import { db } from "@/lib/db";

export const STORE_VIEWS = ["installed", "trial", "uninstalled"] as const;
export type StoreView = (typeof STORE_VIEWS)[number];

export type StoreFilter = { search?: string; view?: StoreView; partnerId?: string };

export function storeWhere({ search, view, partnerId }: StoreFilter): Prisma.StoreWhereInput {
  const contains = search ? { contains: search, mode: "insensitive" as const } : null;
  return {
    ...(contains ? { OR: [{ name: contains }, { shop: contains }, { email: contains }] } : {}),
    ...(view === "uninstalled" ? { installed: false } : view ? { installed: true } : {}),
    ...(view === "trial" ? { status: "trial" } : {}),
    ...(partnerId ? { referral: { partnerId, status: "CREDITED" } } : {}),
  };
}

export type StoreState = "trial" | "active" | "uninstalled";

export const storeState = (store: { installed: boolean; status: string }): StoreState =>
  !store.installed ? "uninstalled" : store.status === "trial" ? "trial" : "active";

/** Income per store and currency, charges minus refunds. */
export async function revenueOf(storeIds: number[]) {
  const rows = await db.revenueEvent.groupBy({ by: ["storeId", "currency"], where: { storeId: { in: storeIds } }, _sum: { amountCents: true } });
  const result = new Map<number, { amountCents: number; currency: string }[]>();
  for (const row of rows) {
    if (row.storeId === null) continue;
    result.set(row.storeId, [...(result.get(row.storeId) ?? []), { currency: row.currency, amountCents: row._sum.amountCents ?? 0 }]);
  }
  return result;
}

/** What the start page and the overview endpoint show. */
export async function overview(now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY);
  const soon = new Date(now.getTime() + 7 * DAY);
  const [installed, trials, trialsEnding, newInstalls, uninstalls, revenue, partnerRevenue] = await Promise.all([
    db.store.count({ where: { installed: true } }),
    db.store.count({ where: { installed: true, status: "trial" } }),
    db.store.findMany({ where: { installed: true, status: "trial", trialEndsAt: { gte: now, lte: soon } }, orderBy: { trialEndsAt: "asc" }, take: 20 }),
    db.store.count({ where: { firstInstalledAt: { gte: since } } }),
    db.store.count({ where: { installed: false, uninstalledAt: { gte: since } } }),
    db.revenueEvent.groupBy({ by: ["currency"], where: { occurredAt: { gte: since } }, _sum: { amountCents: true } }),
    db.revenueEvent.groupBy({ by: ["currency"], where: { occurredAt: { gte: since }, store: { referral: { status: "CREDITED" } } }, _sum: { amountCents: true } }),
  ]);
  const totals = (rows: typeof revenue) => rows.map((row) => ({ currency: row.currency, amountCents: row._sum.amountCents ?? 0 }));
  return { installed, trials, trialsEnding, last30Days: { newInstalls, uninstalls, revenue: totals(revenue), partnerRevenue: totals(partnerRevenue) } };
}
