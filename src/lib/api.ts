import type { App } from "@prisma/client";
import type { z } from "zod";
import { db } from "@/lib/db";
import { bearer, findKey } from "@/lib/keys";
import { hit } from "@/lib/rate-limit";
import { BodyTooLarge, readJson } from "@/lib/request";
import type { Answer } from "@/lib/tracking";

export const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

const UNAUTHORIZED = { "www-authenticate": 'Bearer realm="appcycle-lite"' };

export const issuesOf = (error: z.ZodError) => error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }));

type Tracked = { app: App; body: Record<string, unknown> } | { refused: Response };

/** Reads a tracking request and checks its key, which may also stand in the body as `api_key` or `apiKey`. */
export async function openTracking(request: Request, maxBytes = 64_000): Promise<Tracked> {
  let body: unknown;
  try {
    body = await readJson(request, maxBytes);
  } catch (error) {
    if (error instanceof BodyTooLarge) return { refused: answer(413, { error: `Body is too large. Send at most ${maxBytes} bytes. Nothing was stored.` }) };
    throw error;
  }
  const fields = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const inBody = fields?.api_key ?? fields?.apiKey;
  const key = await findKey("TRACKING", bearer(request.headers) ?? (typeof inBody === "string" ? inBody : null));
  if (!key) return { refused: answer(401, { error: "Unauthorized. Send a tracking key from Settings." }, UNAUTHORIZED) };
  if (!fields) return { refused: answer(400, { error: "Invalid payload. Send a JSON object." }) };
  const app = await db.app.findUnique({ where: { id: 1 } });
  if (!app) return { refused: answer(503, { error: "This copy is not set up yet." }) };
  return { app, body: fields };
}

/** Forms and databases often send empty text or null for "unknown"; both count as left out here. */
export const withoutBlanks = (body: Record<string, unknown>, keepNull: string[] = []) =>
  Object.fromEntries(Object.entries(body).filter(([name, value]) => value !== "" && (value !== null || keepNull.includes(name))));

export function trackingRoute<Schema extends z.ZodType>(schema: Schema, record: (app: App, input: z.infer<Schema>) => Promise<Answer>) {
  return async (request: Request) => {
    const opened = await openTracking(request);
    if ("refused" in opened) return opened.refused;
    const input = schema.safeParse(withoutBlanks(opened.body, ["trialEndsAt"]));
    if (!input.success) return answer(400, { error: "Invalid payload", issues: issuesOf(input.error) });
    const { status, body } = await record(opened.app, input.data);
    const idempotencyKey = request.headers.get("idempotency-key");
    return answer(status, idempotencyKey ? { ...body, idempotencyKey } : body);
  };
}

export const READS_PER_MINUTE = 60;

/** Null when the request may read, otherwise the refusal to send. */
export async function refuseRead(request: Request) {
  const key = await findKey("READ", bearer(request.headers));
  if (!key) return answer(401, { error: "Unauthorized. Send a read key from Settings as a Bearer token." }, UNAUTHORIZED);
  const limit = hit(`read:${key.id}`, READS_PER_MINUTE, 60);
  return limit.allowed ? null : answer(429, { error: `Too many requests. A key may read ${READS_PER_MINUTE} times a minute.` }, { "retry-after": String(limit.retryAfter) });
}
