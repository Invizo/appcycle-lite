import { formatDay } from "@/lib/dates";
import type { Tx } from "@/lib/db";
import { formatMoney } from "@/lib/money";

/** The kinds of lines in a store's timeline and what each one stores. */
export type TimelineData = {
  click: { partner: string };
  install: { plan: string | null; again: boolean };
  plan: { from: string | null; to: string | null };
  trial: { endsAt: string | null };
  uninstall: { reason: string | null };
  revenue: { amountCents: number; currency: string; type: string };
  referral: { partner: string; status: string; reason: string | null };
  email: { name: string; subject: string };
  note: { text: string };
};
export type TimelineKind = keyof TimelineData;

export function addEvent<K extends TimelineKind>(tx: Tx, storeId: number, kind: K, data: TimelineData[K], occurredAt = new Date()) {
  return tx.storeEvent.create({ data: { storeId, kind, data, occurredAt } });
}

/** One line in words: what happened, and a detail if there is one. */
export function describeEvent(kind: string, raw: unknown): { title: string; detail: string | null } {
  const data = (raw ?? {}) as never;
  switch (kind as TimelineKind) {
    case "click": {
      const { partner } = data as TimelineData["click"];
      return { title: `Clicked ${partner}'s link`, detail: null };
    }
    case "install": {
      const { plan, again } = data as TimelineData["install"];
      return { title: again ? "Installed again" : "Installed", detail: plan ? `Plan: ${plan}` : null };
    }
    case "plan": {
      const { from, to } = data as TimelineData["plan"];
      return { title: "Changed plan", detail: `${from ?? "No plan"} to ${to ?? "no plan"}` };
    }
    case "trial": {
      const { endsAt } = data as TimelineData["trial"];
      return endsAt ? { title: "Trial running", detail: `Ends ${formatDay(new Date(endsAt))}` } : { title: "Trial over", detail: null };
    }
    case "uninstall":
      return { title: "Uninstalled", detail: (data as TimelineData["uninstall"]).reason };
    case "revenue": {
      const { amountCents, currency, type } = data as TimelineData["revenue"];
      return { title: `${amountCents < 0 ? "Refunded" : "Paid"} ${formatMoney(Math.abs(amountCents), currency)}`, detail: type.replaceAll("_", " ") };
    }
    case "referral": {
      const { partner, status, reason } = data as TimelineData["referral"];
      const words: Record<string, string> = { CREDITED: "Credited to", HELD: "Waiting for your decision:", REJECTED: "Not credited to" };
      return { title: `${words[status] ?? status} ${partner}`, detail: reason };
    }
    case "email": {
      const { name, subject } = data as TimelineData["email"];
      return { title: `${name} email sent`, detail: subject };
    }
    case "note":
      return { title: "Note", detail: (data as TimelineData["note"]).text };
    default:
      return { title: kind, detail: null };
  }
}
