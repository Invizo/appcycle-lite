import { z } from "zod";
import { checkPassword, hashPassword, randomToken, sameText, sha256 } from "@/lib/crypto";
import { addMs, DAY } from "@/lib/dates";
import { db, lock } from "@/lib/db";
import { env } from "@/lib/env";
import { clearLimit, hit } from "@/lib/rate-limit";

const SESSION_DAYS = 30;
const ATTEMPTS = { perEmail: 10, perAddress: 30, seconds: 15 * 60 };

/** Accepts the listing's web address as well as its last part. */
export function listingHandle(input: string) {
  const handle = input.trim().toLowerCase().replace(/^(https?:\/\/)?apps\.shopify\.com\//, "").replace(/[/?#].*$/, "");
  return /^[a-z0-9][a-z0-9-]*$/.test(handle) ? handle : null;
}

export const passwordField = z.string().min(10, "Use at least 10 characters.").max(200, "Use at most 200 characters.");
export const emailField = z.email("Enter a full email address.").max(320).toLowerCase();
export const handleField = z.string().transform((value, context) => {
  const handle = listingHandle(value);
  if (!handle) context.addIssue({ code: "custom", message: "Paste the address of your listing, like https://apps.shopify.com/your-app." });
  return handle ?? "";
});

export const setupSchema = z.object({
  code: z.string().trim(),
  email: emailField,
  password: passwordField,
  appName: z.string().trim().min(1, "Enter your app's name.").max(100),
  listing: handleField,
});

export const isSetUp = async () => (await db.owner.count()) > 0;

export type SetupResult = { ownerId: string } | { problem: "code" | "closed" | "limit" };

export async function setUp(input: z.infer<typeof setupSchema>, address: string | null): Promise<SetupResult> {
  if (!hit(`setup:${address}`, ATTEMPTS.perAddress, ATTEMPTS.seconds).allowed) return { problem: "limit" };
  if (!sameText(input.code, env().SETUP_CODE)) return { problem: "code" };
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    await lock(tx, "setup");
    if (await tx.owner.count()) return { problem: "closed" as const };
    const app = { name: input.appName, listingHandle: input.listing, slug: input.listing };
    await tx.app.upsert({ where: { id: 1 }, create: { id: 1, ...app }, update: app });
    const owner = await tx.owner.create({ data: { email: input.email, passwordHash } });
    return { ownerId: owner.id };
  });
}

/** Takes as long to check as a real one, so the time does not tell whether an address exists. */
let decoy: Promise<string> | undefined;

export async function signIn(email: string, password: string, address: string | null): Promise<{ ownerId: string } | { problem: "wrong" | "limit" }> {
  const key = `sign-in:${email}`;
  const allowed = [hit(key, ATTEMPTS.perEmail, ATTEMPTS.seconds), hit(`sign-in-from:${address}`, ATTEMPTS.perAddress, ATTEMPTS.seconds)].every((result) => result.allowed);
  if (!allowed) return { problem: "limit" };
  const owner = await db.owner.findUnique({ where: { email } });
  const matches = await checkPassword(password, owner?.passwordHash ?? (await (decoy ??= hashPassword(randomToken()))));
  if (!owner || !matches) return { problem: "wrong" };
  clearLimit(key);
  return { ownerId: owner.id };
}

export async function startSession(ownerId: string, now = new Date()) {
  const token = randomToken();
  const expiresAt = addMs(now, SESSION_DAYS * DAY);
  await db.session.create({ data: { tokenHash: sha256(token), ownerId, expiresAt } });
  return { token, expiresAt };
}

export async function ownerOf(token: string | undefined, now = new Date()) {
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: sha256(token) }, select: { expiresAt: true, owner: { select: { id: true, email: true } } } });
  return session && session.expiresAt > now ? session.owner : null;
}

export const endSession = (token: string) => db.session.deleteMany({ where: { tokenHash: sha256(token) } });

/** Ends every session except the one that made the change. */
export async function changePassword(ownerId: string, current: string, next: string, keepToken: string | undefined) {
  const owner = await db.owner.findUniqueOrThrow({ where: { id: ownerId } });
  if (!hit(`password:${ownerId}`, ATTEMPTS.perEmail, ATTEMPTS.seconds).allowed) return "limit" as const;
  if (!(await checkPassword(current, owner.passwordHash))) return "wrong" as const;
  await db.owner.update({ where: { id: ownerId }, data: { passwordHash: await hashPassword(next) } });
  await db.session.deleteMany({ where: { ownerId, ...(keepToken ? { tokenHash: { not: sha256(keepToken) } } : {}) } });
  return "changed" as const;
}
