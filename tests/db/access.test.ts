import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { DELETE as mcpDelete, POST as mcp } from "@/app/api/mcp/route";
import { GET as audit } from "@/app/api/v1/audit/route";
import { GET as store } from "@/app/api/v1/merchants/[shop]/route";
import { GET as stores } from "@/app/api/v1/merchants/route";
import { GET as overview } from "@/app/api/v1/overview/route";
import { GET as partners } from "@/app/api/v1/partners/route";
import { changePassword, isSetUp, ownerOf, setUp, setupSchema, signIn, startSession } from "@/lib/access";
import { READS_PER_MINUTE } from "@/lib/api";
import { runAudit } from "@/lib/audit/run";
import { exportAll, exportStoresCsv } from "@/lib/data-control";
import { addMs, DAY } from "@/lib/dates";
import { db } from "@/lib/db";
import { installSchema, recordInstall, recordRevenue, revenueSchema } from "@/lib/tracking";
import { readFile } from "node:fs/promises";
import { app, freshDatabase, get, partner, secretOf } from "./helpers";

freshDatabase();

const form = { code: "test-setup-code", email: "Me@example.com", password: "correct horse battery", appName: "Parcel Notes", listing: "https://apps.shopify.com/parcel-notes" };

test("setup needs the code and closes behind the first owner", async () => {
  assert.deepEqual(await setUp(setupSchema.parse({ ...form, code: "wrong" }), "1"), { problem: "code" });
  assert.equal(await isSetUp(), false);
  const results = await Promise.all([1, 2].map(() => setUp(setupSchema.parse(form), "1")));
  assert.equal(results.filter((result) => "ownerId" in result).length, 1);
  assert.deepEqual(await setUp(setupSchema.parse(form), "1"), { problem: "closed" });
  assert.equal(setupSchema.safeParse({ ...form, password: "short" }).success, false);
});

test("ten wrong passwords close an address for a while, and nothing says whether it exists", async () => {
  await setUp(setupSchema.parse(form), "2");
  assert.ok("ownerId" in (await signIn("me@example.com", form.password, "2")));
  assert.deepEqual(await signIn("nobody@example.com", "x", "3"), await signIn("me@example.com", "x", "3"));
  for (let attempt = 0; attempt < 9; attempt++) assert.deepEqual(await signIn("me@example.com", "x", `${attempt}`), { problem: "wrong" });
  assert.deepEqual(await signIn("me@example.com", form.password, "9"), { problem: "limit" });
});

test("sessions are stored as hashes, end, and end elsewhere with a new password", async () => {
  await setUp(setupSchema.parse({ ...form, email: "s@example.com" }), "4");
  const owner = await db.owner.findFirstOrThrow();
  const here = await startSession(owner.id);
  const there = await startSession(owner.id);
  assert.equal(await db.session.count({ where: { tokenHash: here.token } }), 0);
  assert.equal((await ownerOf(here.token))?.email, "s@example.com");
  assert.equal(await ownerOf(here.token, addMs(new Date(), 31 * DAY)), null);
  assert.equal(await ownerOf("something"), null);
  assert.equal(await changePassword(owner.id, "wrong", "another password", here.token), "wrong");
  assert.equal(await changePassword(owner.id, form.password, "another password", here.token), "changed");
  assert.ok(await ownerOf(here.token));
  assert.equal(await ownerOf(there.token), null);
});

test("the reset command prints a password that works and ends all sessions", async () => {
  await setUp(setupSchema.parse({ ...form, email: "r@example.com" }), "5");
  const { token } = await startSession((await db.owner.findFirstOrThrow()).id);
  const { stdout } = spawnSync(process.execPath, ["tools/reset-password.mjs"], { encoding: "utf8" });
  const password = stdout.match(/r@example\.com: (\S+)/)?.[1];
  assert.ok(password);
  assert.ok("ownerId" in (await signIn("r@example.com", password, "5")));
  assert.equal(await ownerOf(token), null);
});

const fill = async (count: number) => {
  for (let n = 1; n <= count; n++) await recordInstall(await app(), installSchema.parse({ shop: `s${n}`, merchantName: `Store ${n}`, email: `s${n}@example.com` }));
};

test("reading needs a read key", async () => {
  const tracking = await secretOf("TRACKING");
  for (const route of [overview, stores, partners, audit]) {
    assert.equal((await route(get("/"))).status, 401);
    assert.equal((await route(get("/", tracking))).status, 401);
  }
  assert.equal((await mcp(get("/"))).status, 401);
});

test("following the cursor returns every store once", async () => {
  await fill(5);
  const key = await secretOf("READ");
  const seen: string[] = [];
  let cursor: string | null = "";
  while (cursor !== null) {
    const page = await (await stores(get(`/?limit=2${cursor && `&cursor=${cursor}`}`, key))).json();
    seen.push(...page.data.map((row: { shop: string }) => row.shop));
    cursor = page.nextCursor;
  }
  assert.deepEqual(seen, ["s1", "s2", "s3", "s4", "s5"]);
  assert.equal((await stores(get("/?limit=9999", key))).status, 400);
});

