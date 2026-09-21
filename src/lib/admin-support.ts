/* ---------------------------------------------------------------------------
   Support tickets — the data behind Admin → Support.

   The section it serves used to read `TICKETS: Ticket[] = []`, so the table
   rendered its empty state permanently while the KPIs above it showed the
   literal strings "0" and "—". Everything here comes from `support_tickets`
   and `support_ticket_messages` (migration 0233).

   Counts that have no denominator stay null and render as "—". An average
   first-reply time over zero replied tickets is unknown, not zero, and the
   whole point of replacing this section is to stop it stating things that were
   never measured.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type TicketPriority = "low" | "medium" | "high" | "urgent";
export type TicketStatus = "open" | "pending" | "resolved" | "closed";

export type SupportTicket = {
  id: string;
  ref: string;
  subject: string;
  requesterId: string | null;
  requesterEmail: string | null;
  requesterName: string | null;
  priority: TicketPriority;
  status: TicketStatus;
  assignedTo: string | null;
  assigneeName: string | null;
  firstReplyAt: string | null;
  resolvedAt: string | null;
  csat: number | null;
  createdAt: string;
  updatedAt: string;
};

export type TicketMessage = {
  id: string;
  ticketId: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  internal: boolean;
  createdAt: string;
};

export type SupportStats = {
  open: number;
  pending: number;
  resolved: number;
  /** Null when nothing has been replied to yet — unknown, not zero. */
  avgFirstReplyMins: number | null;
  /** Null when no ticket has been rated. */
  csat: number | null;
};

type Row = Record<string, unknown>;

const s = (v: unknown) => (typeof v === "string" ? v : null);

function personName(rel: unknown): string | null {
  if (!rel || typeof rel !== "object") return null;
  const r = rel as Row;
  return s(r.name) ?? s(r.handle);
}

function toTicket(r: Row): SupportTicket {
  return {
    id: String(r.id),
    ref: String(r.ref ?? ""),
    subject: String(r.subject ?? ""),
    requesterId: s(r.requester_id),
    requesterEmail: s(r.requester_email),
    requesterName: personName(r.requester),
    priority: (s(r.priority) ?? "medium") as TicketPriority,
    status: (s(r.status) ?? "open") as TicketStatus,
    assignedTo: s(r.assigned_to),
    assigneeName: personName(r.assignee),
    firstReplyAt: s(r.first_reply_at),
    resolvedAt: s(r.resolved_at),
    csat: typeof r.csat === "number" ? r.csat : null,
    createdAt: String(r.created_at ?? ""),
    updatedAt: String(r.updated_at ?? ""),
  };
}

const SELECT =
  "id, ref, subject, requester_id, requester_email, priority, status, assigned_to," +
  " first_reply_at, resolved_at, csat, created_at, updated_at," +
  " requester:profiles!support_tickets_requester_id_fkey(name, handle)," +
  " assignee:profiles!support_tickets_assigned_to_fkey(name, handle)";

export async function listTickets(opts?: {
  status?: TicketStatus | "all";
  search?: string;
  limit?: number;
}): Promise<SupportTicket[]> {
  if (!supabase) return [];
  let q = supabase.from("support_tickets").select(SELECT).order("created_at", { ascending: false });
  if (opts?.status && opts.status !== "all") q = q.eq("status", opts.status);
  const term = opts?.search?.trim();
  if (term) q = q.or(`subject.ilike.%${term}%,ref.ilike.%${term}%,requester_email.ilike.%${term}%`);
  const { data, error } = await q.limit(opts?.limit ?? 200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => toTicket(r as unknown as Row));
}

