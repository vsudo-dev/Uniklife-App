"use client";

/**
 * Automations — the workflow canvas.
 *
 * WHY THIS EXISTS
 *
 * Migration 0077 built three quarters of an automation platform and stopped:
 * a `domain_events` bus with topics and payloads, `connectors` for n8n and
 * email marketing, signed `webhook_endpoints` with a delivery log. What was
 * missing was the workflow itself. The only way to express "when an RFQ is
 * posted, if the budget is over ₹1,00,000, notify the sales team" was to point
 * a webhook at n8n and build it there — which puts the rules that run this
 * business outside the business.
 *
 * This is that missing piece: a canvas where a trigger, some conditions and
 * some actions are wired together, saved to `automations` (0149), and executed
 * against the existing bus.
 *
 * WHY A CANVAS RATHER THAN A FORM
 *
 * A linear form can express "when X, do Y". It cannot express a branch, and
 * branching is most of what automation is for — the interesting rules are the
 * ones that treat a ₹5,000 requirement differently from a ₹5,00,000 one. A
 * condition node here has two outgoing edges, true and false, and the shape of
 * the graph is the shape of the rule.
 *
 * The canvas is deliberately hand-rolled rather than pulled from a library.
 * React Flow and its peers are 100–200 KB for pan, zoom, drag and bezier edges,
 * all of which is a couple of hundred lines when the graph is this small — and
 * this admin already refuses runtime CDN dependencies elsewhere.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Zap, GitBranch, Send, Save } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

/* ---- The vocabulary ------------------------------------------------------ */

/**
 * Topics an automation can listen for.
 *
 * Taken from what `domain_events` actually carries rather than invented — an
 * automation on a topic nothing ever emits is a rule that silently never runs,
 * which is worse than no rule at all.
 */
const TRIGGER_TOPICS: { id: string; label: string; hint: string }[] = [
  { id: "user.created", label: "Member joins", hint: "Someone completes signup" },
  { id: "business.verified", label: "Business verified", hint: "A business passes verification" },
  { id: "rfq.created", label: "Requirement posted", hint: "A buyer posts a requirement" },
  { id: "quote.accepted", label: "Quote accepted", hint: "A buyer accepts a supplier's quote" },
  { id: "payment.succeeded", label: "Payment succeeded", hint: "A payment clears" },
  { id: "subscription.updated", label: "Plan changed", hint: "A member upgrades, renews or lapses" },
  { id: "post.created", label: "Post published", hint: "Anything posted to the feed" },
];

const ACTIONS: { id: string; label: string; hint: string }[] = [
  { id: "webhook", label: "Call a webhook", hint: "Queues a signed, retried delivery to an endpoint from API & Integrations — target is its URL, or part of it" },
  { id: "connector", label: "Send to a connector", hint: "Hand off to n8n or email marketing" },
  { id: "notify", label: "Notify a member", hint: "In-app notification — target is the member's email" },
  { id: "email", label: "Send an email", hint: "Through the comms gateway — target is the address" },
  { id: "tag", label: "Tag the member", hint: "Writes a flag onto the member the event is about — target is the flag name" },
];

const OPERATORS = [
  { id: "eq", label: "is" },
  { id: "neq", label: "is not" },
  { id: "gt", label: "is more than" },
  { id: "lt", label: "is less than" },
  { id: "contains", label: "contains" },
  { id: "exists", label: "is present" },
];

type NodeKind = "trigger" | "condition" | "action";

type GraphNode = {
  id: string;
  type: NodeKind;
  x: number;
  y: number;
  config: Record<string, string>;
};

type GraphEdge = { from: string; to: string; branch?: "true" | "false" | null };

type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

type Automation = {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger_topic: string;
  graph: Graph;
  updated_at?: string;
};

const NODE_W = 210;
const NODE_H = 78;

const emptyGraph = (topic: string): Graph => ({
  nodes: [{ id: "trigger", type: "trigger", x: 60, y: 140, config: { topic } }],
  edges: [],
});

/* ---- Screen -------------------------------------------------------------- */

