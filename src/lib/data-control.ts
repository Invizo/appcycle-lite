import { db } from "@/lib/db";
import { storeState } from "@/lib/stores";

/** Everything this copy knows, except password hashes, sessions and keys' hashes. */
export async function exportAll() {
  const [app, owners, stores, partners, clicks, referrals, revenueEvents, ledgerLines, payouts, emailTemplates, suppressions, audits, keys] = await Promise.all([
    db.app.findUnique({ where: { id: 1 } }),
    db.owner.findMany({ select: { email: true, createdAt: true } }),
    db.store.findMany({ orderBy: { id: "asc" }, include: { events: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] }, emails: { orderBy: { createdAt: "asc" } } } }),
    db.partner.findMany({ orderBy: { createdAt: "asc" } }),
    db.click.findMany({ orderBy: { createdAt: "asc" }, omit: { ipHash: true } }),
    db.referral.findMany({ orderBy: { createdAt: "asc" } }),
    db.revenueEvent.findMany({ orderBy: { occurredAt: "asc" } }),
    db.ledgerLine.findMany({ orderBy: { createdAt: "asc" } }),
    db.payout.findMany({ orderBy: { paidAt: "asc" } }),
    db.emailTemplate.findMany(),
    db.suppression.findMany(),
    db.auditRun.findMany({ orderBy: { createdAt: "asc" } }),
    db.apiKey.findMany({ omit: { hash: true } }),
  ]);
  return { format: "appcycle-lite/1", exportedAt: new Date(), app, owners, stores, partners, clicks, referrals, revenueEvents, ledgerLines, payouts, emailTemplates, suppressions, audits, keys };
}

/** A cell that a spreadsheet opens as text, also when a merchant's name starts like a formula. */
export function csvCell(value: string | number | boolean | null | undefined) {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const CSV_COLUMNS = ["name", "email", "shop", "appSlug", "appName", "plan", "status", "country", "timezone", "joinedAt", "revenue", "optedOut"];

/** Stores in the columns that the import of AppCycle's cloud reads. `revenue` holds US dollars only, because the import has no currency. */
export async function exportStoresCsv(isOptedOut: (email: string) => Promise<boolean>) {
  const [app, stores, revenue] = await Promise.all([
    db.app.findUniqueOrThrow({ where: { id: 1 } }),
    db.store.findMany({ orderBy: { id: "asc" } }),
    db.revenueEvent.groupBy({ by: ["storeId"], where: { currency: "USD", storeId: { not: null } }, _sum: { amountCents: true } }),
  ]);
  const paid = new Map(revenue.map((row) => [row.storeId, row._sum.amountCents ?? 0]));
  const lines = [CSV_COLUMNS.join(",")];
  for (const store of stores) {
    const row = [
      store.name, store.email, store.shop, app.slug, app.name, store.plan, storeState(store), store.country, store.timezone,
      store.firstInstalledAt.toISOString(), (paid.get(store.id) ?? 0) / 100, store.email ? await isOptedOut(store.email) : false,
    ];
    lines.push(row.map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** Empties every table, also the owner's account, so the copy starts again at setup. */
export async function eraseAll() {
  await db.$executeRaw`TRUNCATE "App", "Owner", "Session", "ApiKey", "Store", "StoreEvent", "Partner", "Click", "Referral", "RevenueEvent", "LedgerLine", "Payout", "EmailTemplate", "EmailJob", "Suppression", "AuditRun" RESTART IDENTITY`;
}
