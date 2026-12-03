import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDemoDb, asUser, demoUsers } from "../server/utils/local-db";
import { findings, eligible, type Visit } from "../shared/domain";
import { generateDraft, verifyDraft } from "../server/utils/task-draft";
const alex = "20000000-0000-4000-8000-000000000001";
const jordan = "20000000-0000-4000-8000-000000000003";
const slot = "30000000-0000-4000-8000-000000000001";
const call = (
  tx: any,
  id: string,
  action: string,
  version: number,
  s: string | null = null,
  key = randomUUID(),
  draft: unknown = null,
): Promise<any> =>
  tx
    .query("select public.apply_visit_action($1,$2,$3,$4,$5,$6) as result", [
      id,
      action,
      version,
      s,
      key,
      draft,
    ])
    .then((r: any) => r.rows[0].result);

test("patient RLS hides other visits, rejects staff actions and direct writes", async () => {
  const db = await createDemoDb();
  try {
    const rows = await asUser(
      db,
      demoUsers.alex!,
      async (tx) => (await tx.query("select * from public.visits")).rows,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, alex);
    await assert.rejects(
      () => asUser(db, demoUsers.alex!, (tx) => call(tx, alex, "insurance", 1)),
      /staff permission/,
    );
    await assert.rejects(
      () =>
        asUser(db, demoUsers.alex!, (tx) =>
          tx.exec("update public.visits set insurance_verified=true"),
        ),
      /permission denied/,
    );
    assert.equal(
      (
        await asUser(
          db,
          "00000000-0000-4000-8000-000000000099",
          async (tx) => (await tx.query("select * from public.visits")).rows,
        )
      ).length,
      0,
    );
  } finally {
    await db.close();
  }
});

test("booking enforces readiness, exclusive holds, idempotency and revisions", async () => {
  const db = await createDemoDb();
  try {
    const key = randomUUID();
    const result = await asUser(db, demoUsers.staff!, (tx) =>
      call(tx, alex, "hold", 1, slot, key),
    );
    assert.equal(result.version, 2);
    assert.deepEqual(
      await asUser(db, demoUsers.staff!, (tx) =>
        call(tx, alex, "hold", 1, slot, key),
      ),
      result,
    );
    await assert.rejects(
      () =>
        asUser(db, demoUsers.staff!, (tx) => call(tx, jordan, "hold", 1, slot)),
      /held by another/,
    );
    await assert.rejects(
      () => asUser(db, demoUsers.staff!, (tx) => call(tx, alex, "confirm", 2)),
      /preparation incomplete/,
    );
    await asUser(db, demoUsers.alex!, (tx) => call(tx, alex, "forms", 2));
    await assert.rejects(
      () =>
        asUser(db, demoUsers.staff!, (tx) => call(tx, alex, "insurance", 2)),
      /stale visit/,
    );
    await asUser(db, demoUsers.staff!, (tx) => call(tx, alex, "insurance", 3));
    await asUser(db, demoUsers.staff!, (tx) => call(tx, alex, "confirm", 4));
    await assert.rejects(
      () =>
        asUser(db, demoUsers.staff!, (tx) => call(tx, jordan, "hold", 1, slot)),
      /already booked/,
    );
    const own = await asUser(
      db,
      demoUsers.alex!,
      async (tx) => (await tx.query("select * from public.slots")).rows,
    );
    assert.equal(own.length, 1);
    assert.equal(own[0].booked_visit_id, alex);
  } finally {
    await db.close();
  }
});

test("task drafts require current evidence and explicit staff approval", async () => {
  const db = await createDemoDb();
  try {
    const proposal = [
      { code: "forms", title: "Complete the intake form" },
      { code: "insurance", title: "Review insurance information" },
    ];
    await asUser(db, demoUsers.staff!, (tx) =>
      call(tx, alex, "save_draft", 1, null, randomUUID(), proposal),
    );
    assert.equal((await db.query("select * from public.tasks")).rows.length, 0);
    await asUser(db, demoUsers.alex!, (tx) => call(tx, alex, "forms", 1));
    await assert.rejects(
      () =>
        asUser(db, demoUsers.staff!, (tx) =>
          call(tx, alex, "approve_draft", 2),
        ),
      /stale/,
    );
    await asUser(db, demoUsers.staff!, (tx) =>
      call(tx, alex, "save_draft", 2, null, randomUUID(), [proposal[1]]),
    );
    await asUser(db, demoUsers.staff!, (tx) =>
      call(tx, alex, "approve_draft", 2),
    );
    assert.equal((await db.query("select * from public.tasks")).rows.length, 1);
  } finally {
    await db.close();
  }
});

test("slot filtering excludes incompatible roles, lengths, and active holds", () => {
  const v = {
    required_role: "hygienist",
    duration_min: 45,
    preferred_from: "2027-02-01",
    preferred_to: "2027-02-05",
    appointment_id: null,
  } as Visit;
  const s = {
    id: "slot",
    provider_role: "dentist",
    duration_min: 60,
    starts_at: "2027-02-02",
    booked_visit_id: null,
    chair: "A",
  };
  assert.equal(eligible(v, s, []), false);
  s.provider_role = "hygienist";
  assert.equal(eligible(v, s, []), true);
  assert.equal(
    eligible(
      v,
      s,
      [{ slot_id: "slot", visit_id: "another", expires_at: "2027-02-03" }],
      Date.parse("2027-02-02"),
    ),
    false,
  );
});

test("Gemini adapter validates evidence and falls back on fabricated codes", async () => {
  const evidence = [{ code: "forms", title: "Complete the intake form" }];
  const fake: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    { code: "forms", title: "Please complete the intake form" },
                  ]),
                },
              ],
            },
          },
        ],
      }),
      { status: 200 },
    );
  assert.equal(
    (await generateDraft(evidence, "test-key", "configured-model", fake)).mode,
    "gemini",
  );
  assert.throws(
    () => verifyDraft([{ code: "contact", title: "Invented task" }], evidence),
    /evidence/,
  );
  const bad: typeof fetch = async () => new Response("{}", { status: 500 });
  assert.equal(
    (await generateDraft(evidence, "test-key", "configured-model", bad)).mode,
    "template-fallback",
  );
  assert.equal((await generateDraft(evidence, "", "")).mode, "template");
});