test("one store comes with its timeline, partners with their balances", async () => {
  await fill(1);
  await partner({ code: "north" });
  await recordRevenue(await app(), revenueSchema.parse({ shop: "s1", eventId: "c1", amount: 29, revenueType: "app_subscription", occurredAt: new Date() }));
  const key = await secretOf("READ");
  const one = await (await store(get("/", key), { params: Promise.resolve({ shop: "S1" }) })).json();
  assert.deepEqual(one.revenue, [{ amount: 29, currency: "USD" }]);
  assert.deepEqual(one.timeline.map((event: { kind: string }) => event.kind).sort(), ["install", "revenue"]);
  assert.equal((await store(get("/", key), { params: Promise.resolve({ shop: "none" }) })).status, 404);
  assert.equal((await (await partners(get("/", key))).json()).data[0].link, "http://localhost:3020/r/north");
  assert.equal((await (await overview(get("/", key))).json()).installed, 1);
});

test("over the limit the answer says when to come back", async () => {
  const key = await secretOf("READ");
  for (let n = 0; n < READS_PER_MINUTE; n++) assert.equal((await partners(get("/", key))).status, 200);
  const refused = await partners(get("/", key));
  assert.equal(refused.status, 429);
  assert.ok(Number(refused.headers.get("retry-after")) > 0);
});

async function rpc(key: string, method: string, params: object = {}) {
  const request = new Request("http://localhost:3020/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await (await mcp(request)).text();
  return JSON.parse(text.startsWith("{") ? text : text.split("\n").find((line) => line.startsWith("data:"))!.slice(5));
}

test("an assistant sees only reading tools and can call them", async () => {
  await fill(1);
  const key = await secretOf("READ");
  const hello = await rpc(key, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(hello.result.serverInfo.name, "appcycle-lite");
  const { tools } = (await rpc(key, "tools/list")).result;
  assert.deepEqual(tools.map((tool: { name: string }) => tool.name).sort(), ["get_listing_audit", "get_overview", "get_store", "list_partners", "list_stores"]);
  assert.ok(tools.every((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint));
  const { result } = await rpc(key, "tools/call", { name: "list_stores", arguments: { limit: 10 } });
  assert.equal(JSON.parse(result.content[0].text).data[0].shop, "s1");
  assert.equal((await rpc(key, "tools/call", { name: "get_store", arguments: { shop: "none" } })).result.isError, true);
  const elsewhere = new Request("http://localhost:3020/api/mcp", { method: "DELETE", headers: { authorization: `Bearer ${key}`, origin: "https://example.com" } });
  assert.equal((await mcpDelete(elsewhere)).status, 403);
});

test("an audit is saved only when the page could be read", async () => {
  const page = await readFile("tests/fixtures/listing.html", "utf8");
  const answering = (status: number, body: string) => (async () => new Response(body, { status })) as unknown as typeof fetch;
  assert.match(((await runAudit("parcel-notes", answering(500, ""))) as { problem: string }).problem, /answered with an error/);
  assert.match(((await runAudit("parcel-notes", answering(404, ""))) as { problem: string }).problem, /no listing/);
  assert.match(((await runAudit("parcel-notes", answering(200, "<h1>Hi</h1>"))) as { problem: string }).problem, /looks different/);
  assert.match(((await runAudit("parcel-notes", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)) as { problem: string }).problem, /did not answer/);
  assert.equal(await db.auditRun.count(), 0);
  let address = "";
  const outcome = await runAudit("parcel-notes", (async (url: string) => { address = url; return new Response(page); }) as unknown as typeof fetch);
  assert.ok(outcome.ok);
  assert.equal(address, "https://apps.shopify.com/parcel-notes?locale=en");
  assert.equal((await (await audit(get("/", await secretOf("READ")))).json()).score, (await db.auditRun.findFirstOrThrow()).score);
});

test("the export holds everything except secrets", async () => {
  await setUp(setupSchema.parse(form), "6");
  await startSession((await db.owner.findFirstOrThrow()).id);
  const secret = await secretOf("READ");
  await fill(2);
  const text = JSON.stringify(await exportAll());
  for (const expected of ["Store 2", "me@example.com", "Parcel Notes"]) assert.ok(text.includes(expected));
  const { hash } = await db.apiKey.findFirstOrThrow();
  const { tokenHash } = await db.session.findFirstOrThrow();
  for (const hidden of ["scrypt$", "passwordHash", "ipHash", hash, tokenHash, secret]) assert.ok(!text.includes(hidden), hidden);
});

test("the CSV has the columns of the cloud's import", async () => {
  await recordInstall(await app(), installSchema.parse({ shop: "s1", merchantName: "=HYPERLINK(1)", email: "s1@example.com", plan: "Pro", country: "DE" }), new Date("2027-01-01T00:00:00Z"));
  const [head, row] = (await exportStoresCsv(async () => true)).split("\r\n");
  assert.equal(head, "name,email,shop,appSlug,appName,plan,status,country,timezone,joinedAt,revenue,optedOut");
  assert.equal(row, "'=HYPERLINK(1),s1@example.com,s1,parcel-notes,Parcel Notes,Pro,active,DE,,2027-01-01T00:00:00.000Z,0,true");
});
