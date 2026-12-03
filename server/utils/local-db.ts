import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const authSql = `create role authenticated; create role anon; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to authenticated;grant execute on function auth.uid() to authenticated;`;
export async function createDemoDb(path?: string) {
  const db = new PGlite(path);
  const table = await db.query<{ exists: boolean }>(
    `select exists(select 1 from pg_tables where schemaname='public' and tablename='visits')`,
  );
  if (!table.rows[0]?.exists) {
    await db.exec(authSql);
    await db.exec(
      await readFile(resolve("supabase/migrations/001_visits.sql"), "utf8"),
    );
    await db.exec(await readFile(resolve("supabase/seed.sql"), "utf8"));
  }
  return db;
}
let singleton: Promise<PGlite> | undefined;
export function demoDb() {
  return (singleton ??= createDemoDb(resolve(".data")));
}
export async function asUser<T>(
  db: PGlite,
  user: string,
  work: (tx: any) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user,
    ]);
    return work(tx);
  });
}
export const demoUsers: Record<string, string> = {
  staff: "00000000-0000-4000-8000-000000000001",
  alex: "00000000-0000-4000-8000-000000000002",
  sam: "00000000-0000-4000-8000-000000000003",
};
