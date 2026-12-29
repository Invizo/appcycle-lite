export const toCents = (amount: number) => Math.round(amount * 100);

export function formatMoney(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** Adds up per currency. Different currencies are never added together. */
export function sumByCurrency(rows: { amountCents: number; currency: string }[]) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amountCents);
  return [...totals].map(([currency, amountCents]) => ({ currency, amountCents })).sort((a, b) => b.amountCents - a.amountCents);
}

export const formatTotals = (totals: { amountCents: number; currency: string }[]) =>
  totals.length ? totals.map((total) => formatMoney(total.amountCents, total.currency)).join(" + ") : "None";

export const formatRate = (bps: number) => `${bps / 100}%`;
