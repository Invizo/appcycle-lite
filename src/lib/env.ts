import { z } from "zod";

const optional = z.string().trim().transform((value) => value || undefined).optional();

const schema = z.object({
  APP_URL: z.url({ protocol: /^https?$/, error: "must be the address people open, like https://apps.example.com" }).transform((value) => value.replace(/\/+$/, "")),
  APP_SECRET: z.string({ error: "is missing" }).min(32, "needs at least 32 characters"),
  SETUP_CODE: z.string({ error: "is missing" }).min(8, "needs at least 8 characters"),
  DATABASE_URL: z.string({ error: "is missing" }).min(1, "is missing"),
  SMTP_URL: optional,
  MAIL_FROM: optional,
  MAIL_REPLY_TO: optional,
  SOURCE_CODE_URL: optional,
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `  ${issue.path.join(".")} ${issue.message}`);
  throw new Error(`These settings need a look (.env.example explains each one):\n${problems.join("\n")}`);
}

let cached: Env | undefined;

/** The settings of this copy. Throws with a list of what is wrong. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
