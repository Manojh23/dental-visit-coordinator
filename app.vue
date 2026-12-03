<script setup lang="ts">
import { computed, ref } from "vue";
import { createClient } from "@supabase/supabase-js";
import { findings, eligible, type Snapshot, type Visit } from "#shared/domain";
const persona = ref("staff");
const token = ref("");
const loginUrl = ref("");
const loginKey = ref("");
const email = ref("");
const password = ref("");
const message = ref("");
const busy = ref(false);
const selected = ref("");
const headers = computed(() => {
  const h: Record<string, string> = {};
  if (token.value) h.authorization = `Bearer ${token.value}`;
  else h["x-demo-user"] = persona.value;
  return h;
});
const {
  data: snapshot,
  error,
  refresh,
  status,
} = await useFetch<Snapshot>("/api/snapshot", {
  headers,
  watch: [persona, token],
});
const visit = computed(
  () =>
    snapshot.value?.visits.find((v) => v.id === selected.value) ||
    snapshot.value?.visits[0],
);
const confirmedSlot = computed(() =>
  snapshot.value?.slots.find((s) => s.id === visit.value?.appointment_id),
);
const draft = computed(() =>
  snapshot.value?.drafts.find((d) => d.visit_id === visit.value?.id),
);
const tasks = computed(
  () =>
    snapshot.value?.tasks.filter((t) => t.visit_id === visit.value?.id) || [],
);
const hold = computed(() =>
  snapshot.value?.holds.find((h) => h.visit_id === visit.value?.id),
);
const candidates = computed(() =>
  visit.value
    ? snapshot.value?.slots.filter((s) =>
        eligible(visit.value!, s, snapshot.value?.holds || []),
      ) || []
    : [],
);
const events = computed(
  () =>
    snapshot.value?.audit
      .filter((a) => a.visit_id === visit.value?.id)
      .slice(-5)
      .reverse() || [],
);
const prettyDate = (d: string) =>
  new Date(d).toLocaleString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }) + " UTC";
