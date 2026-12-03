# Dental Visit Coordinator

A full-stack dental operations project built with **Nuxt 3, Vue, TypeScript, Supabase/PostgreSQL, and structured AI task drafting**. It connects patient preparation, staff follow-up, and appointment openings in one responsive workflow. This is an independent student project; the included people, appointments, and practice details are fictional.

## The workflow

- **Patient preparation:** Patients see their own visits and complete intake/contact preparation. Staff alone can mark insurance information reviewed. Every state change has a revision and audit event.
- **Coordinator queue:** Staff see clinic-scoped visits, preparation gaps, approved follow-up tasks, and recent updates.
- **Opening matching:** Filter appointment slots by provider role, duration, preferred window, and active holds. Acquire a five-minute hold before confirmation. The database checks the same constraints again and refuses a booking until preparation is complete.
- **Reliable transitions:** PostgreSQL row locks, unique constraints, request receipts, and optimistic revisions guard against double booking, duplicate retries, and stale edits. Confirmation, slot ownership, revision increment, and audit entry commit together.
- **AI-assisted task drafts:** A Gemini REST adapter rewrites administrative task titles from a small set of preparation-gap codes. It receives only generic administrative findings, not names or free-text patient notes. Zod and evidence-code checks reject missing, duplicate, or invented task references. Templates provide an offline/error fallback. Staff approval is required before tasks are recorded; a changed visit invalidates the draft.
- **Supabase integration:** Caller JWTs and the publishable/anon key reach the database through supabase-js. RLS separates patient records and clinic staff access. Privileged service-role credentials are not used by the API.

## Try the demo

Node.js 22+, npm.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Start as **Care coordinator**, draft tasks for Alex, and approve the draft. Switch to **Alex · patient**, complete the intake form, then return to the coordinator view to review insurance, hold a suitable opening, and confirm it. Revision checks make an old browser view refresh before overwriting newer data.

The local demo uses **PGlite (embedded PostgreSQL)** and applies the same SQL migration as the Supabase target. Its minimal `auth.uid()` shim and fixed fictional sessions emulate Supabase identity for local evaluation only. Data persists under `.data/`; remove that directory only when you intentionally want to reset the disposable demo. Do not expose the demo persona headers as real authentication.

## Connect Supabase

1. Create a development Supabase project and apply `supabase/migrations/001_visits.sql`.
2. Create test Auth users. Provision `clinic_members` through an administrator, and use those user IDs for the synthetic `visits.patient_id` rows. The seed SQL demonstrates the shape but its fixed UUIDs do not automatically create Auth users.
3. Set `NUXT_DATA_MODE=supabase`, `NUXT_SUPABASE_URL`, and `NUXT_SUPABASE_ANON_KEY`. Keep the latter a publishable/anon key, never a service-role key.
4. Use the app's **Connect your own Supabase project** panel with the same project and a test account. Its access token stays in memory. Refresh/re-authentication is manual in this prototype.

Tables allow authenticated reads through RLS. Direct mutation grants are revoked, including Supabase default grants. Writes go through `apply_visit_action`, which checks identity, clinic membership, expected revision, and operation-specific conditions. The security-definer functions set an empty search path and qualify database objects explicitly.

## Configure AI task drafting

Set server-only `NUXT_GEMINI_API_KEY` and `NUXT_GEMINI_MODEL` for a model enabled in your account. Without them the UI reports `template` mode. Provider errors or invalid evidence produce `template-fallback`. The adapter uses a 12-second timeout and structured JSON output. No live model calls or measured model-quality improvements are claimed; the provider contract is checked with simulated responses. A real deployment also needs bounded quotas/cost controls and review of allowed model providers.

## Development checks

```bash
npm test
npm run typecheck
npm run build
npm start
# another terminal, against a fresh demo database:
npm run demo:check
```

Focused checks execute the PostgreSQL migration and exercise patient isolation, mutation permissions, slot constraints, exclusive holds, idempotent retries, stale revisions, readiness gates, draft approval, and provider fallback. PGlite executes these checks; this is not evidence of a hosted Supabase Auth deployment or a multi-node concurrency load test. The HTTP smoke script checks the built app's queue, patient view, draft endpoint, and rendered page. GitHub Actions and Docker packaging are supplied.

## Scope

This is administrative workflow software, not a diagnostic tool or a clinically validated system. It sends no patient messages, checks no real insurance coverage, and processes no real patient data. There is no HIPAA-compliance claim. Production use would require reviewed authentication/session management, operational monitoring, migrations/backups, privacy controls, and validation with dental staff. The sample appointment inventory is pre-created and non-overlapping; adding an appointment editor would require provider/chair overlap constraints.

## Architecture

`app.vue` handles patient/staff views and typed requests; `shared/domain.ts` defines validation, readiness, and slot filtering; `server/api/` contains API boundaries; `server/utils/repository.ts` selects embedded-demo or Supabase access; `task-draft.ts` owns the provider boundary; `supabase/migrations/001_visits.sql` owns transactional state transitions, permissions, and audit records.

References: [Nuxt server routes](https://nuxt.com/docs/3.x/guide/directory-structure/server), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase functions](https://supabase.com/docs/guides/database/functions), [PGlite](https://pglite.dev/), [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output).
