import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { authCredentials, profiles } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";

export async function makeUser(tag = "user") {
  const [p] = await db.insert(profiles).values({ email: `${tag}-${randomUUID()}@test.local` }).returning();
  await db.insert(authCredentials).values({ userId: p.id, passwordHash: await hashPassword("Password123!") });
  return p;
}

/** Deleting profiles cascades to every owned row. */
export async function cleanup(ids: string[]) {
  if (ids.length) await db.delete(profiles).where(inArray(profiles.id, ids));
}

export function withEnv(vars: Record<string, string | undefined>) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}
