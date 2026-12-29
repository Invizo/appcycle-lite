import { NextResponse } from "next/server";
import { readUnsubscribeToken, unsubscribe, unsubscribePage } from "@/lib/emails";

type Context = { params: Promise<{ token: string }> };

/** One-click unsubscribe (RFC 8058). Mail programs post here without a sign-in or cookies. */
export async function POST(_request: Request, { params }: Context) {
  const hash = readUnsubscribeToken((await params).token);
  if (!hash) return Response.json({ error: "This link is not valid." }, { status: 404 });
  await unsubscribe(hash);
  return Response.json({ ok: true });
}

export const GET = async (_request: Request, { params }: Context) => NextResponse.redirect(unsubscribePage((await params).token), 302);
