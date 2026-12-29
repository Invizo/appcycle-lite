import { z } from "zod";
import { emailField } from "@/lib/access";
import { db, isUniqueConflict, lock } from "@/lib/db";
import { env } from "@/lib/env";
import { balances, bookCommission } from "@/lib/ledger";
import { CLOUD_URL, MAX_PARTNERS } from "@/lib/limits";
import { addEvent } from "@/lib/timeline";

const whole = (message: string) => z.coerce.number({ error: message }).int(message);

export const partnerSchema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(100),
  email: emailField,
  rate: z.coerce.number({ error: "Enter a percentage." }).min(0, "Enter 0 or more.").max(100, "Enter 100 or less."),
  holdDays: whole("Enter a number of days.").min(0, "Enter 0 or more.").max(365, "Enter 365 or less."),
  /** Empty means that commission never stops. */
  months: z.preprocess((value) => (value === "" ? null : value), whole("Enter a number of months.").min(1, "Enter 1 or more, or leave it empty.").max(120, "Enter 120 or less.").nullable()),
});

export const codeField = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "Use 2 to 40 letters, digits or hyphens.");

type PartnerInput = z.infer<typeof partnerSchema>;

const columns = (input: PartnerInput) => ({
  name: input.name,
  email: input.email,
  rateBps: Math.round(input.rate * 100),
  holdDays: input.holdDays,
  commissionMonths: input.months,
});

export const LIMIT_MESSAGE = `You have ${MAX_PARTNERS} active partners, which is the limit of AppCycle Lite. Archive one to make room, or move to the cloud at ${CLOUD_URL}.`;

export const partnerLink = (code: string) => `${env().APP_URL}/r/${code}`;

type Saved = { id: string } | { problem: "limit" | "email" | "code" | "gone" };

const conflict = (error: unknown): Saved => {
  if (!isUniqueConflict(error)) throw error;
  return { problem: String((error as { meta?: { target?: unknown } }).meta?.target).includes("code") ? "code" : "email" };
};

export async function addPartner(input: PartnerInput & { code: string }): Promise<Saved> {
  try {
    return await db.$transaction(async (tx) => {
      await lock(tx, "partners");
      if ((await tx.partner.count({ where: { archivedAt: null } })) >= MAX_PARTNERS) return { problem: "limit" as const };
      return tx.partner.create({ data: { ...columns(input), code: input.code }, select: { id: true } });
    });
  } catch (error) {
    return conflict(error);
  }
}

/** New terms count for stores that arrive from now on. Each referral keeps the terms it started with. */
export async function editPartner(id: string, input: PartnerInput): Promise<Saved> {
  try {
    const { count } = await db.partner.updateMany({ where: { id }, data: columns(input) });
    return count ? { id } : { problem: "gone" };
  } catch (error) {
    return conflict(error);
  }
}

export async function setArchived(id: string, archived: boolean): Promise<Saved> {
  return db.$transaction(async (tx) => {
    await lock(tx, "partners");
    if (!archived && (await tx.partner.count({ where: { archivedAt: null, id: { not: id } } })) >= MAX_PARTNERS) return { problem: "limit" as const };
    const { count } = await tx.partner.updateMany({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    return count ? { id } : { problem: "gone" as const };
  });
}

/** Settles a referral that was waiting. Approving also books what the store has paid since. */
export async function decideReferral(id: string, approve: boolean) {
  return db.$transaction(async (tx) => {
    const status = approve ? ("CREDITED" as const) : ("REJECTED" as const);
    const reason = approve ? "You approved it." : "You rejected it.";
    // Only a waiting one can be decided, so a second click changes nothing.
    const { count } = await tx.referral.updateMany({ where: { id, status: "HELD" }, data: { status, reason } });
    if (!count) return false;
    const { storeId, partner } = await tx.referral.findUniqueOrThrow({ where: { id }, include: { partner: true } });
    if (storeId) {
      await addEvent(tx, storeId, "referral", { partner: partner.name, status, reason });
      await bookCommission(tx, storeId);
    }
    return true;
  });
}

export async function listPartners({ archived }: { archived?: boolean } = {}) {
  const partners = await db.partner.findMany({
    where: archived === undefined ? {} : { archivedAt: archived ? { not: null } : null },
    orderBy: { createdAt: "asc" },
    include: { ledger: { select: { amountCents: true, currency: true, payableAt: true, payoutId: true } }, referrals: { select: { status: true } } },
  });
  return partners.map(({ ledger, referrals, ...partner }) => ({
    ...partner,
    balances: balances(ledger),
    stores: referrals.filter((referral) => referral.status === "CREDITED").length,
    held: referrals.filter((referral) => referral.status === "HELD").length,
  }));
}
export type PartnerRow = Awaited<ReturnType<typeof listPartners>>[number];
