"use client";

/**
 * Partner sync — configure a two-way member connection with another platform.
 *
 * The shape of this screen follows the order the work actually happens in:
 * create the connection, paste a real payload, let it propose a mapping,
 * translate their vocabulary into ours, decide who owns which field, test,
 * then turn it on. Anything that can be checked before going live is checked
 * on this page, because the alternative is discovering it against ten
 * thousand real members.
 *
 * The one thing worth understanding here: member level goes through a value
 * map, and an unmapped value FAILS the record rather than defaulting. That is
 * deliberate and it is the whole reason this screen exists in this shape — the
 * old CSV importer silently wrote BOSS, the lowest level, for anything it did
 * not recognise, so a partner saying "MSCB" instead of "MSGB" demoted every
 * one of those members with no error and no trace.
 */

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Pill } from "@/components/admin/widgets";
import { toast } from "@/lib/store";
import {
  COLUMN_LABELS,
  LEVEL_MAP_DRAFT,
  MEMBER_LEVELS,
  SYNCABLE_COLUMNS,
  deleteConnection,
  listConflicts,
  listConnections,
  listDeadLetters,
  previewMapping,
  replayDeadLetter,
  resolveConflict,
  pullNow,
  pushNow,
  receiveUrl,
  saveConnection,
  saveMapping,
  saveOwnership,
  saveValueMap,
  suggestMapping,
  testConnection,
  type ConnectionCheck,
  type MappingDoc,
  type PreviewRow,
  type SyncConnection,
} from "@/lib/user-sync";
import { cn } from "@/lib/utils";