export function AutomationsAdmin() {
  const [rows, setRows] = useState<Automation[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Automation | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("automations")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) toast(error.message, "danger");
    setRows((data as Automation[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(a: Automation, next: boolean) {
    if (!supabase) return;
    /* Optimistic: the switch is the whole interaction, and waiting a round trip
       to see it move makes it feel broken. */
    setRows((rs) => rs.map((r) => (r.id === a.id ? { ...r, enabled: next } : r)));
    const { error } = await supabase.from("automations").update({ enabled: next }).eq("id", a.id);
    if (error) {
      setRows((rs) => rs.map((r) => (r.id === a.id ? { ...r, enabled: !next } : r)));
      toast(error.message, "danger");
    }
  }

  async function remove(a: Automation) {
    if (!supabase) return;
    if (!confirm(`Delete "${a.name}"? Its run history goes with it.`)) return;
    const { error } = await supabase.from("automations").delete().eq("id", a.id);
    if (error) return toast(error.message, "danger");
    setRows((rs) => rs.filter((r) => r.id !== a.id));
    toast("Automation deleted", "success");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold text-ink">Automations</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            When something happens on the platform, check a condition and act on it.
          </p>
        </div>
        <button type="button" className={btn()} onClick={() => setCreating(true)}>
          <Plus className="size-4" /> New automation
        </button>
      </div>

      {loading ? (
        <p className="text-[13px] text-ink-3">Loading…</p>
      ) : rows.length === 0 ? (
        /* An empty state that says what the thing is for. The concept is not
           self-evident from a blank list. */
        <div className="rounded-2xl border border-line bg-card-2/40 p-6 text-center">
          <Zap className="mx-auto size-6 text-ink-3" />
          <p className="mt-2 text-[13.5px] font-semibold text-ink">No automations yet</p>
          <p className="mx-auto mt-1 max-w-md text-[12.5px] text-ink-2">
            An automation watches for something — a requirement posted, a payment
            cleared — and reacts. Start with a trigger, add a condition if the
            rule only applies sometimes, then say what should happen.
          </p>
          <button type="button" className={cn(btn(), "mt-4")} onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Create the first one
          </button>
        </div>
      ) : (
        <div className="grid gap-2.5">
          {rows.map((a) => {
            const topic = TRIGGER_TOPICS.find((t) => t.id === a.trigger_topic);
            const steps = (a.graph?.nodes ?? []).filter((n) => n.type !== "trigger").length;
            return (
              <div
                key={a.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-card p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[13.5px] font-bold text-ink">{a.name}</p>
                    {!a.enabled && (
                      <span className="rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-bold text-ink-3">
                        Off
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[12px] text-ink-2">
                    {topic?.label ?? a.trigger_topic} · {steps} step{steps === 1 ? "" : "s"}
                    {a.description ? ` · ${a.description}` : ""}
                  </p>
                </div>
                <Switch on={a.enabled} onToggle={() => void toggle(a, !a.enabled)} label={a.name} />
                <button type="button" className={btn("ghost", "sm")} onClick={() => setOpen(a)}>
                  Edit
                </button>
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => void remove(a)}
                  aria-label={`Delete ${a.name}`}
                >
                  <Trash2 className="size-4 text-danger" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {(open || creating) && (
        <AutomationEditor
          automation={open}
          onClose={() => {
            setOpen(null);
            setCreating(false);
          }}
          onSaved={() => {
            setOpen(null);
            setCreating(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

/* ---- Editor -------------------------------------------------------------- */

function AutomationEditor({
  automation,
  onClose,
  onSaved,
}: {
  automation: Automation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(automation?.name ?? "");
  const [topic, setTopic] = useState(automation?.trigger_topic ?? TRIGGER_TOPICS[0].id);
  const [graph, setGraph] = useState<Graph>(
    automation?.graph?.nodes?.length ? automation.graph : emptyGraph(automation?.trigger_topic ?? TRIGGER_TOPICS[0].id),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  /** Set while dragging from a port, so a second click completes the edge. */
  const [linking, setLinking] = useState<{ from: string; branch: "true" | "false" | null } | null>(null);

  const node = (id: string) => graph.nodes.find((n) => n.id === id);
  const selectedNode = selected ? node(selected) : null;

  /* ---- Graph edits ---- */

  const addNode = (type: NodeKind) => {
    const id = `${type}-${Date.now().toString(36)}`;
    /* Placed to the right of the rightmost node rather than at a fixed spot, so
       adding three in a row does not stack them on top of each other. */
    const rightmost = graph.nodes.reduce((m, n) => Math.max(m, n.x), 0);
    setGraph((g) => ({
      ...g,
      nodes: [
        ...g.nodes,
        {
          id,
          type,
          x: rightmost + NODE_W + 60,
          y: 140,
          config: type === "action" ? { action: ACTIONS[0].id } : { field: "", op: "eq", value: "" },
        },
      ],
    }));
    setSelected(id);
  };

  const removeNode = (id: string) => {
    if (id === "trigger") return; // the graph has no meaning without it
    setGraph((g) => ({
      nodes: g.nodes.filter((n) => n.id !== id),
      // Edges to a node that no longer exists would render as lines to nowhere.
      edges: g.edges.filter((e) => e.from !== id && e.to !== id),
    }));
    setSelected(null);
  };

  const setConfig = (id: string, patch: Record<string, string>) =>
    setGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) => (n.id === id ? { ...n, config: { ...n.config, ...patch } } : n)),
    }));

  const connect = (from: string, to: string, branch: "true" | "false" | null) => {
    if (from === to) return;
    setGraph((g) => {
      /* One edge per (source, branch): a condition's true arm going two places
         at once is ambiguous, and silently keeping both is how a canvas starts
         lying about what it will do. */
      const edges = g.edges.filter((e) => !(e.from === from && (e.branch ?? null) === branch));
      return { ...g, edges: [...edges, { from, to, branch }] };
    });
  };

  /* ---- Dragging ---- */

  useEffect(() => {
    const move = (e: MouseEvent) => {
      /*
        Snapshot the drag target BEFORE calling setGraph.

        setGraph takes an updater that React runs later, batched. Between this
        guard and that updater, mouseup can fire and null the ref — so an
        updater that reads `drag.current` throws "Cannot read properties of
        null" on the exact frame the button is released. It did. A local const
        captured here is immune to what happens to the ref afterwards.
      */
      const d = drag.current;
      if (!d || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const x = Math.max(0, e.clientX - rect.left - d.dx);
      const y = Math.max(0, e.clientY - rect.top - d.dy);
      setGraph((g) => ({
        ...g,
        nodes: g.nodes.map((n) => (n.id === d.id ? { ...n, x, y } : n)),
      }));
    };
    const up = () => (drag.current = null);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  /* ---- Save ---- */

  const problems = useMemo(() => {
    const out: string[] = [];
    const actions = graph.nodes.filter((n) => n.type === "action");
    if (!actions.length) out.push("No action — this automation would watch for the trigger and do nothing.");
    for (const a of actions) {
      const reachable = graph.edges.some((e) => e.to === a.id);
      if (!reachable) out.push(`"${labelFor(a)}" is not connected to anything, so it will never run.`);
    }
    for (const c of graph.nodes.filter((n) => n.type === "condition")) {
      if (!c.config.field) out.push("A condition has no field to check.");
    }
    if (!name.trim()) out.push("The automation needs a name.");
    return out;
  }, [graph, name]);

  async function save() {
    if (!supabase) return;
    setSaving(true);
    const payload = {
      name: name.trim(),
      trigger_topic: topic,
      graph: {
        ...graph,
        nodes: graph.nodes.map((n) => (n.id === "trigger" ? { ...n, config: { topic } } : n)),
      },
      updated_at: new Date().toISOString(),
    };
    const { error } = automation
      ? await supabase.from("automations").update(payload).eq("id", automation.id)
      : await supabase.from("automations").insert([{ ...payload, enabled: false }]);
    setSaving(false);
    if (error) return toast(error.message, "danger");
    /* Saved off, always. The list is where it gets switched on, after a look. */
    toast(automation ? "Automation saved" : "Automation created — switch it on when you're ready", "success");
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={automation ? "Edit automation" : "New automation"} size="xl">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">Name</span>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alert sales on large requirements"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">When this happens</span>
            <select
              className="input"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                setConfig("trigger", { topic: e.target.value });
              }}
            >
              {TRIGGER_TOPICS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* ---- Canvas ---- */}
        <div className="flex items-center gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={() => addNode("condition")}>
            <GitBranch className="size-3.5" /> Add condition
          </button>
          <button type="button" className={btn("ghost", "sm")} onClick={() => addNode("action")}>
            <Send className="size-3.5" /> Add action
          </button>
          {linking && (
            <span className="text-[11.5px] font-semibold text-brand">
              Click a node to connect{linking.branch ? ` the ${linking.branch} branch` : ""} · Esc to cancel
            </span>
          )}
        </div>

        <div
          ref={canvasRef}
          onKeyDown={(e) => e.key === "Escape" && setLinking(null)}
          tabIndex={-1}
          className="relative h-[420px] overflow-auto rounded-2xl border border-line bg-card-2/40"
          style={{
            backgroundImage: "radial-gradient(circle, rgb(15 23 42 / 0.09) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          {/* Edges under the nodes so a line never crosses a card's text. */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            {graph.edges.map((e, i) => {
              const a = node(e.from);
              const b = node(e.to);
              if (!a || !b) return null;
              const x1 = a.x + NODE_W;
              const y1 = a.y + NODE_H / 2;
              const x2 = b.x;
              const y2 = b.y + NODE_H / 2;
              const mid = (x1 + x2) / 2;
              return (
                <g key={i}>
                  <path
                    d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={
                      e.branch === "true" ? "#10b981" : e.branch === "false" ? "#94a3b8" : "#3159c8"
                    }
                    strokeWidth={2}
                  />
                  {e.branch && (
                    <text x={mid} y={(y1 + y2) / 2 - 6} textAnchor="middle" fontSize="10" fontWeight="700"
                      fill={e.branch === "true" ? "#10b981" : "#94a3b8"}>
                      {e.branch}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {graph.nodes.map((n) => (
            <CanvasNode
              key={n.id}
              node={n}
              topic={topic}
              selected={selected === n.id}
              linking={!!linking}
              onSelect={() => {
                if (linking) {
                  connect(linking.from, n.id, linking.branch);
                  setLinking(null);
                } else setSelected(n.id);
              }}
              onGrab={(dx, dy) => (drag.current = { id: n.id, dx, dy })}
              onLink={(branch) => setLinking({ from: n.id, branch })}
            />
          ))}
        </div>

        {/* ---- Inspector ---- */}
        {selectedNode && selectedNode.type !== "trigger" && (
          <div className="rounded-2xl border border-line bg-card p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12.5px] font-bold text-ink">
                {selectedNode.type === "condition" ? "Condition" : "Action"}
              </p>
              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => removeNode(selectedNode.id)}
              >
                <Trash2 className="size-3.5 text-danger" /> Remove
              </button>
            </div>

            {selectedNode.type === "condition" ? (
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  className="input"
                  placeholder="Field, e.g. budget"
                  value={selectedNode.config.field ?? ""}
                  onChange={(e) => setConfig(selectedNode.id, { field: e.target.value })}
                />
                <select
                  className="input"
                  value={selectedNode.config.op ?? "eq"}
                  onChange={(e) => setConfig(selectedNode.id, { op: e.target.value })}
                >
                  {OPERATORS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Value"
                  value={selectedNode.config.value ?? ""}
                  onChange={(e) => setConfig(selectedNode.id, { value: e.target.value })}
                  disabled={selectedNode.config.op === "exists"}
                />
                <p className="text-[11.5px] text-ink-3 sm:col-span-3">
                  The field is read from the event payload. Nested values use dots,
                  e.g. <code>business.city</code>.
                </p>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  className="input"
                  value={selectedNode.config.action ?? ACTIONS[0].id}
                  onChange={(e) => setConfig(selectedNode.id, { action: e.target.value })}
                >
                  {ACTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder={
                    selectedNode.config.action === "webhook"
                      ? "Endpoint URL, or part of it"
                      : selectedNode.config.action === "notify" || selectedNode.config.action === "email"
                        ? "member@example.com"
                        : selectedNode.config.action === "tag"
                          ? "Flag name, e.g. high-value"
                          : "Connector name"
                  }
                  value={selectedNode.config.target ?? ""}
                  onChange={(e) => setConfig(selectedNode.id, { target: e.target.value })}
                />
                <p className="text-[11.5px] text-ink-3 sm:col-span-2">
                  {ACTIONS.find((a) => a.id === selectedNode.config.action)?.hint}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Problems, not a blocked button. Saving a half-built automation is
            fine — it is saved OFF. What is not fine is switching one on without
            knowing it does nothing. */}
        {problems.length > 0 && (
          <ul className="rounded-2xl border border-warn/30 bg-warn/5 p-3 text-[12px] text-ink-2">
            {problems.map((p, i) => (
              <li key={i} className="flex gap-1.5">
                <span className="text-warn">•</span> {p}
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className={btn("ghost")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn()}
            onClick={() => void save()}
            disabled={saving || !name.trim()}
          >
            <Save className="size-4" /> {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---- Node ---------------------------------------------------------------- */

function labelFor(n: GraphNode) {
  if (n.type === "action") return ACTIONS.find((a) => a.id === n.config.action)?.label ?? "Action";
  if (n.type === "condition") return n.config.field ? `If ${n.config.field}` : "Condition";
  return "Trigger";
}

function CanvasNode({
  node,
  topic,
  selected,
  linking,
  onSelect,
  onGrab,
  onLink,
}: {
  node: GraphNode;
  topic: string;
  selected: boolean;
  linking: boolean;
  onSelect: () => void;
  onGrab: (dx: number, dy: number) => void;
  onLink: (branch: "true" | "false" | null) => void;
}) {
  const isTrigger = node.type === "trigger";
  const isCondition = node.type === "condition";
  const Icon = isTrigger ? Zap : isCondition ? GitBranch : Send;

  const title = isTrigger
    ? (TRIGGER_TOPICS.find((t) => t.id === topic)?.label ?? topic)
    : labelFor(node);

  const subtitle = isTrigger
    ? "When this happens"
    : isCondition
      ? `${OPERATORS.find((o) => o.id === node.config.op)?.label ?? "is"} ${node.config.value || "…"}`
      : (node.config.target || ACTIONS.find((a) => a.id === node.config.action)?.hint || "");

  return (
    <div
      style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
      className={cn(
        "absolute cursor-grab rounded-xl border bg-card p-2.5 shadow-sm select-none active:cursor-grabbing",
        selected ? "border-brand ring-2 ring-brand/20" : "border-line",
        linking && "hover:border-brand",
      )}
      onMouseDown={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        onGrab(e.clientX - r.left, e.clientY - r.top);
      }}
      onClick={onSelect}
    >
      <div className="flex items-center gap-1.5">
        <Icon
          className={cn(
            "size-3.5",
            isTrigger ? "text-brand" : isCondition ? "text-warn" : "text-ok",
          )}
        />
        <p className="truncate text-[12.5px] font-bold text-ink">{title}</p>
      </div>
      <p className="mt-0.5 truncate text-[11.5px] text-ink-2">{subtitle}</p>

      {/* Output ports. A condition gets two, because that is the whole point of
          being a condition. */}
      {isCondition ? (
        <div className="absolute -right-2 top-1/2 flex -translate-y-1/2 flex-col gap-1">
          <button
            type="button"
            aria-label="Connect the true branch"
            className="size-4 rounded-full border-2 border-card bg-ok"
            onClick={(e) => {
              e.stopPropagation();
              onLink("true");
            }}
          />
          <button
            type="button"
            aria-label="Connect the false branch"
            className="size-4 rounded-full border-2 border-card bg-ink-3"
            onClick={(e) => {
              e.stopPropagation();
              onLink("false");
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          aria-label="Connect to the next step"
          className="absolute -right-2 top-1/2 size-4 -translate-y-1/2 rounded-full border-2 border-card bg-brand"
          onClick={(e) => {
            e.stopPropagation();
            onLink(null);
          }}
        />
      )}
    </div>
  );
}
