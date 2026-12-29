import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { visitorAddress } from "@/lib/request";
import { addressHash } from "@/lib/tracking";

/** Programs that fetch a link to show a preview, and browsers that load it ahead, are not clicks. */
const isPreview = ({ method, headers }: Request) =>
  method === "HEAD" ||
  /bot|crawl|spider|preview|facebookexternalhit|slackbot|whatsapp/i.test(headers.get("user-agent") ?? "") ||
  /prefetch|prerender/.test(headers.get("sec-purpose") ?? headers.get("purpose") ?? "");

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const [app, partner] = await Promise.all([db.app.findUnique({ where: { id: 1 } }), db.partner.findUnique({ where: { code } })]);
  if (!app) return NextResponse.redirect(env().APP_URL, 302);
  if (partner && !partner.archivedAt && !isPreview(request)) {
    await db.click.create({ data: { partnerId: partner.id, ipHash: addressHash(visitorAddress(request.headers)) } });
  }
  return NextResponse.redirect(`https://apps.shopify.com/${app.listingHandle}`, { status: 302, headers: { "cache-control": "no-store" } });
}
