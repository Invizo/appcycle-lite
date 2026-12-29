import assert from "node:assert/strict";
import { test } from "node:test";
import { assessReferral, chooseClick } from "@/lib/attribution";
import { addMs, DAY, MINUTE } from "@/lib/dates";

const now = new Date("2027-01-15T12:00:00Z");
const click = (id: string, msAgo: number) => ({ id, partnerId: `partner-${id}`, createdAt: addMs(now, -msAgo) });

test("a reported click id wins over a later click from the same address", () => {
  const choice = chooseClick({ now, byId: click("a", 5 * DAY), byAddress: [click("b", MINUTE)] });
  assert.deepEqual([choice?.click.id, choice?.source], ["a", "click_id"]);
});

test("a click id counts for 30 days", () => {
  assert.ok(chooseClick({ now, byId: click("a", 30 * DAY) }));
  assert.equal(chooseClick({ now, byId: click("a", 30 * DAY + 1) }), null);
});

test("of two clicks from one address the later one is credited", () => {
  const choice = chooseClick({ now, byAddress: [click("first", 60 * MINUTE), click("second", 10 * MINUTE)] });
  assert.deepEqual([choice?.click.id, choice?.source], ["second", "address"]);
});

test("an address counts for 120 minutes, and a click after the install does not count", () => {
  assert.ok(chooseClick({ now, byAddress: [click("a", 120 * MINUTE)] }));
  assert.equal(chooseClick({ now, byAddress: [click("a", 121 * MINUTE)] }), null);
  assert.equal(chooseClick({ now, byAddress: [click("a", -MINUTE)] }), null);
});

const clean = { partnerEmail: "partner@example.com", storeEmail: "store@example.com", ownerEmail: "me@example.com", firstInstalledAt: now, clickAt: addMs(now, -MINUTE) };

test("a clean click is credited", () => assert.equal(assessReferral(clean).status, "CREDITED"));

test("partners earn nothing from their own store", () => {
  assert.equal(assessReferral({ ...clean, storeEmail: " Partner@Example.com" }).status, "REJECTED");
  assert.equal(assessReferral({ ...clean, partnerEmail: "me@example.com" }).status, "REJECTED");
});

test("a store that was there before the click earns nothing", () => {
  assert.equal(assessReferral({ ...clean, firstInstalledAt: addMs(now, -DAY) }).status, "REJECTED");
});

test("a code without a click waits for a decision", () => {
  const { status, reason } = assessReferral({ ...clean, clickAt: null });
  assert.equal(status, "HELD");
  assert.match(reason!, /no matching click/);
});