export function PartnerSyncAdmin() {
  const [conns, setConns] = useState<SyncConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<SyncConnection | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listConnections();
    setLoading(false);
    if (error) return toast(error, "danger");
    const rows = data?.connections ?? [];
    setConns(rows);
    setActive((cur) => (cur ? rows.find((r) => r.id === cur.id) ?? null : null));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading connections…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold tracking-tight">Partner member sync</h2>
          <p className="text-[12px] text-ink-3">
            Pull members from another platform and keep both sides in step.
          </p>
        </div>
        <button type="button" className={btn("primary", "sm")} onClick={() => setAdding(true)}>
          <Plus className="size-3.5" /> New connection
        </button>
      </div>

      {conns.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-[13px] font-bold">No partner connected yet</p>
          <p className="mx-auto mt-1 max-w-md text-[12px] text-ink-3">
            A connection holds one partner&apos;s field mapping, their level vocabulary and who
            owns which field. Nothing syncs until you switch it on.
          </p>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {conns.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActive(c)}
              className={cn(
                "card p-3.5 text-left transition hover:border-brand/40",
                active?.id === c.id && "border-brand/60 bg-brand/5",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-bold">{c.name}</span>
                <Pill tone={c.active ? "success" : "muted"}>{c.active ? "Live" : "Off"}</Pill>
                <Pill tone="info">{c.direction}</Pill>
              </div>
              <p className="mt-1 truncate text-[11px] text-ink-3">{c.base_url || "no API URL"}</p>
            </button>
          ))}
        </div>
      )}

      {active ? <ConnectionPanel conn={active} onChange={load} onClose={() => setActive(null)} /> : null}
      {adding ? (
        <ConnectionModal
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------ one connection ---------------------------- */

function ConnectionPanel({
  conn,
  onChange,
  onClose,
}: {
  conn: SyncConnection;
  onChange: () => void;
  onClose: () => void;
}) {
  const [checks, setChecks] = useState<ConnectionCheck[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  async function runTest() {
    setTesting(true);
    const { data, error } = await testConnection(conn.id);
    setTesting(false);
    if (error) return toast(error, "danger");
    setChecks(data?.checks ?? []);
  }

  async function run(label: string, fn: () => Promise<{ error?: string; data?: unknown }>) {
    setBusy(label);
    const { data, error } = await fn();
    setBusy(null);
    if (error) return toast(error, "danger");
    toast(`${label}: ${JSON.stringify(data)}`, "success");
    onChange();
  }

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-extrabold">{conn.name}</h3>
          <Pill tone={conn.active ? "success" : "muted"}>{conn.active ? "Live" : "Off"}</Pill>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("soft", "sm")} onClick={() => setEditing(true)}>
            Settings
          </button>
          <button type="button" disabled={testing} className={btn("soft", "sm")} onClick={() => void runTest()}>
            {testing ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Test connection
          </button>
          <button type="button" className={btn("soft", "sm")} onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {/* Where the partner sends their webhooks. */}
      <div className="rounded-[12px] border border-line bg-card-2/60 p-3">
        <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
          Give this to the partner
        </p>
        <CopyLine label="Webhook URL" value={receiveUrl(conn.key)} />
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          They must send the Supabase <code className="font-mono">apikey</code> header as well as
          their signature, or the request is rejected at the gateway before it reaches us. Sign
          <code className="mx-1 font-mono">{"{webhook-id}.{webhook-timestamp}.{body}"}</code>
          with HMAC-SHA256 and send it as <code className="font-mono">webhook-signature: v1,&lt;hex&gt;</code>.
        </p>
      </div>

      {checks ? (
        <div className="space-y-1.5">
          {checks.map((c) => (
            <div key={c.name} className="flex items-start gap-2.5 rounded-[10px] border border-line px-3 py-2">
              <span className={cn("mt-0.5", c.ok ? "text-success" : "text-warning")}>
                {c.ok ? <Check className="size-4" /> : <AlertTriangle className="size-4" />}
              </span>
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold">{c.name}</p>
                <p className="text-[11.5px] text-ink-3">{c.detail}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <MappingEditor conn={conn} onSaved={onChange} />
      <LevelMapEditor conn={conn} />
      <OwnershipEditor conn={conn} />
      <TroublePanel />

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <button
          type="button"
          disabled={!!busy}
          className={btn("soft", "sm")}
          onClick={() => void run("Pull", () => pullNow(conn.id))}
        >
          {busy === "Pull" ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Pull now
        </button>
        <button
          type="button"
          disabled={!!busy}
          className={btn("soft", "sm")}
          onClick={() => void run("Push", () => pushNow(conn.id))}
        >
          {busy === "Push" ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Push now
        </button>
        <span className="self-center text-[11px] text-ink-3">
          Both run automatically — inbound every minute, pull every 15.
        </span>
      </div>

      {editing ? (
        <ConnectionModal
          existing={conn}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            onChange();
          }}
        />
      ) : null}
    </div>
  );
}

/* -------------------------------- mapping --------------------------------- */

function MappingEditor({ conn, onSaved }: { conn: SyncConnection; onSaved: () => void }) {
  const [fields, setFields] = useState<MappingDoc["fields"]>([]);
  const [sample, setSample] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function suggest() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sample || "{}");
    } catch {
      return toast("That sample is not valid JSON", "danger");
    }
    setBusy("suggest");
    const { data, error } = await suggestMapping(Array.isArray(parsed) ? parsed[0] : parsed);
    setBusy(null);
    if (error) return toast(error, "danger");
    setFields(data?.mapping.fields ?? []);
    setNotes(data?.notes ?? []);
    toast("Mapping proposed — check it before saving", "info");
  }

  async function runPreview() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sample || "{}");
    } catch {
      return toast("That sample is not valid JSON", "danger");
    }
    setBusy("preview");
    const { data, error } = await previewMapping(conn.id, parsed, { fields });
    setBusy(null);
    if (error) return toast(error, "danger");
    setPreview(data?.results ?? []);
    setWarnings(data?.warnings ?? []);
  }

  async function save() {
    setBusy("save");
    const { data, error } = await saveMapping(conn.id, "in", { fields });
    setBusy(null);
    if (error) return toast(error, "danger");
    setWarnings(data?.warnings ?? []);
    toast("Mapping saved", "success");
    onSaved();
  }

  return (
    <section className="space-y-2.5">
      <p className="text-[12px] font-bold">Incoming field mapping</p>

      <textarea
        className="input min-h-[96px] font-mono text-[11.5px]"
        placeholder='Paste one real member record from the partner, e.g. {"id":"123","username":"ravi","contact":{"email":"ravi@example.com"},"membership":{"tier":"MSCB"}}'
        value={sample}
        onChange={(e) => setSample(e.target.value)}
      />

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy === "suggest"} className={btn("soft", "sm")} onClick={() => void suggest()}>
          {busy === "suggest" ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
          Suggest mapping
        </button>
        <button type="button" disabled={busy === "preview"} className={btn("soft", "sm")} onClick={() => void runPreview()}>
          Preview
        </button>
        <button type="button" disabled={busy === "save"} className={btn("primary", "sm")} onClick={() => void save()}>
          Save mapping
        </button>
      </div>

      {notes.map((n) => (
        <p key={n} className="rounded-[10px] border border-warning/30 bg-warning/10 px-3 py-2 text-[11.5px] text-ink-2">
          {n}
        </p>
      ))}

      <div className="space-y-1.5">
        {fields.map((f, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              className="input h-9 w-[9.5rem] text-[12px]"
              value={f.target}
              onChange={(e) => {
                const next = [...fields];
                next[i] = { ...f, target: e.target.value };
                setFields(next);
              }}
            >
              <option value="">— column —</option>
              {SYNCABLE_COLUMNS.map((c) => (
                <option key={c} value={c}>
                  {COLUMN_LABELS[c] ?? c}
                </option>
              ))}
            </select>
            <span className="text-ink-3">←</span>
            <input
              className="input h-9 min-w-[10rem] flex-1 font-mono text-[12px]"
              placeholder="their.field.path"
              value={f.source}
              onChange={(e) => {
                const next = [...fields];
                next[i] = { ...f, source: e.target.value };
                setFields(next);
              }}
            />
            {f.target === "uniklife_journey" ? <Pill tone="info">via level map</Pill> : null}
            <button
              type="button"
              className={cn(btn("soft", "sm"), "text-danger")}
              onClick={() => setFields(fields.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={btn("soft", "sm")}
          onClick={() => setFields([...fields, { target: "", source: "" }])}
        >
          <Plus className="size-3.5" /> Add field
        </button>
      </div>

      {warnings.map((w) => (
        <p key={w} className="text-[11.5px] text-warning">
          {w}
        </p>
      ))}

      {preview ? (
        <div className="rounded-[12px] border border-line p-3">
          <p className="mb-1.5 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Preview</p>
          {preview.map((r) => (
            <div key={r.index} className="border-t border-line py-1.5 first:border-t-0">
              {r.errors.length ? (
                r.errors.map((e) => (
                  <p key={e} className="text-[11.5px] text-danger">
                    Record {r.index + 1}: {e}
                  </p>
                ))
              ) : (
                <p className="font-mono text-[11.5px] text-ink-2">
                  {Object.entries(r.values)
                    .map(([k, v]) => `${k}=${v ?? "∅"}`)
                    .join("  ")}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------- level map -------------------------------- */

function LevelMapEditor({ conn }: { conn: SyncConnection }) {
  const [rows, setRows] = useState<{ external_value: string; local_value: string }[]>([
    { external_value: "", local_value: "boss" },
  ]);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await saveValueMap(conn.id, "member_level", rows);
    setBusy(false);
    if (error) return toast(error, "danger");
    toast("Level map saved", "success");
  }

  return (
    <section className="space-y-2">
      <p className="text-[12px] font-bold">Member level vocabulary</p>
      <p className="text-[11.5px] text-ink-3">
        Every level the partner can send must be listed. A value that is not here{" "}
        <strong>fails the record</strong> rather than defaulting — writing the lowest level
        silently is how members get demoted without anyone noticing.
      </p>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input
            className="input h-9 w-[11rem] font-mono text-[12px]"
            placeholder="their value, e.g. MSCB"
            value={r.external_value}
            onChange={(e) => {
              const next = [...rows];
              next[i] = { ...r, external_value: e.target.value };
              setRows(next);
            }}
          />
          <span className="text-ink-3">→</span>
          <select
            className="input h-9 w-[7.5rem] text-[12px]"
            value={r.local_value}
            onChange={(e) => {
              const next = [...rows];
              next[i] = { ...r, local_value: e.target.value };
              setRows(next);
            }}
          >
            {MEMBER_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={cn(btn("soft", "sm"), "text-danger")}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btn("soft", "sm")}
          onClick={() => setRows([...rows, { external_value: "", local_value: "boss" }])}
        >
          <Plus className="size-3.5" /> Add value
        </button>
        <button
          type="button"
          className={btn("soft", "sm")}
          onClick={() => {
            setRows(LEVEL_MAP_DRAFT);
            toast("Draft loaded — confirm against the partner's real list before saving", "info");
          }}
        >
          Load draft
        </button>
        <button type="button" disabled={busy} className={btn("primary", "sm")} onClick={() => void save()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Save level map
        </button>
      </div>
    </section>
  );
}

/* --------------------------- conflicts + failures -------------------------- */

/**
 * The two queues that need a human.
 *
 * A dead letter is almost always one missing level value: add it to the map
 * above, then replay. A conflict is a field both sides claim — resolving it
 * "theirs" writes their value rather than merely marking the row settled,
 * because otherwise the two systems go on disagreeing and the conflict simply
 * reappears on the next sync.
 */
function TroublePanel() {
  const [conflicts, setConflicts] = useState<Record<string, unknown>[]>([]);
  const [dead, setDead] = useState<Record<string, unknown>[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, d] = await Promise.all([listConflicts(), listDeadLetters()]);
    setConflicts(c.data?.conflicts ?? []);
    setDead(d.data?.dead_letters ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(id: string, keep: "local" | "remote") {
    setBusy(id);
    const { error } = await resolveConflict(id, keep);
    setBusy(null);
    if (error) return toast(error, "danger");
    toast(keep === "remote" ? "Their value written" : "Ours kept", "success");
    await load();
  }

  async function replay(id: string) {
    setBusy(id);
    const { error } = await replayDeadLetter(id);
    setBusy(null);
    if (error) return toast(error, "danger");
    toast("Requeued — it will be retried on the next run", "success");
    await load();
  }

  if (!conflicts.length && !dead.length) {
    return (
      <section className="rounded-[12px] border border-line px-3 py-2.5">
        <p className="text-[11.5px] text-ink-3">No conflicts and nothing failed. </p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {conflicts.length ? (
        <div>
          <p className="text-[12px] font-bold">Conflicts ({conflicts.length})</p>
          <p className="mb-1.5 text-[11.5px] text-ink-3">
            Both sides changed the same field. Choosing theirs writes their value now.
          </p>
          <div className="space-y-1.5">
            {conflicts.map((c) => {
              const id = String(c.id);
              return (
                <div key={id} className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line px-3 py-2">
                  <span className="text-[12px] font-semibold">
                    {COLUMN_LABELS[String(c.canonical_field)] ?? String(c.canonical_field)}
                  </span>
                  <span className="font-mono text-[11.5px] text-ink-3">
                    ours: {String(c.local_value ?? "∅")} · theirs: {String(c.remote_value ?? "∅")}
                  </span>
                  <span className="flex-1" />
                  <button
                    type="button"
                    disabled={busy === id}
                    className={btn("soft", "sm")}
                    onClick={() => void resolve(id, "local")}
                  >
                    Keep ours
                  </button>
                  <button
                    type="button"
                    disabled={busy === id}
                    className={btn("soft", "sm")}
                    onClick={() => void resolve(id, "remote")}
                  >
                    Take theirs
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {dead.length ? (
        <div>
          <p className="text-[12px] font-bold">Failed records ({dead.length})</p>
          <p className="mb-1.5 text-[11.5px] text-ink-3">
            Usually a level value that is not in the map yet. Add it above, then replay.
          </p>
          <div className="space-y-1.5">
            {dead.map((d) => {
              const id = String(d.id);
              return (
                <div key={id} className="flex flex-wrap items-center gap-2 rounded-[10px] border border-line px-3 py-2">
                  <Pill tone={String(d.direction) === "in" ? "info" : "muted"}>{String(d.direction)}</Pill>
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-danger">{String(d.error ?? "")}</span>
                  <button
                    type="button"
                    disabled={busy === id}
                    className={btn("soft", "sm")}
                    onClick={() => void replay(id)}
                  >
                    {busy === id ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                    Replay
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/* -------------------------------- ownership -------------------------------- */

function OwnershipEditor({ conn }: { conn: SyncConnection }) {
  const [owners, setOwners] = useState<Record<string, string>>({
    email: "local",
    uniklife_journey: "remote",
    phone: "remote",
    name: "remote",
  });
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await saveOwnership(conn.id, owners);
    setBusy(false);
    if (error) return toast(error, "danger");
    toast("Ownership saved", "success");
  }

  return (
    <section className="space-y-2">
      <p className="text-[12px] font-bold">Who owns which field</p>
      <p className="text-[11.5px] text-ink-3">
        Decided once, here, rather than discovered later when two systems quietly disagree about
        a phone number for a month. Anything left as <em>ours</em> is never overwritten by them.
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {SYNCABLE_COLUMNS.map((c) => (
          <div key={c} className="flex items-center gap-2 rounded-[10px] border border-line px-3 py-1.5">
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
              {COLUMN_LABELS[c] ?? c}
            </span>
            <select
              className="input h-8 w-[7.5rem] text-[11.5px]"
              value={owners[c] ?? "local"}
              onChange={(e) => setOwners({ ...owners, [c]: e.target.value })}
            >
              <option value="local">Ours</option>
              <option value="remote">Theirs</option>
              <option value="both">Both (log conflicts)</option>
            </select>
          </div>
        ))}
      </div>
      <button type="button" disabled={busy} className={btn("primary", "sm")} onClick={() => void save()}>
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Save ownership
      </button>
    </section>
  );
}

/* --------------------------------- modal ---------------------------------- */

function ConnectionModal({
  existing,
  onClose,
  onSaved,
}: {
  existing?: SyncConnection;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<Partial<SyncConnection>>(
    existing ?? {
      key: "",
      name: "",
      direction: "both",
      active: false,
      push_path: "/users/sync",
      max_rows_per_run: 500,
    },
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!f.name?.trim() || !f.key?.trim()) return toast("Name and key are required", "info");
    setBusy(true);
    const { error } = await saveConnection(f);
    setBusy(false);
    if (error) return toast(error, "danger");
    toast("Connection saved", "success");
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={existing ? "Connection settings" : "New partner connection"} size="lg">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Key" hint="lowercase, used in the webhook URL">
            <input className="input font-mono" value={f.key ?? ""} onChange={(e) => setF({ ...f, key: e.target.value })} />
          </Field>
          <Field label="API base URL" hint="for pulling and pushing">
            <input className="input" value={f.base_url ?? ""} onChange={(e) => setF({ ...f, base_url: e.target.value })} />
          </Field>
          <Field label="Push path" hint="where we POST changes on their API">
            <input className="input font-mono" value={f.push_path ?? ""} onChange={(e) => setF({ ...f, push_path: e.target.value })} />
          </Field>
          <Field label="Credential secret name" hint="a Vault secret or function env var — never the secret itself">
            <input className="input font-mono" value={f.auth_secret_ref ?? ""} onChange={(e) => setF({ ...f, auth_secret_ref: e.target.value })} />
          </Field>
          <Field label="Webhook secret name" hint="used to verify their signatures">
            <input className="input font-mono" value={f.hmac_secret_ref ?? ""} onChange={(e) => setF({ ...f, hmac_secret_ref: e.target.value })} />
          </Field>
          <Field label="Direction">
            <select className="input" value={f.direction ?? "both"} onChange={(e) => setF({ ...f, direction: e.target.value as SyncConnection["direction"] })}>
              <option value="both">Both ways</option>
              <option value="in">Pull from them only</option>
              <option value="out">Push to them only</option>
            </select>
          </Field>
          <Field label="Max rows per run" hint="a safety cap — a partner bug cannot rewrite everyone">
            <input
              className="input"
              type="number"
              value={f.max_rows_per_run ?? 500}
              onChange={(e) => setF({ ...f, max_rows_per_run: Number(e.target.value) })}
            />
          </Field>
        </div>

        <div className="flex items-center gap-3 rounded-[12px] border border-line px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold">Live</p>
            <p className="text-[11px] text-ink-3">Nothing syncs while this is off. Test first.</p>
          </div>
          <Switch on={f.active === true} onToggle={() => setF({ ...f, active: !f.active })} label="Live" />
        </div>

        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={busy} className={btn("primary", "md", "flex-1")} onClick={() => void save()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null} Save
          </button>
        </div>

        {existing ? (
          <button
            type="button"
            className={cn(btn("soft", "sm"), "w-full text-danger")}
            onClick={() => {
              void (async () => {
                const { error } = await deleteConnection(existing.id);
                if (error) return toast(error, "danger");
                toast("Connection deleted", "info");
                onSaved();
              })();
            }}
          >
            <Trash2 className="size-3.5" /> Delete connection
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold">{label}</span>
      {hint ? <span className="ml-1 text-[11px] text-ink-3">· {hint}</span> : null}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function CopyLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <span className="w-[6.5rem] shrink-0 text-[11.5px] text-ink-3">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-[8px] bg-card px-2 py-1 font-mono text-[11px]">{value}</code>
      <button
        type="button"
        className={btn("soft", "sm")}
        onClick={() => {
          void navigator.clipboard.writeText(value);
          toast("Copied", "success");
        }}
      >
        <Copy className="size-3.5" />
      </button>
    </div>
  );
}
