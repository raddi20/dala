import type { Prisma } from "@prisma/client";

/** Serializes account deletion with writes of unlinked per-user email records on Postgres.
 * SQLite serializes writes itself. */
export async function lockAccount(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  if (/^postgres(ql)?:/i.test(process.env.DATABASE_URL ?? "")) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  }
}
