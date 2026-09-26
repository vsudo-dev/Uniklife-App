/**
 * Checks for the interrupted-create replay.
 *
 *   node frontend/scripts/pending-create-check.mjs
 *
 * This models the store's branch rather than importing it — store.ts pulls in
 * Supabase, haptics and the DOM, none of which exist here, and the thing worth
 * protecting is the DECISION, not the plumbing around it:
 *
 *   gated        → remember, do not open
 *   completed    → replay, carrying the prefill
 *   dismissed    → forget, so nothing appears unbidden later
 *
 * Written because the failure is silent. Losing a prefill throws nothing and
 * renders a perfectly good empty form; the member simply finds their sentence
 * gone and has to remember it. That is invisible from a bug report.
 */

let passed = 0;
const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) passed++;
  else failures.push(`${name}\n     expected ${JSON.stringify(expected)}\n     actual   ${JSON.stringify(actual)}`);
};

/** The store branch, isolated. */
function makeStore({ complete }) {
  const s = { pendingCreate: null, sheet: null, gateOpen: false, postGate: { complete } };

  const canPostNow = () => s.postGate.complete;

  s.openCreateSheet = (kind, opts = {}) => {
    if (kind !== "community" && !canPostNow()) {
      s.pendingCreate = { kind, prefill: opts.prefill };
      s.gateOpen = true;
      return;
    }
    s.sheet = { kind, prefill: opts.prefill };
  };

  /** What refreshPostGate does once the profile is finished. */
  s.refreshPostGate = (gate) => {
    s.postGate = gate;
    if (gate.complete && s.pendingCreate) {
      const pending = s.pendingCreate;
      s.pendingCreate = null;
      s.gateOpen = false;
      s.openCreateSheet(pending.kind, { prefill: pending.prefill });
    }
  };

  s.dismissProfileGate = () => {
    s.gateOpen = false;
    s.pendingCreate = null;
  };

  return s;
}

const PREFILL = { title: "cotton under 2 lakh in Hyderabad", city: "Hyderabad", budget: "₹2,00,000" };

/* ── Complete profile: straight through ────────────────────────────────── */
{
  const s = makeStore({ complete: true });
  s.openCreateSheet("requirement", { prefill: PREFILL });
  check("opens immediately when allowed", s.sheet?.prefill, PREFILL);
  check("nothing left pending", s.pendingCreate, null);
}

/* ── Incomplete profile: the case that was broken ──────────────────────── */
{
  const s = makeStore({ complete: false });
  s.openCreateSheet("requirement", { prefill: PREFILL });
  check("gated rather than opened", s.sheet, null);
  check("the gate is shown", s.gateOpen, true);
  /* The bug: this was dropped entirely, so completing the profile produced a
     blank form and the member had to retype their sentence. */
  check("the request is remembered", s.pendingCreate?.prefill, PREFILL);

  s.refreshPostGate({ complete: true });
  check("replayed once complete", s.sheet?.prefill, PREFILL);
  check("replayed as the same kind", s.sheet?.kind, "requirement");
  check("pending cleared after replay", s.pendingCreate, null);
  check("gate closed after replay", s.gateOpen, false);
}

/* ── Dismissed: forgotten on purpose ───────────────────────────────────── */
{
  const s = makeStore({ complete: false });
  s.openCreateSheet("requirement", { prefill: PREFILL });
  s.dismissProfileGate();
  check("dismissing forgets it", s.pendingCreate, null);

  /* Completing a profile days later must not raise a form holding a sentence
     nobody remembers typing. */
  s.refreshPostGate({ complete: true });
  check("nothing appears unbidden later", s.sheet, null);
}

/* ── A still-incomplete refresh must not replay ────────────────────────── */
{
  const s = makeStore({ complete: false });
  s.openCreateSheet("requirement", { prefill: PREFILL });
  s.refreshPostGate({ complete: false });
  check("no replay while still incomplete", s.sheet, null);
  check("but still remembered", s.pendingCreate?.prefill, PREFILL);
}

/* ── Communities are never gated ───────────────────────────────────────── */
{
  const s = makeStore({ complete: false });
  s.openCreateSheet("community");
  check("community opens without a profile", s.sheet?.kind, "community");
}

if (failures.length) {
  console.error(`\n${failures.length} failed, ${passed} passed\n`);
  for (const f of failures) console.error("  ✗ " + f + "\n");
  process.exit(1);
}
console.log(`pending-create: ${passed} checks passed`);
