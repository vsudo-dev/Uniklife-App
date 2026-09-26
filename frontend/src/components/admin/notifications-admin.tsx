"use client";

/* ---------------------------------------------------------------------------
   Admin → Notification center.

   Replaces a section that was entirely invented — "1.2M" push sent, a 68%
   WhatsApp open rate, a compose box wired to nothing, and a Schedule button
   that toasted "No recipients yet". Every number here comes from
   `notifications` or `comm_logs`, and the send button calls the real fan-out.
--------------------------------------------------------------------------- */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  MessageCircle,
  MinusCircle,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  XCircle,
} from "@/components/ui/icons";
import type { LucideIcon } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import {
  broadcastNotification,
  countAudience,
  listCommunityAudiences,
  listNotifyTemplates,
  listPlanAudiences,
  loadNotifyStats,
  loadRecentDeliveries,
  searchNotifyTargets,
  sendNotification,
  type AudienceKind,
  type AudienceOption,
  type BroadcastProgress,
  type DeliveryRow,
  type NotifyStats,
  type NotifyTarget,
  type NotifyTemplate,
} from "@/lib/admin-notifications";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const CHANNEL_META: { key: string; label: string; icon: LucideIcon }[] = [
  { key: "push", label: "Push", icon: Bell },
  { key: "email", label: "Email", icon: Mail },
  { key: "sms", label: "SMS", icon: Smartphone },
  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
];

/* Categories offered when composing. Stored deliveries may carry a category
   that is no longer offered here (the retired marketplace one); nothing looks a
   delivery's type up in this list, so those rows still render as they were. */
const TYPES = [
  "system", "security", "business", "community",
  "event", "connection", "payment", "learning", "ai",
];

