import { addMonths, addMs, DAY } from "@/lib/dates";
import { db, lock, type Tx } from "@/lib/db";

const share = (cents: number, rateBps: number) => Math.round((Math.abs(cents) * rateBps) / 10_000);

export type Terms = { rateBps: number; holdDays: number; commissionMonths: number | null; effectiveAt: Date };

/** What a charge earns, or null when it is outside the partner's terms. */
export function chargeLine(charge: { amountCents: number; occurredAt: Date }, terms: Terms) {
  if (charge.amountCents <= 0 || charge.occurredAt < terms.effectiveAt) return null;
  if (terms.commissionMonths !== null && charge.occurredAt >= addMonths(terms.effectiveAt, terms.commissionMonths)) return null;
  const amountCents = share(charge.amountCents, terms.rateBps);
  return amountCents ? { amountCents, payableAt: addMs(charge.occurredAt, terms.holdDays * DAY) } : null;
}

/** What a refund takes back. All refunds of one charge together never take back more than it earned. */
export function refundLine(refundCents: number, original: { amountCents: number; payableAt: Date; takenBackCents: number }, rateBps: number) {
  const left = original.amountCents - original.takenBackCents;
  const amountCents = Math.min(share(refundCents, rateBps), left);
  return amountCents > 0 ? { amountCents: -amountCents, payableAt: original.payableAt } : null;
}

/**
 * Adds the ledger lines a store's revenue still lacks. It can run at any time and as often as wanted: revenue that has
 * a line is skipped, and a refund that arrived before its charge gets its line once the charge is there.
 */
export async function bookCommission(tx: Tx, storeId: number) {
  await lock(tx, `ledger:${storeId}`);
  const referral = await tx.referral.findUnique({ where: { storeId } });
  if (!referral || referral.status !== "CREDITED") return;

  const open = await tx.revenueEvent.findMany({ where: { storeId, ledgerLine: null }, orderBy: { occurredAt: "asc" } });
  const add = (event: { id: string; currency: string }, line: { amountCents: number; payableAt: Date } | null) =>
    line && tx.ledgerLine.create({ data: { ...line, currency: event.currency, revenueEventId: event.id, referralId: referral.id, partnerId: referral.partnerId } });

  for (const charge of open.filter((event) => event.amountCents > 0)) await add(charge, chargeLine(charge, referral));

  for (const refund of open.filter((event) => event.amountCents < 0)) {
    if (!refund.refundOf) {
      // Without the charge's id the refund counts at the referral's own rate, at once.
      const line = chargeLine({ amountCents: -refund.amountCents, occurredAt: refund.occurredAt }, referral);
      await add(refund, line && { amountCents: -line.amountCents, payableAt: refund.occurredAt });
      continue;
    }
    const charge = await tx.revenueEvent.findFirst({ where: { externalId: refund.refundOf, storeId, currency: refund.currency }, select: { ledgerLine: true } });
    if (!charge?.ledgerLine) continue;
    const earlier = await tx.ledgerLine.aggregate({ _sum: { amountCents: true }, where: { revenueEvent: { refundOf: refund.refundOf, storeId } } });
    await add(refund, refundLine(refund.amountCents, { ...charge.ledgerLine, takenBackCents: -(earlier._sum.amountCents ?? 0) }, referral.rateBps));
  }
}

export type Balance = { currency: string; pending: number; payable: number; paid: number };

export function balances(lines: { amountCents: number; currency: string; payableAt: Date; payoutId: string | null }[], now = new Date()): Balance[] {
  const totals = new Map<string, Balance>();
  for (const line of lines) {
    const balance = totals.get(line.currency) ?? { currency: line.currency, pending: 0, payable: 0, paid: 0 };
    balance[line.payoutId ? "paid" : line.payableAt <= now ? "payable" : "pending"] += line.amountCents;
    totals.set(line.currency, balance);
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Records that the owner paid everything payable to one partner in one currency. Null when nothing is payable. */
export async function recordPayout(input: { partnerId: string; currency: string; reference: string | null; now?: Date }) {
  const now = input.now ?? new Date();
  return db.$transaction(async (tx) => {
    await lock(tx, `payout:${input.partnerId}`);
    const lines = await tx.ledgerLine.findMany({
      where: { partnerId: input.partnerId, currency: input.currency, payoutId: null, payableAt: { lte: now } },
      select: { id: true, amountCents: true },
    });
    const amountCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
    if (amountCents <= 0) return null;
    const payout = await tx.payout.create({ data: { partnerId: input.partnerId, currency: input.currency, reference: input.reference, amountCents, paidAt: now } });
    await tx.ledgerLine.updateMany({ where: { id: { in: lines.map((line) => line.id) } }, data: { payoutId: payout.id } });
    return payout;
  });
}
