import type { ApiKey, KeyKind } from "@prisma/client";
import { randomToken, sha256 } from "@/lib/crypto";
import { MINUTE } from "@/lib/dates";
import { db } from "@/lib/db";

const PREFIX: Record<KeyKind, string> = { TRACKING: "acl_track_", READ: "acl_read_" };

/** Makes a key. The returned secret is not stored, so this is the only time it can be shown. */
export async function createKey(kind: KeyKind, label: string) {
  const secret = `${PREFIX[kind]}${randomToken()}`;
  const key = await db.apiKey.create({ data: { kind, label, prefix: secret.slice(0, PREFIX[kind].length + 4), hash: sha256(secret) } });
  return { key, secret };
}

/** The active key of this kind that belongs to the secret, or null. */
export async function findKey(kind: KeyKind, secret: string | null | undefined): Promise<ApiKey | null> {
  if (!secret?.startsWith(PREFIX[kind])) return null;
  const key = await db.apiKey.findUnique({ where: { hash: sha256(secret) } });
  if (!key || key.kind !== kind || key.revokedAt) return null;
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > MINUTE) {
    await db.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  }
  return key;
}

export function bearer(headers: Headers) {
  return headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
}
