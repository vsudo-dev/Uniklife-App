/**
 * Automation executor — runs the canvas graphs against the event bus.
 *
 * Lives inside integrations-dispatch, not beside it, for one reason: that
 * function marks each domain_event `processed_at` after its pass. A second
 * consumer reading `processed_at is null` would race it — whichever ran first
 * would swallow the event and the other would never see it. One consumer, one
 * cursor. This module is called from dispatch's per-event loop, before the
 * mark, with the same envelope the webhooks get.
 *
 * WHAT A RUN IS
 *
 * One `automation_runs` row per (automation, event). Every node the walk
 * touches appends a step, so afterwards an admin can tell "it did not fire"
 * from "it fired and the condition was false" from "the action failed" — three
 * outcomes that look identical from the outside and are the whole reason a
 * run log exists.
 *
 * Status: `success` when at least one action ran and none failed; `skipped`
 * when the walk ended without reaching an action (a condition routed to a dead
 * end — not an error, the rule simply did not apply); `failed` when an action
 * threw. A failed action stops the walk; the step that failed says why.
 */

// deno-lint-ignore no-explicit-any
type Sb = any;

type GraphNode = {
  id: string;
  type: "trigger" | "condition" | "action";
  config: Record<string, string>;
};
type GraphEdge = { from: string; to: string; branch?: "true" | "false" | null };
type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

export type Automation = {
  id: string;
  name: string;
  trigger_topic: string;
  graph: Graph;
};

type Envelope = {
  id: string;
  type: string;
  created_at: string;
  aggregate: { type: unknown; id: unknown };
  data: Record<string, unknown>;
};

type Step = { node: string; kind: string; result: string; detail?: string };

/**
 * The connector runner is passed in rather than imported. Importing it would
 * pull index.ts — the entry module with Deno.serve at top level — back into
 * this file, a circular import that happens to work and reads as a mistake.
 */
export type ConnectorRunner = (
  sb: Sb,
  conn: Record<string, unknown>,
  topic: string,
  envelope: Record<string, unknown>,
) => Promise<void>;

/** Walks can be wired into loops from the canvas; this is the ceiling. */
const MAX_STEPS = 50;

/* ---- Entry ---------------------------------------------------------------- */

/** Group enabled automations by topic once per drain, not once per event. */
export function indexAutomations(rows: Automation[]): Map<string, Automation[]> {
  const byTopic = new Map<string, Automation[]>();
  for (const a of rows) {
    const list = byTopic.get(a.trigger_topic) ?? [];
    list.push(a);
    byTopic.set(a.trigger_topic, list);
  }
  return byTopic;
}

export async function runAutomationsForEvent(
  sb: Sb,
  automations: Automation[],
  event: { id: string; actor_id?: string | null },
  envelope: Envelope,
  runConnector: ConnectorRunner,
): Promise<number> {
  let ran = 0;
  for (const auto of automations) {
    // Each automation is isolated: one throwing must not stop the others, and
    // must not stop dispatch from marking the event processed.
    await runOne(sb, auto, event, envelope, runConnector).catch(() => {});
    ran++;
  }
  return ran;
}

/* ---- One automation, one event -------------------------------------------- */

async function runOne(
  sb: Sb,
  auto: Automation,
  event: { id: string; actor_id?: string | null },
  envelope: Envelope,
  runConnector: ConnectorRunner,
): Promise<void> {
  const { data: runRow } = await sb
    .from("automation_runs")
    .insert({ automation_id: auto.id, event_id: event.id, status: "running" })
    .select("id")
    .single();
  const runId = runRow?.id as string | undefined;

  const steps: Step[] = [];
  let status: "success" | "failed" | "skipped" = "skipped";
  let error: string | null = null;

  try {
    const nodes = new Map((auto.graph?.nodes ?? []).map((n) => [n.id, n]));
    const edgesFrom = (id: string) => (auto.graph?.edges ?? []).filter((e) => e.from === id);

    let current = nodes.get("trigger");
    let actionsRun = 0;
    const visited = new Set<string>();

    for (let i = 0; current && i < MAX_STEPS; i++) {
      if (visited.has(current.id)) {
        steps.push({ node: current.id, kind: current.type, result: "loop", detail: "already visited; stopping" });
        break;
      }
      visited.add(current.id);

      let branch: "true" | "false" | null = null;

      if (current.type === "trigger") {
        steps.push({ node: current.id, kind: "trigger", result: "fired", detail: envelope.type });
      } else if (current.type === "condition") {
        const outcome = evaluate(current.config, envelope.data);
        branch = outcome ? "true" : "false";
        steps.push({
          node: current.id,
          kind: "condition",
          result: branch,
          detail: `${current.config.field} ${current.config.op} ${current.config.value ?? ""}`,
        });
      } else if (current.type === "action") {
        const detail = await act(sb, current.config, event, envelope, runConnector);
        actionsRun++;
        steps.push({ node: current.id, kind: "action", result: "done", detail });
      }

      const next = edgesFrom(current.id).find((e) => (e.branch ?? null) === branch);
      current = next ? nodes.get(next.to) : undefined;
    }

    status = actionsRun > 0 ? "success" : "skipped";
  } catch (e) {
    status = "failed";
    error = e instanceof Error ? e.message : String(e);
    steps.push({ node: "-", kind: "error", result: "failed", detail: error });
  }

  if (runId) {
    await sb
      .from("automation_runs")
      .update({ status, steps, error, finished_at: new Date().toISOString() })
      .eq("id", runId);
  }
}

