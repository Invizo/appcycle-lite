import assert from "node:assert/strict";
import { test } from "node:test";
import { POST as batch } from "@/app/api/v1/merchants/ingest/batch/route";
import { POST as remove } from "@/app/api/v1/merchants/delete/route";
import { POST as install } from "@/app/api/v1/merchants/install/route";
import { POST as uninstall } from "@/app/api/v1/merchants/uninstall/route";
import { POST as revenue } from "@/app/api/v1/affiliate/revenue/route";
import { GET as follow } from "@/app/r/[code]/route";
import { db } from "@/lib/db";
import { freshDatabase, get, partner, post, secretOf } from "./helpers";

freshDatabase();

const SHOP = "demo-shop.myshopify.com";
// The example request of the cloud's ingest documentation.
const CLOUD_INSTALL = { appSlug: "parcel-notes", appId: "1234567", appName: "Parcel Notes", shop: SHOP, merchantName: "Demo Shop", email: "owner@demo-shop.com", planName: "Pro", country: "US", timezone: "America/New_York", status: "active", XFF: "203.0.113.10" };

const kinds = async () => (await db.storeEvent.findMany({ orderBy: [{ occurredAt: "asc" }, { id: "asc" }] })).map((event) => event.kind);

test("a request written for the cloud is stored", async () => {
  const response = await install(post(CLOUD_INSTALL, await secretOf("TRACKING"), { "idempotency-key": "evt_1" }));
  assert.equal(response.status, 200);
  const body = await response.json();
  const store = await db.store.findUniqueOrThrow({ where: { shop: SHOP } });
  assert.deepEqual([body.ok, body.merchantId, body.idempotencyKey], [true, store.id, "evt_1"]);
  assert.deepEqual([store.name, store.plan, store.email, store.timezone], ["Demo Shop", "Pro", "owner@demo-shop.com", "America/New_York"]);
});

test("the short payload with the key in the body is stored too", async () => {
  const response = await install(post({ api_key: await secretOf("TRACKING"), shopName: SHOP, appId: "1234567", XFF: "203.0.113.10" }));
  assert.equal(response.status, 200);
  assert.equal((await db.store.findFirstOrThrow()).name, SHOP);
});

test("a wrong, revoked or reading key stores nothing", async () => {
  const revoked = await secretOf("TRACKING");
  await db.apiKey.updateMany({ data: { revokedAt: new Date() } });
  for (const key of [undefined, "acl_track_wrong", revoked, await secretOf("READ")]) assert.equal((await install(post(CLOUD_INSTALL, key))).status, 401);
  assert.equal(await db.store.count(), 0);
});

test("events of a second app are refused", async () => {
  const key = await secretOf("TRACKING");
  const response = await install(post({ ...CLOUD_INSTALL, appSlug: "other-app" }, key));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /covers one app/);
  await db.app.update({ where: { id: 1 }, data: { shopifyAppId: "999" } });
  assert.equal((await install(post(CLOUD_INSTALL, key))).status, 400);
  assert.equal(await db.store.count(), 0);
});

test("a bad payload names the field", async () => {
  const response = await install(post({ ...CLOUD_INSTALL, email: "no" }, await secretOf("TRACKING")));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).issues[0].field, "email");
});

test("repeated installs refresh one record and keep what was left out", async () => {
  const key = await secretOf("TRACKING");
  await install(post(CLOUD_INSTALL, key));
  await install(post(CLOUD_INSTALL, key));
  await install(post({ shop: SHOP, planName: "Basic" }, key));
  const store = await db.store.findFirstOrThrow();
  assert.deepEqual([store.plan, store.email], ["Basic", "owner@demo-shop.com"]);
  assert.deepEqual(await kinds(), ["install", "plan"]);
});

test("two installs of a new store at once make one record", async () => {
  const key = await secretOf("TRACKING");
  const answers = await Promise.all([1, 2, 3].map(() => install(post(CLOUD_INSTALL, key))));
  assert.deepEqual(answers.map((response) => response.status), [200, 200, 200]);
  assert.deepEqual(await kinds(), ["install"]);
});

test("uninstall and reinstall stay on the same record", async () => {
  const key = await secretOf("TRACKING");
  await install(post(CLOUD_INSTALL, key));
  assert.equal((await uninstall(post({ appSlug: "parcel-notes", shop: SHOP, reason: "Too expensive" }, key))).status, 200);
  await uninstall(post({ appSlug: "parcel-notes", shop: SHOP }, key));
  assert.deepEqual([(await db.store.findFirstOrThrow()).installed, (await db.store.findFirstOrThrow()).uninstallReason], [false, "Too expensive"]);
  await install(post(CLOUD_INSTALL, key));
  const store = await db.store.findFirstOrThrow();
  assert.deepEqual([store.installed, store.uninstalledAt, store.uninstallReason], [true, null, null]);
  assert.deepEqual(await kinds(), ["install", "uninstall", "install"]);
  assert.equal((await uninstall(post({ shop: "nobody.myshopify.com" }, key))).status, 404);
});

