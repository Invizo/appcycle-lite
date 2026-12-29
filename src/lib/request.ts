/** The first address of an X-Forwarded-For value, without the IPv4-in-IPv6 prefix. */
export function firstAddress(value: string | null | undefined) {
  const first = value?.split(",")[0]?.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  return first || null;
}

/** The proxy in front has to set these itself; see docs/install.md. */
export function visitorAddress(headers: Headers) {
  return firstAddress(headers.get("x-forwarded-for")) ?? firstAddress(headers.get("x-real-ip"));
}

export class BodyTooLarge extends Error {}

/** Reads a JSON body, but stops as soon as it is larger than `maxBytes`. Null when it is not JSON. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw new BodyTooLarge();
  if (!request.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new BodyTooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}