/* ---- Conditions ----------------------------------------------------------- */

function getPath(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .filter(Boolean)
    .reduce<unknown>((cur, key) => (cur && typeof cur === "object" ? (cur as Record<string, unknown>)[key] : undefined), obj);
}

function evaluate(config: Record<string, string>, data: Record<string, unknown>): boolean {
  const actual = getPath(data, config.field ?? "");
  const op = config.op ?? "eq";
  const expected = config.value ?? "";

  if (op === "exists") return actual !== undefined && actual !== null && actual !== "";

  // Compare as numbers when both sides read as numbers, so "budget gt 100000"
  // works on a payload that stores budget as a string. Otherwise compare text,
  // case-insensitively — an admin typing "Hyderabad" should match "hyderabad".
  const an = Number(actual);
  const en = Number(expected);
  const numeric = actual !== "" && expected !== "" && !Number.isNaN(an) && !Number.isNaN(en);
  const as = String(actual ?? "").toLowerCase();
  const es = expected.toLowerCase();

  switch (op) {
    case "eq":
      return numeric ? an === en : as === es;
    case "neq":
      return numeric ? an !== en : as !== es;
    case "gt":
      return numeric ? an > en : as > es;
    case "lt":
      return numeric ? an < en : as < es;
    case "contains":
      return as.includes(es);
    default:
      return false;
  }
}

/* ---- Actions -------------------------------------------------------------- */

/**
 * Each action returns a one-line detail for the step log and throws on
 * failure. Throwing is deliberate: a failed action must fail the run visibly,
 * not log "done" and move on.
 */
async function act(
  sb: Sb,
  config: Record<string, string>,
  event: { id: string; actor_id?: string | null },
  envelope: Envelope,
  runConnector: ConnectorRunner,
): Promise<string> {
  const kind = config.action ?? "";
  const target = (config.target ?? "").trim();
  const fnBase = `${Deno.env.get("SUPABASE_URL")}/functions/v1`;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const fnHeaders = {
    "content-type": "application/json",
    authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
  };

  // The member this event is about: payload first, then whoever caused it.
  const subjectId =
    String(envelope.data.user_id ?? envelope.data.buyer_id ?? envelope.data.author_id ?? event.actor_id ?? "");

  switch (kind) {
    case "webhook": {
      // webhook_endpoints has no name column, so the target matches the URL.
      // Reusing webhook_deliveries means the delivery gets the same HMAC
      // signing and backoff retries as every other webhook — deliverDue picks
      // it up on this same dispatch pass.
      const { data: eps } = await sb
        .from("webhook_endpoints")
        .select("id, url")
        .eq("active", true)
        .ilike("url", `%${target}%`)
        .limit(1);
      const ep = eps?.[0];
      if (!ep) throw new Error(`no active webhook endpoint matching "${target}"`);
      await sb.from("webhook_deliveries").upsert(
        {
          endpoint_id: ep.id,
          event_id: event.id,
          topic: envelope.type,
          payload: envelope,
          status: "pending",
          next_attempt_at: new Date().toISOString(),
        },
        { onConflict: "endpoint_id,event_id", ignoreDuplicates: true },
      );
      return `queued to ${ep.url}`;
    }

    case "connector": {
      const { data: conns } = await sb
        .from("connectors")
        .select("*")
        .eq("enabled", true)
        .or(`name.ilike.%${target}%,kind.ilike.%${target}%`)
        .limit(1);
      const conn = conns?.[0];
      if (!conn) throw new Error(`no enabled connector matching "${target}"`);
      // Same fan-out path the connector would take on its own subscriptions.
      await runConnector(sb, conn, envelope.type, envelope);
      return `sent to ${conn.name ?? conn.kind}`;
    }

    case "notify": {
      // Target is a member's email; send-notification wants a user_id.
      const { data: who } = await sb.from("profiles").select("id").ilike("email", target).limit(1);
      const userId = who?.[0]?.id;
      if (!userId) throw new Error(`no member with email "${target}"`);
      const res = await fetch(`${fnBase}/send-notification`, {
        method: "POST",
        headers: fnHeaders,
        body: JSON.stringify({
          user_id: userId,
          type: "system",
          title: `Automation: ${envelope.type}`,
          body: summarise(envelope),
        }),
      });
      if (!res.ok) throw new Error(`send-notification → ${res.status}`);
      return `notified ${target}`;
    }

    case "email": {
      // Least-verified action: comm-gateway's auth contract was not exercised
      // here. The run log records the exact status, so a wrong contract shows
      // up as a failed run with the HTTP code, not as silence.
      const res = await fetch(`${fnBase}/comm-gateway`, {
        method: "POST",
        headers: fnHeaders,
        body: JSON.stringify({ to: target, template_id: config.template ?? null, data: envelope.data }),
      });
      if (!res.ok) throw new Error(`comm-gateway → ${res.status}`);
      return `emailed ${target}`;
    }

    case "tag": {
      if (!subjectId) throw new Error("event has no member to tag");
      if (!target) throw new Error("no flag name given");
      await sb
        .from("user_flags")
        .upsert({ user_id: subjectId, flag: target }, { onConflict: "user_id,flag", ignoreDuplicates: true });
      return `tagged ${subjectId} with ${target}`;
    }

    default:
      throw new Error(`unknown action "${kind}"`);
  }
}

function summarise(envelope: Envelope): string {
  const d = envelope.data;
  const title = d.title ?? d.name ?? d.text;
  return title ? `${envelope.type}: ${String(title).slice(0, 120)}` : envelope.type;
}