test("a trial starts with its end date and is over when a plan is chosen", async () => {
  const key = await secretOf("TRACKING");
  await install(post({ shop: SHOP, trialEndsAt: "2099-01-01T00:00:00Z" }, key));
  assert.equal((await db.store.findFirstOrThrow()).status, "trial");
  // A call without trial fields changes nothing about it.
  await install(post({ shop: SHOP, planName: "Pro" }, key));
  assert.equal((await db.store.findFirstOrThrow()).status, "trial");
  await install(post({ shop: SHOP, status: "active" }, key));
  const store = await db.store.findFirstOrThrow();
  assert.deepEqual([store.status, store.trialEndsAt], ["active", null]);
  assert.deepEqual(await kinds(), ["install", "trial", "plan", "trial"]);
});

test("a batch stores the good rows and reports the bad ones", async () => {
  const key = await secretOf("TRACKING");
  const response = await batch(post({ merchants: [{ shop: "a.myshopify.com", email: "" }, { shop: "b.myshopify.com", email: "no" }, null, { merchantName: "No shop" }] }, key));
  const body = await response.json();
  assert.deepEqual([response.status, body.ok, body.stored, body.failed], [200, false, 1, 3]);
  assert.deepEqual(body.results.map((row: { status: number }) => row.status), [200, 400, 400, 400]);
  assert.equal((await batch(post({ merchants: Array(501).fill({ shop: SHOP }) }, key))).status, 413);
  assert.equal((await batch(post({ merchants: [] }, key))).status, 400);
});

test("a revenue event counts once, and currencies stay apart", async () => {
  const key = await secretOf("TRACKING");
  await install(post(CLOUD_INSTALL, key));
  const charge = { shop: SHOP, eventId: "charge-1", amount: 29, currency: "usd", revenueType: "app_subscription", occurredAt: "2027-01-10T00:00:00Z" };
  assert.equal((await (await revenue(post(charge, key))).json()).duplicate, false);
  assert.equal((await (await revenue(post(charge, key))).json()).duplicate, true);
  await revenue(post({ ...charge, eventId: "charge-2", currency: "EUR" }, key));
  const sums = await db.revenueEvent.groupBy({ by: ["currency"], _sum: { amountCents: true }, orderBy: { currency: "asc" } });
  assert.deepEqual(sums.map((row) => [row.currency, row._sum.amountCents]), [["EUR", 2900], ["USD", 2900]]);
});

test("a click on a partner's link credits the install from the same address", async () => {
  const partnerId = await partner({ code: "north" });
  const visit = (code: string, agent = "Mozilla/5.0") => follow(new Request(`http://localhost/r/${code}`, { headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1", "user-agent": agent } }), { params: Promise.resolve({ code }) });
  const response = await visit("North");
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://apps.shopify.com/parcel-notes");
  await visit("north", "Slackbot-LinkExpanding 1.0");
  await visit("unknown");
  const [click, ...others] = await db.click.findMany();
  assert.equal(others.length, 0);
  assert.ok(click.ipHash && !click.ipHash.includes("203.0.113.10"));

  const body = await (await install(post(CLOUD_INSTALL, await secretOf("TRACKING")))).json();
  assert.equal(body.affiliateAttributionSource, "address");
  const referral = await db.referral.findFirstOrThrow();
  assert.deepEqual([referral.id, referral.partnerId, referral.status], [body.affiliateReferralId, partnerId, "CREDITED"]);
});

test("an archived partner's link still leads to the listing, without a click", async () => {
  await partner({ code: "north" });
  await db.partner.updateMany({ data: { archivedAt: new Date() } });
  const response = await follow(get("/r/north"), { params: Promise.resolve({ code: "north" }) });
  assert.equal(response.headers.get("location"), "https://apps.shopify.com/parcel-notes");
  assert.equal(await db.click.count(), 0);
});

test("a deletion request removes the store and confirms it, also twice", async () => {
  const key = await secretOf("TRACKING");
  await install(post(CLOUD_INSTALL, key));
  assert.deepEqual(await (await remove(post({ shop: SHOP }, key))).json(), { ok: true, deleted: true });
  assert.deepEqual(await (await remove(post({ shop: SHOP }, key))).json(), { ok: true, deleted: false });
  assert.deepEqual([await db.store.count(), await db.storeEvent.count()], [0, 0]);
});