async function act(action: string, slot: string | null = null) {
  if (!visit.value) return;
  busy.value = true;
  message.value = "";
  try {
    await $fetch(`/api/visits/${visit.value.id}/action`, {
      method: "POST",
      headers: headers.value,
      body: {
        action,
        slot,
        version: visit.value.version,
        key: crypto.randomUUID(),
      },
    });
    await refresh();
    message.value = "Visit updated.";
  } catch (e: any) {
    message.value =
      e.data?.statusMessage || "Update failed. Refresh and retry.";
    await refresh();
  } finally {
    busy.value = false;
  }
}
async function createDraft() {
  if (!visit.value) return;
  busy.value = true;
  message.value = "";
  try {
    const result = await $fetch<{ mode: string }>(
      `/api/visits/${visit.value.id}/draft`,
      {
        method: "POST",
        headers: headers.value,
        body: { version: visit.value.version, key: crypto.randomUUID() },
      },
    );
    await refresh();
    message.value = `Draft ready for staff review · ${result.mode}`;
  } catch (e: any) {
    message.value = e.data?.statusMessage || "Draft failed";
  } finally {
    busy.value = false;
  }
}
async function signIn() {
  busy.value = true;
  try {
    const client = createClient(loginUrl.value, loginKey.value);
    const { data, error } = await client.auth.signInWithPassword({
      email: email.value,
      password: password.value,
    });
    if (error) throw error;
    token.value = data.session?.access_token || "";
    password.value = "";
    message.value = "Signed in. Session stays in memory.";
  } catch {
    message.value = "Could not sign in. Check your Supabase configuration.";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="shell">
    <header>
      <div class="brand">
        <span class="mark">d.</span>
        <div>
          Dental Visit Coordinator<small
            >Preparation, follow-up &amp; scheduling</small
          >
        </div>
      </div>
      <span class="demo">SYNTHETIC DATA ONLY</span>
    </header>
    <section class="intro">
      <div>
        <p class="eyebrow">ONE VISIT. FEWER LOOSE ENDS.</p>
        <h1>Make the next visit<br />easier to prepare for.</h1>
        <p>
          See what is missing, agree on the next step, and confirm a suitable
          appointment.
        </p>
      </div>
      <div class="session">
        <label
          >Demo view<select v-model="persona" :disabled="!!token">
            <option value="staff">Care coordinator</option>
            <option value="alex">Alex · patient</option>
            <option value="sam">Sam · patient</option>
          </select></label
        ><button class="quiet" @click="refresh()">Refresh queue</button
        ><small>{{ snapshot?.mode || "Connecting…" }}</small>
      </div>
    </section>
    <details class="login">
      <summary>Connect your own Supabase project</summary>
      <p>
        Use your configured project and a test Auth account. Do not enter real
        patient data.
      </p>
      <div class="login-grid">
        <input
          v-model="loginUrl"
          aria-label="Supabase URL"
          placeholder="Project URL"
        /><input
          v-model="loginKey"
          aria-label="Supabase publishable key"
          placeholder="Publishable / anon key"
        /><input
          v-model="email"
          aria-label="Email"
          placeholder="Test account email"
        /><input
          v-model="password"
          aria-label="Password"
          type="password"
          placeholder="Password"
        /><button :disabled="busy" @click="signIn">Sign in</button
        ><button
          v-if="token"
          class="quiet"
          @click="
            token = '';
            refresh();
          "
        >
          Sign out
        </button>
      </div>
    </details>
    <p v-if="error" role="alert" class="notice error">
      {{
        error.statusMessage ||
        "Cannot load visits. Check the configured data mode and sign-in."
      }}
    </p>
    <p v-if="message" role="status" class="notice">{{ message }}</p>
    <p v-if="status === 'pending'">Loading visits…</p>
    <main v-if="snapshot && visit">
      <aside>
        <div class="section-title">
          {{ snapshot.role === "staff" ? "VISIT QUEUE" : "YOUR VISITS"
          }}<span>{{ snapshot.visits.length }}</span>
        </div>
        <button
          v-for="v in snapshot.visits"
          :key="v.id"
          class="visit-tile"
          :class="{ active: v.id === visit.id }"
          @click="selected = v.id"
        >
          <span class="tile-top"
            ><strong>{{ v.alias }}</strong
            ><i :class="{ ready: !findings(v).length }">{{
              v.appointment_id
                ? "Scheduled"
                : findings(v).length
                  ? `${findings(v).length} to prepare`
                  : "Ready"
            }}</i></span
          ><span>{{ v.visit_kind }}</span
          ><small>{{ v.duration_min }} min · {{ v.required_role }}</small>
        </button>
        <p class="aside-note">
          Patient views show only their own visit. Staff access is scoped to
          clinic membership.
        </p>
      </aside>
      <article>
        <div class="visit-head">
          <div>
            <p class="eyebrow">VISIT PREPARATION</p>
            <h2>{{ visit.alias }}</h2>
            <p>{{ visit.visit_kind }} · {{ visit.duration_min }} minutes</p>
          </div>
          <span class="version">Revision {{ visit.version }}</span>
        </div>
        <p v-if="visit.appointment_id" class="approved">
          Confirmed appointment:
          {{
            confirmedSlot
              ? prettyDate(confirmedSlot.starts_at)
              : "Contact your coordinator for details"
          }}
        </p>
        <div class="preparation">
          <div
            v-for="item in [
              {
                key: 'forms',
                label: 'Intake form',
                done: visit.forms_complete,
              },
              {
                key: 'contact',
                label: 'Contact details',
                done: visit.contact_confirmed,
              },
              {
                key: 'insurance',
                label: 'Insurance review',
                done: visit.insurance_verified,
              },
            ]"
            :key="item.key"
            class="prep-row"
          >
            <span class="dot" :class="{ done: item.done }">{{
              item.done ? "✓" : "·"
            }}</span>
            <div>
              <strong>{{ item.label }}</strong
              ><small>{{ item.done ? "Complete" : "Needs attention" }}</small>
            </div>
            <button
              v-if="
                !item.done &&
                (item.key !== 'insurance' || snapshot.role === 'staff')
              "
              :disabled="busy"
              @click="act(item.key)"
            >
              {{ item.key === "insurance" ? "Mark reviewed" : "Mark complete" }}
            </button>
          </div>
        </div>
        <section v-if="snapshot.role === 'staff'" class="block">
          <div class="block-title">
            <div>
              <h3>Next-step drafts</h3>
              <p>
                Administrative suggestions. A coordinator approves every task.
              </p>
            </div>
            <button
              class="quiet"
              :disabled="busy || !findings(visit).length"
              @click="createDraft"
            >
              Draft tasks
            </button>
          </div>
          <ul v-if="draft" class="task-list">
            <li v-for="task in draft.body" :key="task.code">
              <b>{{ task.code }}</b
              >{{ task.title }}
            </li>
          </ul>
          <p v-else class="muted">
            Create a draft from the current preparation gaps.
          </p>
          <button
            v-if="draft && !draft.approved"
            :disabled="busy || draft.version !== visit.version"
            @click="act('approve_draft')"
          >
            {{
              draft.version === visit.version
                ? "Approve draft"
                : "Visit changed · regenerate draft"
            }}
          </button>
          <p v-if="tasks.length" class="approved">
            {{ tasks.length }} approved task(s) retained for follow-up.
          </p>
        </section>
        <section v-if="snapshot.role === 'staff'" class="block">
          <div class="block-title">
            <div>
              <h3>Find a suitable opening</h3>
              <p>
                Provider role, visit length, preferred dates, and active holds
                are checked.
              </p>
            </div>
          </div>
          <p v-if="visit.appointment_id" class="approved">
            Appointment confirmed. Its slot is no longer available to other
            visits.
          </p>
          <template v-else
            ><div v-if="hold" class="hold">
              <strong
                >Opening held until {{ prettyDate(hold.expires_at) }}</strong
              >
              <div>
                <button
                  :disabled="busy || !!findings(visit).length"
                  @click="act('confirm')"
                >
                  Confirm appointment</button
                ><button class="quiet" :disabled="busy" @click="act('release')">
                  Release hold
                </button>
              </div>
              <small v-if="findings(visit).length"
                >Complete the preparation items before confirmation.</small
              >
            </div>
            <div v-else class="slots">
              <div v-for="s in candidates" :key="s.id" class="slot">
                <div>
                  <strong>{{ prettyDate(s.starts_at) }}</strong
                  ><small
                    >{{ s.chair }} · {{ s.duration_min }} min ·
                    {{ s.provider_role }}</small
                  >
                </div>
                <button
                  class="quiet"
                  :disabled="busy"
                  @click="act('hold', s.id)"
                >
                  Hold 5 min
                </button>
              </div>
              <p v-if="!candidates.length" class="muted">
                No suitable openings for this request.
              </p>
            </div></template
          >
        </section>
        <section class="block">
          <h3>Visit history</h3>
          <p v-if="!events.length" class="muted">Updates will appear here.</p>
          <div v-for="(e, i) in events" :key="i" class="event">
            <span>{{ e.action.replaceAll("_", " ") }}</span
            ><small>{{ prettyDate(e.created_at) }}</small>
          </div>
        </section>
      </article>
    </main>
    <footer>
      Independent student project · Synthetic records · No clinical
      recommendations or real patient messaging
    </footer>
  </div>
</template>
