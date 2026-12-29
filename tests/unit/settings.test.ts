import assert from "node:assert/strict";
import { test } from "node:test";
import { listingHandle } from "@/lib/access";
import { csvCell } from "@/lib/data-control";
import { parseEnv } from "@/lib/env";
import { hit } from "@/lib/rate-limit";
import { BodyTooLarge, firstAddress, readJson } from "@/lib/request";

const complete = { APP_URL: "https://apps.example.com/", APP_SECRET: "x".repeat(32), SETUP_CODE: "12345678", DATABASE_URL: "postgresql://db" };

test("a missing or short setting is named", () => {
  assert.equal(parseEnv(complete).APP_URL, "https://apps.example.com");
  assert.throws(() => parseEnv({ ...complete, APP_SECRET: undefined }), /APP_SECRET is missing/);
  assert.throws(() => parseEnv({ ...complete, APP_SECRET: "short" }), /APP_SECRET needs at least 32/);
});

test("a listing can be given as an address or its last part", () => {
  for (const input of ["my-app", "https://apps.shopify.com/my-app", "apps.shopify.com/My-App?locale=de", "https://apps.shopify.com/my-app/reviews"]) assert.equal(listingHandle(input), "my-app");
  for (const input of ["", "https://example.com/my-app", "my app"]) assert.equal(listingHandle(input), null);
});

test("cells that look like formulas open as text", () => {
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell('@SUM(A1),"x"'), '"\'@SUM(A1),""x"""');
  assert.equal(csvCell(-5), "-5");
  assert.equal(csvCell(null), "");
});

test("the limit counts per window and says when to come back", () => {
  assert.ok(hit("t", 2, 60, 0).allowed && hit("t", 2, 60, 1000).allowed);
  assert.deepEqual(hit("t", 2, 60, 30_000), { allowed: false, retryAfter: 30 });
  assert.ok(hit("t", 2, 60, 60_000).allowed);
});

test("the first forwarded address counts", () => {
  assert.equal(firstAddress("203.0.113.10, 10.0.0.1"), "203.0.113.10");
  assert.equal(firstAddress("::ffff:203.0.113.10"), "203.0.113.10");
  assert.equal(firstAddress(""), null);
});

test("a body that is too large is refused even without a length header", async () => {
  const stream = new ReadableStream({ start(controller) { for (let i = 0; i < 4; i++) controller.enqueue(new Uint8Array(1000)); controller.close(); } });
  const request = new Request("http://x", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  await assert.rejects(readJson(request, 2000), BodyTooLarge);
});
