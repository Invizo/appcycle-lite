import { DAY, MINUTE } from "@/lib/dates";
import { CLICK_DAYS } from "@/lib/limits";

/** A click from the same address counts for two hours, because addresses are shared and change. */
export const ADDRESS_WINDOW_MINUTES = 120;
/** An app may report an install a little late or early. */
const GRACE_MS = 10 * MINUTE;

export type ClickCandidate = { id: string; partnerId: string; createdAt: Date };

/** The click an install is credited to: the reported click id first, then the latest click from the same address. */
export function chooseClick(input: { now: Date; byId?: ClickCandidate | null; byAddress?: ClickCandidate[] }) {
  const age = (click: ClickCandidate) => input.now.getTime() - click.createdAt.getTime();
  if (input.byId && age(input.byId) >= 0 && age(input.byId) <= CLICK_DAYS * DAY) return { click: input.byId, source: "click_id" as const };
  const [latest] = (input.byAddress ?? [])
    .filter((click) => age(click) >= 0 && age(click) <= ADDRESS_WINDOW_MINUTES * MINUTE)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return latest ? { click: latest, source: "address" as const } : null;
}

export type Assessment = { status: "CREDITED" | "HELD" | "REJECTED"; reason: string | null };

const plain = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

export function assessReferral(input: {
  partnerEmail: string;
  storeEmail?: string | null;
  ownerEmail?: string | null;
  /** When the store first installed the app, ever. */
  firstInstalledAt: Date;
  clickAt: Date | null;
}): Assessment {
  const partner = plain(input.partnerEmail);
  if (partner && (partner === plain(input.storeEmail) || partner === plain(input.ownerEmail))) {
    return { status: "REJECTED", reason: "The partner's email is the same as the store's or yours." };
  }
  if (input.clickAt && input.firstInstalledAt.getTime() < input.clickAt.getTime() - GRACE_MS) {
    return { status: "REJECTED", reason: "The store had installed the app before it clicked the link." };
  }
  if (!input.clickAt) return { status: "HELD", reason: "The app sent this partner's code, but there is no matching click." };
  return { status: "CREDITED", reason: null };
}
