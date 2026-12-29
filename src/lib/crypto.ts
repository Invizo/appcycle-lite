import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** A hash only this copy can make, because it needs APP_SECRET. `purpose` keeps different uses apart. */
export const keyedHash = (purpose: string, value: string) =>
  createHmac("sha256", env().APP_SECRET).update(`${purpose}:${value}`).digest("hex");

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function sameText(a: string, b: string) {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

// OWASP's recommended scrypt cost: N = 2^17, r = 8, p = 1. tools/reset-password.mjs uses the same values.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key))),
  );

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}

export async function checkPassword(password: string, stored: string) {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
