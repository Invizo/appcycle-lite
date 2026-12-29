import assert from "node:assert/strict";
import { test } from "node:test";
import { addMs, DAY } from "@/lib/dates";
import { db } from "@/lib/db";
import { recordPayout } from "@/lib/ledger";
import { addPartner, decideReferral, listPartners, setArchived } from "@/lib/partners";
import { deleteStore, installSchema, recordInstall, recordRevenue, recordUninstall, revenueSchema } from "@/lib/tracking";
import { app, click, freshDatabase, partner } from "./helpers";

freshDatabase();

const start = new Date("2027-01-01T12:00:00Z");
const day = (days: number) => addMs(start, days * DAY);
const install = async (shop: string, fields: object = {}, at = start) => recordInstall(await app(), installSchema.parse({ shop, ...fields }), at);
const pay = async (shop: string, eventId: string, amount: number, at: Date, refundOfEventId?: string) =>
  recordRevenue(await app(), revenueSchema.parse({ shop, eventId, amount, currency: "USD", revenueType: "app_subscription", occurredAt: at, refundOfEventId }));
const lines = async () => (await db.ledgerLine.findMany({ orderBy: { createdAt: "asc" } })).map((line) => line.amountCents);

async function creditedStore(terms = {}) {
  const partnerId = await partner(terms);
  await install("a", { clickId: (await click(partnerId, start)).id });
  return partnerId;
}

test("the first partner keeps a store for life", async () => {
  const first = await creditedStore();
  const second = await partner();
  await recordUninstall(await app(), { shop: "a" }, day(1));
  await install("a", { clickId: (await click(second, day(2))).id }, day(2));
  const referrals = await db.referral.findMany();
  assert.deepEqual(referrals.map((referral) => referral.partnerId), [first]);
});

test("a store that was installed before earns nothing through a later click", async () => {
  await install("a");
  await recordUninstall(await app(), { shop: "a" }, day(1));
  await install("a", { clickId: (await click(await partner(), day(2))).id }, day(2));
  await pay("a", "c1", 100, day(3));
  assert.equal((await db.referral.findFirstOrThrow()).status, "REJECTED");
  assert.deepEqual(await lines(), []);
});

test("a click brings one store only", async () => {
  const partnerId = await partner();
  const { id } = await click(partnerId, start);
  await install("a", { clickId: id });
  await install("b", { clickId: id });
  assert.equal(await db.referral.count(), 1);
});

test("a full refund during the hold leaves nothing to pay", async () => {
  const partnerId = await creditedStore();
  await pay("a", "c1", 100, day(1));
  await pay("a", "r1", -100, day(5), "c1");
  assert.deepEqual(await lines(), [2000, -2000]);
  assert.equal(await recordPayout({ partnerId, currency: "USD", reference: null, now: day(60) }), null);
});

test("a refund after the payout lowers the next one", async () => {
  const partnerId = await creditedStore();
  await pay("a", "c1", 100, day(1));
  assert.equal((await recordPayout({ partnerId, currency: "USD", reference: "1", now: day(40) }))?.amountCents, 2000);
  await pay("a", "r1", -50, day(41), "c1");
  await pay("a", "c2", 100, day(42));
  assert.equal((await recordPayout({ partnerId, currency: "USD", reference: "2", now: day(80) }))?.amountCents, 1000);
  assert.deepEqual(await lines(), [2000, -1000, 2000]);
});

test("a refund that arrives before its charge is booked once the charge is there", async () => {
  await creditedStore();
  await pay("a", "r1", -100, day(5), "c1");
  assert.deepEqual(await lines(), []);
  await pay("a", "c1", 100, day(1));
  assert.deepEqual((await lines()).sort((a, b) => a - b), [-2000, 2000]);
});

test("several refunds of one charge never take back more than it earned, also at once", async () => {
  await creditedStore();
  await pay("a", "c1", 100, day(1));
  await Promise.all(["r1", "r2", "r3"].map((id) => pay("a", id, -60, day(2), "c1")));
  assert.equal((await lines()).reduce((sum, amount) => sum + amount, 0), 0);
});

test("two payout clicks at once make one payout", async () => {
  const partnerId = await creditedStore();
  await pay("a", "c1", 100, day(1));
  const results = await Promise.all([1, 2].map(() => recordPayout({ partnerId, currency: "USD", reference: null, now: day(40) })));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await db.payout.count(), 1);
});

test("a code without a click waits, and approving books what was paid since", async () => {
  await partner({ code: "north" });
  await install("a", { ref: "north" });
  await pay("a", "c1", 100, day(1));
  assert.deepEqual(await lines(), []);
  const referral = await db.referral.findFirstOrThrow();
  assert.equal(referral.status, "HELD");
  assert.equal(await decideReferral(referral.id, true), true);
  assert.deepEqual(await lines(), [2000]);
  assert.equal(await decideReferral(referral.id, false), false);
});

test("new terms do not change stores that came before", async () => {
  const id = await creditedStore({ rate: 20 });
  await db.partner.update({ where: { id }, data: { rateBps: 5000 } });
  await pay("a", "c1", 100, day(1));
  assert.deepEqual(await lines(), [2000]);
});

test("ten partners fit, the eleventh does not, also when several are added at once", async () => {
  const add = (n: number) => addPartner({ name: `P${n}`, email: `p${n}@example.com`, code: `p${n}`, rate: 10, holdDays: 0, months: null });
  const results = await Promise.all(Array.from({ length: 12 }, (_, n) => add(n)));
  assert.equal(results.filter((result) => "problem" in result && result.problem === "limit").length, 2);
  const [first] = await db.partner.findMany();
  await setArchived(first.id, true);
  assert.ok("id" in (await add(20)));
  assert.deepEqual(await setArchived(first.id, false), { problem: "limit" });
});

test("a second partner with the same email or code is refused with the reason", async () => {
  await partner({ code: "north", email: "n@example.com" });
  const base = { name: "X", rate: 10, holdDays: 0, months: null };
  assert.deepEqual(await addPartner({ ...base, code: "north", email: "x@example.com" }), { problem: "code" });
  assert.deepEqual(await addPartner({ ...base, code: "south", email: "n@example.com" }), { problem: "email" });
});

test("balances survive the deletion of a store", async () => {
  await creditedStore();
  await pay("a", "c1", 100, day(1));
  const [before] = await listPartners();
  await deleteStore("a");
  const [after] = await listPartners();
  assert.deepEqual(after.balances, before.balances);
  assert.equal(after.balances[0].payable + after.balances[0].pending, 2000);
});
