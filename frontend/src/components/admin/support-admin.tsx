"use client";

/**
 * Support — tickets, for real.
 *
 * This replaces a section that mapped over `TICKETS: Ticket[] = []`, so the
 * table showed its empty state no matter what, above four KPIs whose values
 * were the literal strings "0" and "—" and a "Live chat" button that called
 * `toast("Opening live chat queue…")` and opened nothing.
 *
 * Every number here is counted from `support_tickets`. Two of them can be
 * unknown rather than zero, and say so: average first reply is null until a
 * ticket has actually been replied to, and CSAT is null until one has been
 * rated. Rendering those as "0m" and "0%" would be the same lie in a new shape.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Activity,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/admin-overview";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";
import { useStaffAccess } from "./staff-access";
import {
  addTicketMessage,
  createTicket,
  listTicketMessages,
  listTickets,
  ticketStats,
  ticketsCsv,
  updateTicket,
  type SupportStats,
  type SupportTicket,
  type TicketMessage,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/admin-support";

const PRIORITY_TONE: Record<TicketPriority, Tone> = {
  low: "muted",
  medium: "info",
  high: "warning",
  urgent: "danger",
};

const STATUS_TONE: Record<TicketStatus, Tone> = {
  open: "danger",
  pending: "warning",
  resolved: "success",
  closed: "muted",
};

const STATUS_FILTERS: Array<{ id: TicketStatus | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "pending", label: "Pending" },
  { id: "resolved", label: "Resolved" },
  { id: "closed", label: "Closed" },
];

/** "—" for unknown, never a zero standing in for one. */
function mins(v: number | null): string {
  if (v == null) return "—";
  if (v < 60) return `${Math.round(v)}m`;
  if (v < 1440) return `${(v / 60).toFixed(1)}h`;
  return `${(v / 1440).toFixed(1)}d`;
}

