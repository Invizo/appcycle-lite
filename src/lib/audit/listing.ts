import * as cheerio from "cheerio";

export type Listing = {
  name: string;
  subtitle: string;
  introduction: string;
  details: string;
  features: string[];
  images: { file: string; alt: string }[];
  hasVideo: boolean;
  hasDemoStore: boolean;
  languages: string[];
  worksWith: string[];
  categories: string[];
  plans: { name: string; price: string }[];
  hasTrial: boolean;
  links: string[];
  rating: number | null;
  reviews: number;
};

/** The page is not one this reader understands. Better no score than a wrong one. */
export class UnreadableListing extends Error {}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const unique = (items: string[]) => [...new Set(items.filter(Boolean))];

/** Reads the parts of a public listing page that its developer controls. */
export function readListing(html: string): Listing {
  const $ = cheerio.load(html);
  $("svg, style, noscript").remove();
  const name = tidy($("#adp-hero h1").first().text());
  const about = $("#app-details");
  if (!name || !about.length) throw new UnreadableListing();

  const texts = (selector: string) => unique($(selector).toArray().map((element) => tidy($(element).text())));

  /** The block below a small label such as "Languages", which is the label's parent. */
  const labelled = (label: string) => $("#adp-details-section p").filter((_, element) => tidy($(element).text()) === label).first().parent();
  const languages = labelled("Languages").clone();
  languages.children("p").first().remove();
  const worksWith = labelled("Works with");

  const images = new Map<string, string>();
  $("#adp-details-section img").each((_, element) => {
    const file = ($(element).attr("src") ?? "").split("?")[0];
    if (file.includes("/listing_images/") && !file.includes("/icon/") && !images.has(file)) images.set(file, tidy($(element).attr("alt") ?? ""));
  });

  let rating: number | null = null;
  let reviews = 0;
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      const data = JSON.parse($(element).text()) as { aggregateRating?: { ratingValue?: number; ratingCount?: number } };
      if (!data.aggregateRating) return;
      rating = Number(data.aggregateRating.ratingValue) || null;
      reviews = Number(data.aggregateRating.ratingCount) || 0;
    } catch {
      // Other structured data on the page is of no interest here.
    }
  });

  return {
    name,
    subtitle: tidy(tidy($("title").text()).replace(/\s*\|\s*Shopify App Store$/, "").replace(name, "").replace(/^\s*[-–\u2014]\s*/, "")),
    introduction: tidy(about.find("h2").first().text()),
    details: tidy(about.find("p").first().text()),
    features: unique(about.find("ul").first().children("li").toArray().map((element) => tidy($(element).text()))),
    images: [...images].map(([file, alt]) => ({ file, alt })),
    hasVideo: $("#adp-details-section").find("video, iframe[src*='youtube'], iframe[src*='vimeo'], [data-video-id]").length > 0 || /youtube(-nocookie)?\.com\/embed\//.test($("#adp-details-section").html() ?? ""),
    hasDemoStore: $("a").toArray().some((element) => /demo store/i.test($(element).text())),
    languages: unique(tidy(languages.text()).split(/,\s*(?:and\s+)?|\s+and\s+/).map(tidy)),
    worksWith: unique(worksWith.find("li").toArray().map((element) => tidy($(element).text()))),
    categories: unique($("#adp-details-section a[href*='/categories/']").toArray().filter((element) => !/feature_handles/.test($(element).attr("href") ?? "")).map((element) => tidy($(element).text()))),
    plans: $("#adp-pricing [data-pricing-component-target='cardHeading']").toArray().map((element) => ({
      name: tidy($(element).find("[data-test-id='name']").first().text()),
      price: tidy($(element).find("h3").first().attr("aria-label") ?? $(element).find("h3").first().text()),
    })),
    hasTrial: /free trial/i.test(`${$("#adp-pricing").text()} ${$("#adp-hero").text()}`),
    links: texts("#adp-developer a"),
    rating,
    reviews,
  };
}
