import { after, beforeEach } from "node:test";
import type { KeyKind } from "@prisma/client";
import { eraseAll } from "@/lib/data-control";
import { addMs, MINUTE } from "@/lib/dates";
import { db } from "@/lib/db";
import { createKey } from "@/lib/keys";
import { addPartner } from "@/lib/partners";

export const APP = { id: 1, name: "Parcel Notes", listingHandle: "parcel-notes", slug: "parcel-notes" };

/** Every test starts with an app and nothing else. */
export function freshDatabase() {
  beforeEach(async () => {
    await eraseAll();
    await db.app.create({ data: APP });
  });
  after(() => db.$disconnect());
}

export const app = () => db.app.findUniqueOrThrow({ where: { id: 1 } });

export const secretOf = async (kind: KeyKind) => (await createKey(kind, "test")).secret;

export const post = (body: unknown, secret?: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3020/", { method: "POST", headers: { "content-type": "application/json", ...(secret ? { authorization: `Bearer ${secret}` } : {}), ...headers }, body: JSON.stringify(body) });

export const get = (path: string, secret?: string) => new Request(`http://localhost:3020${path}`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} });

let number = 0;
export async function partner(input: Partial<Parameters<typeof addPartner>[0]> = {}) {
  const code = input.code ?? `partner-${++number}`;
  const saved = await addPartner({ name: code, email: `${code}@example.com`, rate: 20, holdDays: 30, months: null, code, ...input });
  if ("problem" in saved) throw new Error(saved.problem);
  return saved.id;
}

export const click = (partnerId: string, at: Date) => db.click.create({ data: { partnerId, createdAt: addMs(at, -5 * MINUTE) } });
