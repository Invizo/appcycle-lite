import { Prisma, PrismaClient } from "@prisma/client";

const holder = globalThis as unknown as { appcycleDb?: PrismaClient };

export const db = (holder.appcycleDb ??= new PrismaClient());

export type Tx = Prisma.TransactionClient;

export const isUniqueConflict = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Waits for other transactions that hold the same name, so two requests cannot both pass a check. */
export async function lock(tx: Tx, name: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${name}))`;
}
