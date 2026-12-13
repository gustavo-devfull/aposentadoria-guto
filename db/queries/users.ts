import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";

/** O e-mail já tem cadastro? Só usuários cadastrados podem entrar (não há cadastro pelo login). */
export async function isRegisteredEmail(email: string | null | undefined): Promise<boolean> {
  const e = email?.trim().toLowerCase();
  if (!e) return false;
  const [row] = await getDb().select({ id: users.id }).from(users).where(eq(sql`lower(${users.email})`, e)).limit(1);
  return row !== undefined;
}
