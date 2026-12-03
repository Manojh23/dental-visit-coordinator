import { createClient } from "@supabase/supabase-js";
import type { H3Event } from "h3";
import { createError, getHeader } from "h3";
import { demoDb, asUser, demoUsers } from "./local-db";
import type { Snapshot } from "../../shared/domain";
const tables = {
  visits: "visits",
  slots: "slots",
  holds: "slot_holds",
  drafts: "task_drafts",
  tasks: "tasks",
  audit: "audit_events",
} as const;
export function repository(event: H3Event) {
  const config = useRuntimeConfig(event);
  if (config.dataMode === "demo") {
    const persona = getHeader(event, "x-demo-user") || "staff";
    const uid = demoUsers[persona];
    if (!uid)
      throw createError({
        statusCode: 401,
        statusMessage: "Unknown demo session",
      });
    return {
      async snapshot() {
        const db = await demoDb();
        return asUser(db, uid, async (tx) => {
          const result: any = {
            mode: "Synthetic local demo",
            role: persona === "staff" ? "staff" : "patient",
          };
          for (const [key, table] of Object.entries(tables))
            result[key] = (
              await tx.query(`select * from public.${table}`)
            ).rows;
          return result as Snapshot;
        });
      },
      async action(args: Record<string, unknown>) {
        const db = await demoDb();
        return asUser(
          db,
          uid,
          async (tx) =>
            (
              await tx.query(
                "select public.apply_visit_action($1,$2,$3,$4,$5,$6) as result",
                [
                  args.p_visit,
                  args.p_action,
                  args.p_version,
                  args.p_slot,
                  args.p_key,
                  args.p_draft ?? null,
                ],
              )
            ).rows[0].result,
        );
      },
    };
  }
  if (
    config.dataMode !== "supabase" ||
    !config.supabaseUrl ||
    !config.supabaseAnonKey
  )
    throw createError({
      statusCode: 503,
      statusMessage: "Configure Supabase mode",
    });
  const authorization = getHeader(event, "authorization");
  if (!authorization?.startsWith("Bearer "))
    throw createError({
      statusCode: 401,
      statusMessage: "Sign in with Supabase first",
    });
  // Caller JWT + publishable/anon key, never a service-role key. RLS remains active.
  const client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    async snapshot() {
      const result: any = { mode: "Supabase", role: "patient" };
      for (const [key, table] of Object.entries(tables)) {
        const { data, error } = await client.from(table).select("*");
        if (error)
          throw createError({
            statusCode: 400,
            statusMessage: "Database read failed",
          });
        result[key] = data;
      }
      const { data, error } = await client
        .from("clinic_members")
        .select("role");
      if (error)
        throw createError({
          statusCode: 403,
          statusMessage: "Membership lookup failed",
        });
      if (data?.length) result.role = "staff";
      return result as Snapshot;
    },
    async action(args: Record<string, unknown>) {
      const { data, error } = await client.rpc("apply_visit_action", args);
      if (error)
        throw createError({ statusCode: 409, statusMessage: error.message });
      return data;
    },
  };
}
