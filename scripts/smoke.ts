import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3000";
const get = async (user = "staff") => {
  const r = await fetch(base + "/api/snapshot", {
    headers: { "x-demo-user": user },
  });
  assert.equal(r.status, 200);
  return r.json() as Promise<any>;
};
const staff = await get();
assert.equal(staff.visits.length, 3);
const patient = await get("alex");
assert.equal(patient.visits.length, 1);
assert.equal(patient.slots.length, 0);
const visit = staff.visits[0];
const response = await fetch(`${base}/api/visits/${visit.id}/draft`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ version: visit.version, key: crypto.randomUUID() }),
});
assert.equal(response.status, 200);
assert.ok(
  ["template", "gemini", "template-fallback"].includes(
    ((await response.json()) as any).mode,
  ),
);
const page = await fetch(base);
assert.equal(page.status, 200);
assert.match(await page.text(), /Make the next visit/);
console.log(
  "HTTP smoke passed: staff queue, patient isolation, task drafting, rendered page.",
);
