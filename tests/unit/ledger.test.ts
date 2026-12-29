import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths, addMs, DAY } from "@/lib/dates";
import { balances, chargeLine, refundLine } from "@/lib/ledger";
import { sumByCurrency } from "@/lib/money";

const effectiveAt = new Date("2027-01-01T00:00:00Z");
const terms = { rateBps: 2000, holdDays: 30, commissionMonths: 12, effectiveAt };

test("a charge earns the rate and becomes payable after the hold", () => {
  const occurredAt = addMs(effectiveAt, DAY);
  assert.deepEqual(chargeLine({ amountCents: 10_000, occurredAt }, terms), { amountCents: 2000, payableAt: addMs(occurredAt, 30 * DAY) });
});

test("charges outside the partner's terms earn nothing", () => {
  assert.equal(chargeLine({ amountCents: 10_000, occurredAt: addMs(effectiveAt, -1) }, terms), null);
  assert.equal(chargeLine({ amountCents: 10_000, occurredAt: addMonths(effectiveAt, 12) }, terms), null);
  assert.ok(chargeLine({ amountCents: 10_000, occurredAt: addMonths(effectiveAt, 12) }, { ...terms, commissionMonths: null }));
});

test("refunds never take back more than the charge earned", () => {
  const line = { amountCents: 2000, payableAt: effectiveAt, takenBackCents: 0 };
  assert.equal(refundLine(-10_000, line, 2000)?.amountCents, -2000);
  assert.equal(refundLine(-2_500, line, 2000)?.amountCents, -500);
  assert.equal(refundLine(-10_000, { ...line, takenBackCents: 1500 }, 2000)?.amountCents, -500);
  assert.equal(refundLine(-10_000, { ...line, takenBackCents: 2000 }, 2000), null);
});

test("balances keep currencies and states apart", () => {
  const past = addMs(effectiveAt, -1);
  const future = addMs(effectiveAt, 1);
  const lines = [
    { amountCents: 100, currency: "USD", payableAt: past, payoutId: "p" },
    { amountCents: 200, currency: "USD", payableAt: past, payoutId: null },
    { amountCents: 400, currency: "USD", payableAt: future, payoutId: null },
    { amountCents: 800, currency: "EUR", payableAt: past, payoutId: null },
  ];
  assert.deepEqual(balances(lines, effectiveAt), [
    { currency: "EUR", pending: 0, payable: 800, paid: 0 },
    { currency: "USD", pending: 400, payable: 200, paid: 100 },
  ]);
  assert.equal(sumByCurrency(lines).length, 2);
});

test("a month later is the last day of a shorter month", () => {
  assert.equal(addMonths(new Date("2027-01-31T10:00:00Z"), 1).toISOString(), "2027-02-28T10:00:00.000Z");
});
