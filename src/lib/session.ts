import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { endSession, isSetUp, ownerOf, startSession } from "@/lib/access";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { visitorAddress } from "@/lib/request";

const COOKIE = "appcycle_lite";

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;

export const currentOwner = cache(async () => ownerOf(await sessionToken()));

/** Every page and every action of the owner starts with this. */
export const requireOwner = cache(async () => {
  const owner = await currentOwner();
  if (owner) return owner;
  redirect((await isSetUp()) ? "/sign-in" : "/setup");
});

/** The owner together with the app this copy is for. */
export const requireApp = cache(async () => {
  const owner = await requireOwner();
  return { owner, app: await db.app.findUniqueOrThrow({ where: { id: 1 } }) };
});

export async function openSession(ownerId: string) {
  const { token, expiresAt } = await startSession(ownerId);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: env().APP_URL.startsWith("https:"), path: "/", expires: expiresAt });
}

export async function closeSession() {
  const token = await sessionToken();
  if (token) await endSession(token);
  (await cookies()).delete(COOKIE);
}

export const requestAddress = async () => visitorAddress(await headers());
