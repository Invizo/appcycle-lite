import type { Listing } from "./listing";

const REQUIREMENTS = "https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements";
const ADVICE = "https://shopify.dev/docs/apps/launch/shopify-app-store/best-practices";

/** Where a check comes from. "appcycle" marks our own advice, which Shopify does not ask for. */
export type Source = "shopify-rule" | "shopify-advice" | "appcycle";
export const SOURCES: Record<Source, { label: string; url: string | null }> = {
  "shopify-rule": { label: "Shopify requirement", url: REQUIREMENTS },
  "shopify-advice": { label: "Shopify recommendation", url: ADVICE },
  appcycle: { label: "Our advice", url: null },
};

export type Check = {
  id: string;
  title: string;
  points: number;
  /** From 0 to `points`. */
  earned: number;
  found: string;
  /** What to change. Null when the check is met. */
  fix: string | null;
  source: Source;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SUPERLATIVE = /\bthe\s+(?:first|best|only)\b|#\s?1\b|\bnumber one\b/i;
const STATISTIC = /\d[\d.,]*\s?%|\b\d[\d.,]*\s?[km]?\+(?=\s|$)|\b\d+(?:\.\d+)?x\b/i;

/** Every check, in the order of the listing page. */
export function runChecks(listing: Listing): Check[] {
  const checks: Check[] = [];
  /** `part` is how much of the check is met, from 0 to 1. */
  const check = (id: string, title: string, points: number, source: Source, part: number, found: string, fix: string) => {
    const share = Math.max(0, Math.min(1, part));
    checks.push({ id, title, points, earned: Math.round(points * share), found, fix: share >= 1 ? null : fix, source });
  };

  const nameLength = [...listing.name].length;
  const ownText = [listing.name, listing.subtitle, listing.introduction, listing.details, ...listing.features];
  const superlative = ownText.map((text) => text.match(SUPERLATIVE)?.[0]).find(Boolean);
  const statistic = [listing.subtitle, listing.introduction, listing.details].map((text) => text.match(STATISTIC)?.[0]).find(Boolean);
  const longFeatures = listing.features.filter((feature) => [...feature].length > 80);
  const introLength = [...listing.introduction].length;
  const detailsLength = [...listing.details].length;
  const withAlt = listing.images.filter((image) => image.alt).length;
  const has = (pattern: RegExp) => listing.links.some((link) => pattern.test(link));
  const helpLinks = [/faq/i, /documentation/i, /tutorial/i, /changelog/i, /support/i].filter(has).length;

  check("name-length", "App name fits", 6, "shopify-advice", nameLength <= 30 ? 1 : 0, `${count(nameLength, "character")} of 30`, "Shorten the name to 30 characters or fewer.");
  check("name-purpose", "Name says what the app does", 6, "appcycle", /\s[-–\u2014|]\s|:\s|\s(?:for|with|by)\s/i.test(listing.name) || listing.name.split(/\s+/).length >= 3 ? 1 : 0, `"${listing.name}"`, "Put your brand first and add two or three words for what the app does.");
  check("superlatives", "No \"first\", \"best\" or \"only\"", 8, "shopify-rule", superlative ? 0 : 1, superlative ? `Found "${superlative}"` : "None found", "Remove the claim. Shopify can hold back a listing for it.");
  check("statistics", "No figures as a promise", 8, "shopify-rule", statistic ? 0 : 1, statistic ? `Found "${statistic}"` : "None found in subtitle, introduction or details", "Say what the app does without numbers about results or customers.");
  check("introduction", "Introduction is there and short", 8, "shopify-advice", !introLength ? 0 : introLength <= 100 ? 1 : 0.5, introLength ? `${count(introLength, "character")} of 100` : "No introduction found", "Write one sentence of up to 100 characters about what a merchant gets.");
  check("details", "Details use their space", 8, "appcycle", detailsLength / 300, `${count(detailsLength, "character")}; Shopify suggests up to 500`, "Use at least 300 characters: who it is for, what it does, how it fits a merchant's day.");
  check("features", "At least four features", 7, "appcycle", listing.features.length / 4, count(listing.features.length, "feature"), "Add features until there are four or five, one thing each.");
  check("feature-length", "Features are short", 4, "shopify-advice", longFeatures.length ? 0 : 1, longFeatures.length ? `${longFeatures.length} over 80 characters` : "All within 80 characters", "Shorten each feature to 80 characters.");
  check("screenshots", "At least three pictures", 10, "shopify-advice", listing.images.length / 3, count(listing.images.length, "picture"), "Show three to six screens at 1600 by 900 pixels, at least one of the app itself.");
  check("alt-text", "Every picture has alt text", 8, "shopify-advice", listing.images.length ? withAlt / listing.images.length : 0, `${withAlt} of ${listing.images.length}`, "Describe in words what each picture shows.");
  check("video", "A video", 4, "shopify-advice", listing.hasVideo ? 1 : 0, listing.hasVideo ? "Found" : "None found", "Add a video of two to three minutes. A still picture is allowed too, so this one is optional.");
  check("demo-store", "A demo store", 5, "shopify-advice", listing.hasDemoStore ? 1 : 0, listing.hasDemoStore ? "Linked" : "No link found", "Link a demo store, straight to the page that shows the app at work.");
  check("pricing", "Plans with prices", 6, "shopify-rule", listing.plans.length && listing.plans.every((plan) => plan.price) ? 1 : 0, listing.plans.length ? listing.plans.map((plan) => `${plan.name} ${plan.price}`.trim()).join(", ") : "No plans found", "List every plan with its price in the pricing section.");
  check("trial", "A free plan or trial", 3, "shopify-advice", listing.hasTrial || listing.plans.some((plan) => /free/i.test(plan.price)) ? 1 : 0, listing.hasTrial ? "Trial offered" : listing.plans.some((plan) => /free/i.test(plan.price)) ? "Free plan offered" : "Neither found", "Offer a trial. Shopify recommends 14 days.");
  check("privacy", "Privacy policy", 8, "shopify-rule", has(/privacy/i) ? 1 : 0, has(/privacy/i) ? "Linked" : "No link found", "Link your privacy policy. Shopify requires one.");
  check("help-links", "Help a merchant can open", 4, "shopify-advice", helpLinks / 2, count(helpLinks, "help link"), "Link two of these: FAQ, documentation, tutorial, changelog, support portal.");
  check("works-with", "Works with", 3, "shopify-advice", listing.worksWith.length ? 1 : 0, listing.worksWith.length ? listing.worksWith.join(", ") : "Empty", "Name up to six tools your app really works with.");
  check("languages", "More than one language", 4, "appcycle", listing.languages.length > 1 ? 1 : 0, listing.languages.join(", ") || "None listed", "If the app's interface has more languages, list them. Only list what is really translated.");
  return checks;
}

export type Audit = { score: number; checks: Check[]; name: string; rating: number | null; reviews: number };

export function auditListing(listing: Listing): Audit {
  const checks = runChecks(listing);
  const total = checks.reduce((sum, check) => sum + check.points, 0);
  const earned = checks.reduce((sum, check) => sum + check.earned, 0);
  return { score: Math.round((earned / total) * 100), checks, name: listing.name, rating: listing.rating, reviews: listing.reviews };
}

/** What to fix, the most points first. */
export const fixes = (checks: Check[]) => checks.filter((check) => check.fix).sort((a, b) => b.points - b.earned - (a.points - a.earned));
