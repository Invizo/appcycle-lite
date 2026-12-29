import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readListing, UnreadableListing } from "@/lib/audit/listing";
import { auditListing, fixes, runChecks, SOURCES } from "@/lib/audit/rules";

// An invented page with the structure of a listing. Nothing in it is from a real one.
const html = readFileSync(new URL("../fixtures/listing.html", import.meta.url), "utf8");
const listing = readListing(html);
const byId = (id: string, change: Partial<typeof listing> = {}) => runChecks({ ...listing, ...change }).find((check) => check.id === id)!;

test("the reader finds the parts a developer controls", () => {
  assert.equal(listing.name, "Parcel Notes: Order Labels");
  assert.equal(listing.features.length, 4);
  assert.deepEqual(listing.images.map((image) => image.alt), ["Screen 0", "Screen 1", "Screen 2"]);
  assert.deepEqual(listing.languages, ["English", "German", "French"]);
  assert.deepEqual(listing.worksWith, ["Shopify Flow", "Checkout"]);
  assert.deepEqual(listing.categories, ["Shipping labels"]);
  assert.deepEqual(listing.plans, [{ name: "Basic", price: "$9 per month" }]);
  assert.deepEqual([listing.hasTrial, listing.hasDemoStore, listing.hasVideo, listing.rating, listing.reviews], [true, true, false, 4.7, 12]);
});

test("a page of another kind gets no score", () => {
  assert.throws(() => readListing("<html><body><h1>Are you a robot?</h1></body></html>"), UnreadableListing);
});

test("the good page misses only the video", () => {
  const { score, checks } = auditListing(listing);
  assert.deepEqual(fixes(checks).map((check) => check.id), ["video"]);
  assert.ok(score >= 90 && score < 100);
});

test("claims that Shopify does not allow are found with the words", () => {
  assert.match(byId("superlatives", { introduction: "The best label app" }).found, /The best/);
  assert.match(byId("statistics", { details: "Raises sales by 35% for 2,000+ stores" }).found, /35%/);
  // Prices, sizes and years are not promises.
  assert.equal(byId("statistics", { details: "Prints 4x6 labels since 2019, best before dates included" }).fix, null);
});

test("limits are met at their edge and missed right after it", () => {
  assert.equal(byId("name-length", { name: "x".repeat(30) }).fix, null);
  assert.ok(byId("name-length", { name: "x".repeat(31) }).fix);
  assert.equal(byId("introduction", { introduction: "x".repeat(100) }).fix, null);
  assert.ok(byId("introduction", { introduction: "x".repeat(101) }).fix);
  assert.ok(byId("feature-length", { features: ["x".repeat(81)] }).fix);
});

test("fixes come with the most points first, and every check names its source", () => {
  const { checks } = auditListing({ ...listing, images: [], links: [], worksWith: [] });
  const gains = fixes(checks).map((check) => check.points - check.earned);
  assert.deepEqual(gains, [...gains].sort((a, b) => b - a));
  for (const check of checks) assert.ok(SOURCES[check.source]);
});

test("an empty listing scores low instead of breaking", () => {
  const empty = { ...listing, introduction: "", details: "", features: [], images: [], links: [], plans: [], worksWith: [], languages: [], hasDemoStore: false, hasTrial: false };
  assert.ok(auditListing(empty).score < 40);
});