function when(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function SupportAdmin() {
  const { can } = useStaffAccess();
  const mayWrite = can("support.write");

  const [rows, setRows] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportStats | null>(null);
  const [status, setStatus] = useState<TicketStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<SupportTicket | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [list, st] = await Promise.all([listTickets({ status, search }), ticketStats()]);
      setRows(list);
      setStats(st);
    } catch (e) {
      // Surfaced, not swallowed: an empty table because the query failed must
      // not look the same as an empty table because there are no tickets.
      setError(e instanceof Error ? e.message : "Could not load tickets");
    } finally {
      setBusy(false);
    }
  }, [status, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const csat = stats?.csat;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Support"
        sub="Tickets raised by members, and what was done about them"
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void load()} className={btn("soft", "sm")} disabled={busy}>
              <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> Refresh
            </button>
            <button
              onClick={() => downloadCsv(`support-tickets-${rows.length}.csv`, ticketsCsv(rows))}
              className={btn("soft", "sm")}
              disabled={!rows.length}
            >
              <Download className="size-3.5" /> Export
            </button>
            {mayWrite && (
              <button onClick={() => setCreating(true)} className={btn("primary", "sm")}>
                <Plus className="size-3.5" /> New ticket
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open" value={stats ? String(stats.open) : "—"} icon={MessageCircle} tone="warning" />
        <Kpi label="Pending" value={stats ? String(stats.pending) : "—"} icon={Clock} tone="info" />
        <Kpi label="Avg first reply" value={mins(stats?.avgFirstReplyMins ?? null)} icon={Activity} tone="brand" />
        <Kpi
          label="CSAT"
          value={csat == null ? "—" : `${csat.toFixed(1)} / 5`}
          icon={CheckCircle2}
          tone="success"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setStatus(f.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
              status === f.id ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {f.label}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ref, subject or email…"
          className="input h-9 w-full sm:w-64"
        />
      </div>

      {error ? (
        <EmptyState icon={MessageCircle} title="Could not load tickets" description={error} />
      ) : busy ? (
        <div className="py-16 text-center text-sm text-ink-3">
          <Loader2 className="mx-auto mb-2 size-5 animate-spin" /> Loading tickets…
        </div>
      ) : !rows.length ? (
        <EmptyState
          icon={MessageCircle}
          title="No tickets"
          description={
            status === "all"
              ? "Nothing has been raised yet. When a member opens a ticket it appears here."
              : `No ${status} tickets.`
          }
        />
      ) : (
        <Table head={["Ref", "Subject", "Requester", "Priority", "Status", "Opened", ""]}>
          {rows.map((t) => (
            <tr key={t.id} className="hover:bg-card-2/50">
              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[12px] font-semibold">{t.ref}</td>
              <td className="max-w-[22rem] truncate px-4 py-2.5 font-medium">{t.subject}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">
                {t.requesterName ?? t.requesterEmail ?? "—"}
              </td>
              <td className="px-4 py-2.5">
                <Pill tone={PRIORITY_TONE[t.priority]}>{t.priority}</Pill>
              </td>
              <td className="px-4 py-2.5">
                <Pill tone={STATUS_TONE[t.status]}>{t.status}</Pill>
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{when(t.createdAt)}</td>
              <td className="px-4 py-2.5 text-right">
                <button onClick={() => setOpen(t)} className={btn("soft", "sm")}>
                  Open
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {open && (
        <TicketDrawer
          ticket={open}
          mayWrite={mayWrite}
          onClose={() => setOpen(null)}
          onChanged={() => void load()}
        />
      )}
      {creating && (
        <NewTicketModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------ one ticket ------------------------------- */

function TicketDrawer({
  ticket,
  mayWrite,
  onClose,
  onChanged,
}: {
  ticket: SupportTicket;
  mayWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [busy, setBusy] = useState(true);
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setMessages(await listTicketMessages(ticket.id));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not load the conversation", "danger");
    } finally {
      setBusy(false);
    }
  }, [ticket.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    if (!reply.trim() || sending) return;
    setSending(true);
    try {
      await addTicketMessage(ticket.id, reply, internal);
      setReply("");
      await load();
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not send", "danger");
    } finally {
      setSending(false);
    }
  }

  async function setStatus(status: TicketStatus) {
    try {
      await updateTicket(ticket.id, { status });
      toast(`Ticket ${status}`, "success");
      onChanged();
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not update", "danger");
    }
  }

  return (
    <Modal open onClose={onClose} title={`${ticket.ref} · ${ticket.subject}`} size="lg">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
          <Pill tone={PRIORITY_TONE[ticket.priority]}>{ticket.priority}</Pill>
          <Pill tone={STATUS_TONE[ticket.status]}>{ticket.status}</Pill>
          <span>{ticket.requesterName ?? ticket.requesterEmail ?? "Unknown requester"}</span>
          <span>· opened {when(ticket.createdAt)}</span>
        </div>

        <Panel title="Conversation" sub={busy ? "Loading…" : `${messages.length} message(s)`}>
          <div className="max-h-[22rem] space-y-2 overflow-y-auto">
            {!busy && !messages.length && (
              <p className="py-6 text-center text-[12px] text-ink-3">Nothing on this ticket yet.</p>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "rounded-xl px-3 py-2 text-[13px]",
                  m.internal ? "border border-warning/30 bg-warning/5" : "bg-card-2",
                )}
              >
                <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
                  {m.authorName ?? "Someone"}
                  {m.internal && <Pill tone="warning">internal note</Pill>}
                  <span className="font-normal">· {when(m.createdAt)}</span>
                </p>
                <p className="whitespace-pre-wrap">{m.body}</p>
              </div>
            ))}
          </div>
        </Panel>

        {mayWrite && (
          <div className="space-y-2">
            <textarea
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={3}
              placeholder={internal ? "A note only staff can see…" : "Reply to the member…"}
              className="input w-full"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[12px] font-medium text-ink-2">
                <input
                  type="checkbox"
                  checked={internal}
                  onChange={(e) => setInternal(e.target.checked)}
                  className="size-4"
                />
                Internal note — the member never sees this
              </label>
              <div className="flex gap-2">
                {ticket.status !== "resolved" && (
                  <button onClick={() => void setStatus("resolved")} className={btn("soft", "sm")}>
                    <CheckCircle2 className="size-3.5" /> Resolve
                  </button>
                )}
                <button onClick={() => void send()} className={btn("primary", "sm")} disabled={sending || !reply.trim()}>
                  {sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------ new ticket ------------------------------- */

function NewTicketModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [email, setEmail] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("medium");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!subject.trim() || busy) return;
    setBusy(true);
    try {
      await createTicket({ subject, body, requesterEmail: email, priority });
      toast("Ticket raised", "success");
      onCreated();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not raise the ticket", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="New ticket">
      <div className="space-y-3">
        <Field label="Subject">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} className="input h-10 w-full" />
        </Field>
        <Field label="Member email" hint="Who this is on behalf of. Optional.">
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="input h-10 w-full" />
        </Field>
        <Field label="Priority">
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TicketPriority)}
            className="input h-10 w-full"
          >
            {(["low", "medium", "high", "urgent"] as TicketPriority[]).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="What happened">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} className="input w-full" />
        </Field>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className={btn("soft", "sm")}>Cancel</button>
          <button onClick={() => void save()} className={btn("primary", "sm")} disabled={busy || !subject.trim()}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Raise ticket
          </button>
        </div>
      </div>
    </Modal>
  );
}