export function NotificationsAdmin() {
  const [stats, setStats] = useState<NotifyStats | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSkipped, setShowSkipped] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [s, d] = await Promise.all([
      loadNotifyStats(30),
      loadRecentDeliveries(60, showSkipped),
    ]);
    if (s.error) toast(s.error, "danger");
    setStats(s.data);
    setDeliveries(d.data);
    setLoading(false);
  }, [showSkipped]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <SectionHead
        title="Notification center"
        sub="In-app, push, email, SMS and WhatsApp — real delivery, last 30 days"
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="In-app notifications" value={stats ? String(stats.inApp) : "—"} icon={Bell} tone="brand" />
        <Kpi label="Still unread" value={stats ? String(stats.inAppUnread) : "—"} icon={Info} tone="warning" />
        <Kpi label="Members reached" value={stats ? String(stats.recipients) : "—"} icon={CheckCircle2} tone="success" />
        <Kpi
          label="Delivery failures"
          value={stats ? String(stats.channels.reduce((a, c) => a + c.failed, 0)) : "—"}
          icon={XCircle}
          tone="danger"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(stats?.channels ?? []).map((c) => {
          const meta = CHANNEL_META.find((m) => m.key === c.channel);
          const Icon = meta?.icon ?? Bell;
          const total = c.sent + c.failed;
          const rate = total ? Math.round((c.sent / total) * 100) : null;
          return (
            <Panel key={c.channel}>
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-brand" />
                <span className="text-[13px] font-bold">{meta?.label ?? c.channel}</span>
              </div>
              <p className="mt-2 text-lg font-extrabold tabular-nums">{c.sent}</p>
              <p className="text-[11px] text-ink-3">
                sent
                {c.failed ? ` · ${c.failed} failed` : ""}
                {c.skipped ? ` · ${c.skipped} skipped` : ""}
                {rate !== null ? ` · ${rate}% ok` : ""}
              </p>
            </Panel>
          );
        })}
        {stats && stats.channels.every((c) => c.sent + c.failed + c.skipped === 0) && (
          <p className="col-span-2 self-center text-[12px] text-ink-3 lg:col-span-4">
            No channel deliveries recorded yet — send one below to exercise the fan-out.
          </p>
        )}
      </div>

      <Composer onSent={() => void load()} />

      <Panel
        title="Recent deliveries"
        sub={
          showSkipped
            ? "Every attempt, including channels deliberately not used"
            : "Attempts that reached a provider — skipped channels hidden"
        }
        action={
          <button
            type="button"
            onClick={() => setShowSkipped((v) => !v)}
            className={cn(
              "pill font-semibold",
              showSkipped ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-2",
            )}
          >
            {showSkipped ? "Hide skipped" : "Show skipped"}
          </button>
        }
      >
        {deliveries.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">
            Nothing logged yet.
          </p>
        ) : (
          <Table head={["When", "Channel", "Status", "To", "Detail"]}>
            {deliveries.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-2.5 text-[12px] whitespace-nowrap text-ink-3">
                  {new Date(d.created_at).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 capitalize">{d.channel}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={statusTone(d.status)}>{d.status}</Pill>
                </td>
                <td className="max-w-[12rem] truncate px-4 py-2.5 text-[11px] text-ink-2">
                  {d.to_identity || "—"}
                </td>
                <td className="px-4 py-2.5 text-[11px] text-ink-3">
                  {d.error || d.body_preview || "—"}
                  {d.vendor ? ` · ${d.vendor}` : ""}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

function statusTone(status: string): Tone {
  if (["sent", "delivered", "opened", "clicked", "test_ok"].includes(status)) return "success";
  if (["failed", "bounced", "test_fail"].includes(status)) return "danger";
  if (status === "skipped") return "muted";
  return "warning";
}

/* -------------------------------- composer -------------------------------- */

const AUDIENCES: { kind: AudienceKind; label: string; hint: string }[] = [
  { kind: "member", label: "One member", hint: "Search and pick" },
  { kind: "all", label: "Everyone", hint: "Every member on the platform" },
  { kind: "community", label: "Community / club", hint: "Members of one community" },
  { kind: "plan", label: "Specific plan", hint: "Holders of one plan" },
  { kind: "paid", label: "Paid members", hint: "Any active subscription" },
  { kind: "free", label: "Free members", hint: "No active subscription" },
];

function Composer({ onSent }: { onSent: () => void }) {
  const [kind, setKind] = useState<AudienceKind>("member");
  const [segmentId, setSegmentId] = useState("");
  const [communities, setCommunities] = useState<AudienceOption[]>([]);
  const [plans, setPlans] = useState<AudienceOption[]>([]);
  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [templates, setTemplates] = useState<NotifyTemplate[]>([]);
  const [eventKey, setEventKey] = useState("notification");
  const [progress, setProgress] = useState<BroadcastProgress | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NotifyTarget[]>([]);
  const [target, setTarget] = useState<NotifyTarget | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    void listCommunityAudiences().then(setCommunities);
    void listPlanAudiences().then(setPlans);
    void listNotifyTemplates().then(setTemplates);
  }, []);

  // Segment size is shown before sending — a broadcast cannot be taken back.
  useEffect(() => {
    if (kind === "member") {
      setAudienceCount(null);
      return;
    }
    let cancelled = false;
    void countAudience(kind, segmentId).then((c) => {
      if (!cancelled) setAudienceCount(c);
    });
    return () => {
      cancelled = true;
    };
  }, [kind, segmentId]);

  useEffect(() => {
    // Default the segment to the biggest option so the picker is never empty.
    if (kind === "community" && !segmentId && communities.length) setSegmentId(communities[0].id);
    if (kind === "plan" && !segmentId && plans.length) setSegmentId(plans[0].id);
  }, [kind, segmentId, communities, plans]);

  const [type, setType] = useState("system");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [critical, setCritical] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>({
    push: true, email: true, sms: false, whatsapp: false,
  });

  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Record<string, { status: string; detail?: string }> | null>(null);
  const [quiet, setQuiet] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      const rows = await searchNotifyTargets(q);
      if (!cancelled) {
        setResults(rows);
        setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const channels = useMemo(
    () => Object.entries(picked).filter(([, on]) => on).map(([k]) => k),
    [picked],
  );

  async function send() {
    if (!text.trim()) {
      toast("Write the message", "info");
      return;
    }
    if (kind === "member" && !target) {
      toast("Choose who to notify", "info");
      return;
    }
    if ((kind === "community" || kind === "plan") && !segmentId) {
      toast("Choose the segment", "info");
      return;
    }

    /* A segment send is irreversible and can be large, so it is confirmed with
       the actual number rather than a generic "are you sure". */
    if (kind !== "member") {
      const ok = await confirmDialog({
        title: `Send to ${audienceCount ?? "?"} member${audienceCount === 1 ? "" : "s"}?`,
        description:
          "Everyone in this audience gets the in-app notification immediately. The other channels go out per member and respect each member's preferences. This cannot be undone.",
        confirmLabel: `Send to ${audienceCount ?? 0}`,
      });
      if (!ok) return;
    }

    setBusy(true);
    setOutcome(null);
    setProgress(null);

    if (kind === "member" && target) {
      const r = await sendNotification({
        userId: target.id,
        type,
        title: title.trim(),
        text: text.trim(),
        url: url.trim(),
        event: eventKey,
        channels: ["inapp", ...channels],
        priority: critical ? "critical" : null,
      });
      setBusy(false);
      if (!r.ok) {
        toast(r.error ?? "Send failed", "danger");
        return;
      }
      setOutcome(r.channels);
      setQuiet(!!r.quietHours);
      toast("Notification sent — see the per-channel result", "success");
      onSent();
      return;
    }

    const r = await broadcastNotification(
      {
        audience: { kind: kind as Exclude<AudienceKind, "member">, id: segmentId || undefined },
        type,
        title: title.trim(),
        text: text.trim(),
        url: url.trim(),
        event: eventKey,
        channels,
        priority: critical ? "critical" : null,
      },
      setProgress,
    );
    setBusy(false);
    if (!r.ok) {
      toast(r.error ?? "Broadcast failed", "danger");
      if (r.progress) setProgress(r.progress);
      return;
    }
    toast(
      `Sent to ${r.progress?.processed ?? 0} of ${r.progress?.total ?? 0} members`,
      "success",
    );
    onSent();
  }

  return (
    <Panel
      title="Send a notification"
      sub="One member at a time. The in-app notification is always written; the rest depend on their preferences."
    >
      <div className="space-y-3">
        {/* audience */}
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-2">Send to</p>
          <div className="flex flex-wrap gap-1.5">
            {AUDIENCES.map((a) => (
              <button
                key={a.kind}
                type="button"
                title={a.hint}
                onClick={() => {
                  setKind(a.kind);
                  setSegmentId("");
                  setOutcome(null);
                  setProgress(null);
                }}
                className={cn(
                  "pill font-semibold transition",
                  kind === a.kind ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-2 hover:bg-line/70",
                )}
              >
                {a.label}
              </button>
            ))}
          </div>
          {kind !== "member" && (
            <p className="mt-1.5 text-[11px] text-ink-3">
              {audienceCount === null
                ? "Counting…"
                : `${audienceCount} member${audienceCount === 1 ? "" : "s"} in this audience`}
            </p>
          )}
        </div>

        {kind === "community" && (
          <Field label="Community / club">
            <select className="input text-[13px]" value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
              {communities.length === 0 && <option value="">No communities</option>}
              {communities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.count ?? 0})
                </option>
              ))}
            </select>
          </Field>
        )}

        {kind === "plan" && (
          <Field label="Plan">
            <select className="input text-[13px]" value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
              {plans.length === 0 && <option value="">No active plans</option>}
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.count ?? 0})
                </option>
              ))}
            </select>
          </Field>
        )}

        {/* template */}
        <Field
          label="Template"
          hint="Supplies the email, SMS and WhatsApp wording"
        >
          <select className="input text-[13px]" value={eventKey} onChange={(e) => setEventKey(e.target.value)}>
            {templates.map((t) => (
              <option key={t.eventKey} value={t.eventKey}>
                {t.eventName} — {t.channels.join(", ")}
              </option>
            ))}
            {templates.length === 0 && <option value="notification">Notification relay</option>}
          </select>
        </Field>

        {/* recipient */}
        {kind === "member" && target ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card-2/40 p-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-brand/10 text-[11px] font-black text-brand">
              {target.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{target.name}</p>
              <p className="truncate text-[11px] text-ink-3">
                {target.email}
                {target.phone ? ` · ${target.phone}` : " · no phone on file"}
              </p>
            </div>
            <button type="button" className={btn("ghost", "sm")} onClick={() => { setTarget(null); setOutcome(null); }}>
              Change
            </button>
          </div>
        ) : kind === "member" ? (
          <Field label="Notify who" hint="Search by name or email">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
              <input
                className="input input-search text-[13px]"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Start typing a member's name or email…"
              />
              {searching && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-ink-3" />}
            </div>
            {results.length > 0 && (
              <div className="mt-1.5 overflow-hidden rounded-xl border border-line">
                {results.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => { setTarget(r); setQuery(""); setResults([]); }}
                    className="flex w-full items-center gap-2 border-b border-line px-3 py-2 text-left last:border-0 hover:bg-card-2"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{r.name}</span>
                      <span className="block truncate text-[11px] text-ink-3">{r.email}</span>
                    </span>
                    {!r.phone && <Pill tone="muted">no phone</Pill>}
                  </button>
                ))}
              </div>
            )}
          </Field>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <select className="input text-[13px]" value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Title" hint="Push title and email subject">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your verification is complete" />
          </Field>
        </div>

        <Field label="Message">
          <textarea
            className="input min-h-20 resize-y text-[13px]"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What happened, in one or two sentences."
          />
        </Field>

        <Field label="Opens" hint="Where a tap or click lands">
          <input
            className="input font-mono text-[12px]"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://unikbiz.com/notifications"
          />
        </Field>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-2">Also send via</p>
          <div className="flex flex-wrap gap-1.5">
            <Pill tone="brand">in-app (always)</Pill>
            {CHANNEL_META.map((c) => {
              const Icon = c.icon;
              const on = picked[c.key];
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setPicked((p) => ({ ...p, [c.key]: !p[c.key] }))}
                  className={cn(
                    "pill font-semibold transition",
                    on ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-3",
                  )}
                >
                  <Icon className="size-3" /> {c.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCritical((v) => !v)}
              className={cn(
                "pill font-semibold transition",
                critical ? "bg-danger/12 text-danger" : "bg-card-2 text-ink-3",
              )}
              title="Critical notifications ignore quiet hours, but still respect a channel the member turned off"
            >
              critical
            </button>
          </div>
        </div>

        <button type="button" className={btn("primary", "md")} disabled={busy} onClick={() => void send()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {kind === "member"
            ? "Send notification"
            : `Send to ${audienceCount ?? 0} member${audienceCount === 1 ? "" : "s"}`}
        </button>

        {progress && (
          <div className="rounded-xl border border-line bg-card-2/40 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Broadcast</p>
              <p className="text-[12px] font-semibold tabular-nums">
                {progress.processed} / {progress.total}
              </p>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-300"
                style={{
                  width: `${progress.total ? Math.round((progress.processed / progress.total) * 100) : 0}%`,
                }}
              />
            </div>
            <p className="mt-2 text-[11px] text-ink-3">
              {progress.inAppInserted} in-app notifications written
            </p>
            {Object.keys(progress.tally).length > 0 && (
              <ul className="mt-2 space-y-1">
                {Object.entries(progress.tally).map(([ch, t]) => (
                  <li key={ch} className="text-[12px]">
                    <span className="font-semibold capitalize">{ch}</span>
                    <span className="text-ink-3">
                      {" "}
                      — {t.sent} sent
                      {t.skipped ? `, ${t.skipped} skipped` : ""}
                      {t.failed ? `, ${t.failed} failed` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {busy && (
              <p className="mt-2 text-[11px] text-warning">
                Keep this tab open — the external channels are sent page by page from here.
              </p>
            )}
          </div>
        )}

        {outcome && (
          <div className="rounded-xl border border-line bg-card-2/40 p-3">
            <p className="mb-2 flex flex-wrap items-center gap-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
              Result
              {quiet && <Pill tone="warning">quiet hours</Pill>}
            </p>
            <ul className="space-y-1.5">
              {Object.entries(outcome).map(([ch, r]) => (
                <li key={ch} className="flex items-start gap-2 text-[12px]">
                  {r.status === "sent" || r.status === "delivered" ? (
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" />
                  ) : r.status === "skipped" ? (
                    <MinusCircle className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                  ) : (
                    <XCircle className="mt-0.5 size-3.5 shrink-0 text-danger" />
                  )}
                  <span>
                    <span className="font-semibold capitalize">{ch}</span>
                    <span className="text-ink-3"> — {r.status}</span>
                    {r.detail && <span className="text-ink-3"> · {r.detail}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-ink-3">
          A channel reporting <strong>skipped</strong> is working as intended — the member turned it
          off, has no phone or email on file, or it is inside their quiet hours. For a segment, the
          in-app notification reaches everyone in one write; the other channels are sent per member
          from this tab, so leave it open until the progress bar completes. Audiences above 5,000 are
          refused rather than silently truncated.
        </p>
      </div>
    </Panel>
  );
}