export async function ticketStats(): Promise<SupportStats> {
  const empty: SupportStats = { open: 0, pending: 0, resolved: 0, avgFirstReplyMins: null, csat: null };
  if (!supabase) return empty;

  const { data, error } = await supabase
    .from("support_tickets")
    .select("status, created_at, first_reply_at, csat")
    .limit(5000);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];

  let open = 0, pending = 0, resolved = 0;
  const replyMins: number[] = [];
  const scores: number[] = [];

  for (const r of rows) {
    const st = s(r.status);
    if (st === "open") open++;
    else if (st === "pending") pending++;
    else if (st === "resolved" || st === "closed") resolved++;

    const first = s(r.first_reply_at);
    const made = s(r.created_at);
    if (first && made) {
      const mins = (Date.parse(first) - Date.parse(made)) / 60000;
      if (Number.isFinite(mins) && mins >= 0) replyMins.push(mins);
    }
    if (typeof r.csat === "number") scores.push(r.csat);
  }

  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    open,
    pending,
    resolved,
    avgFirstReplyMins: mean(replyMins),
    csat: mean(scores),
  };
}

export async function listTicketMessages(ticketId: string): Promise<TicketMessage[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("support_ticket_messages")
    .select("id, ticket_id, author_id, body, internal, created_at, author:profiles(name, handle)")
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((raw) => {
    const r = raw as unknown as Row;
    return {
      id: String(r.id),
      ticketId: String(r.ticket_id),
      authorId: s(r.author_id),
      authorName: personName(r.author),
      body: String(r.body ?? ""),
      internal: r.internal === true,
      createdAt: String(r.created_at ?? ""),
    };
  });
}

export async function createTicket(input: {
  subject: string;
  body: string;
  requesterEmail?: string | null;
  priority?: TicketPriority;
}): Promise<SupportTicket> {
  if (!supabase) throw new Error("Not connected");
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id ?? null;

  const { data, error } = await supabase
    .from("support_tickets")
    .insert({
      subject: input.subject.trim(),
      requester_id: uid,
      requester_email: input.requesterEmail?.trim() || auth.user?.email || null,
      priority: input.priority ?? "medium",
    })
    .select(SELECT)
    .single();
  if (error) throw new Error(error.message);

  const ticket = toTicket(data as unknown as Row);
  // The opening message is the ticket's body. Written separately so the whole
  // conversation, including this first line, lives in one table.
  if (input.body.trim()) {
    await addTicketMessage(ticket.id, input.body, false);
  }
  return ticket;
}

export async function addTicketMessage(ticketId: string, body: string, internal: boolean) {
  if (!supabase) throw new Error("Not connected");
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("support_ticket_messages").insert({
    ticket_id: ticketId,
    author_id: auth.user?.id ?? null,
    body: body.trim(),
    internal,
  });
  if (error) throw new Error(error.message);
}

export async function updateTicket(
  id: string,
  patch: Partial<Pick<SupportTicket, "status" | "priority" | "assignedTo" | "csat">>,
) {
  if (!supabase) throw new Error("Not connected");
  const row: Row = { updated_at: new Date().toISOString() };
  if (patch.status) {
    row.status = patch.status;
    // Stamped when it happens, cleared if it is reopened — so "resolved" always
    // means there is a real timestamp behind it.
    row.resolved_at =
      patch.status === "resolved" || patch.status === "closed" ? new Date().toISOString() : null;
  }
  if (patch.priority) row.priority = patch.priority;
  if (patch.assignedTo !== undefined) row.assigned_to = patch.assignedTo;
  if (patch.csat !== undefined) row.csat = patch.csat;

  const { error } = await supabase.from("support_tickets").update(row).eq("id", id);
  if (error) throw new Error(error.message);
}

export function ticketsCsv(rows: SupportTicket[]): string {
  const head = ["Ref", "Subject", "Requester", "Priority", "Status", "Assignee", "Created", "Resolved"];
  const body = rows.map((t) => [
    t.ref,
    t.subject,
    t.requesterName ?? t.requesterEmail ?? "",
    t.priority,
    t.status,
    t.assigneeName ?? "",
    t.createdAt,
    t.resolvedAt ?? "",
  ]);
  return [head, ...body]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}
