/* ---------------------------------------------------------------------------
   CRM leads — the data behind Admin → CRM.

   The section it serves rendered four pipeline columns mapping over `[]`, under
   KPIs hardcoded to "0" with "+8%" and "+2%" trend arrows beside them —
   fabricated movement on numbers nothing had measured. Everything here comes
   from `crm_leads` and `crm_lead_activities` (migration 0233).

   Win rate is null until there is something to divide by. A pipeline with no
   closed leads has an unknown win rate, not a 0% one.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export const LEAD_STAGES = ["new", "qualified", "proposal", "won", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const STAGE_LABEL: Record<LeadStage, string> = {
  new: "New",
  qualified: "Qualified",
  proposal: "Proposal",
  won: "Won",
  lost: "Lost",
};

export type Lead = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  city: string | null;
  source: string | null;
  stage: LeadStage;
  ownerId: string | null;
  ownerName: string | null;
  valuePaise: number;
  nextFollowUpAt: string | null;
  lastActivityAt: string;
  notes: string | null;
  createdAt: string;
};

export type LeadActivity = {
  id: string;
  leadId: string;
  actorName: string | null;
  kind: "note" | "call" | "email" | "meeting" | "stage_change";
  body: string | null;
  createdAt: string;
};

export type CrmStats = {
  openLeads: number;
  won: number;
  lost: number;
  /** Null until at least one lead has been closed either way. */
  winRate: number | null;
  followUpsDue: number;
  /** Total value sitting in stages that have not closed, in paise. */
  pipelinePaise: number;
};

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : null);

function toLead(raw: Row): Lead {
  const owner = raw.owner as Row | null;
  return {
    id: String(raw.id),
    name: String(raw.name ?? ""),
    email: s(raw.email),
    phone: s(raw.phone),
    company: s(raw.company),
    city: s(raw.city),
    source: s(raw.source),
    stage: (s(raw.stage) ?? "new") as LeadStage,
    ownerId: s(raw.owner_id),
    ownerName: owner ? (s(owner.name) ?? s(owner.handle)) : null,
    valuePaise: typeof raw.value_paise === "number" ? raw.value_paise : 0,
    nextFollowUpAt: s(raw.next_follow_up_at),
    lastActivityAt: String(raw.last_activity_at ?? ""),
    notes: s(raw.notes),
    createdAt: String(raw.created_at ?? ""),
  };
}

const SELECT = "*, owner:profiles!crm_leads_owner_id_fkey(name, handle)";

export async function listLeads(opts?: { stage?: LeadStage | "all"; search?: string }): Promise<Lead[]> {
  if (!supabase) return [];
  let q = supabase.from("crm_leads").select(SELECT).order("last_activity_at", { ascending: false });
  if (opts?.stage && opts.stage !== "all") q = q.eq("stage", opts.stage);
  const term = opts?.search?.trim();
  if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%,company.ilike.%${term}%`);
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => toLead(r as Row));
}

export function crmStats(leads: Lead[]): CrmStats {
  const now = Date.now();
  let won = 0, lost = 0, open = 0, due = 0, pipeline = 0;
  for (const l of leads) {
    if (l.stage === "won") won++;
    else if (l.stage === "lost") lost++;
    else {
      open++;
      pipeline += l.valuePaise;
    }
    if (l.nextFollowUpAt && Date.parse(l.nextFollowUpAt) <= now && l.stage !== "won" && l.stage !== "lost") {
      due++;
    }
  }
  const closed = won + lost;
  return {
    openLeads: open,
    won,
    lost,
    // Unknown, not zero, until something has actually closed.
    winRate: closed > 0 ? won / closed : null,
    followUpsDue: due,
    pipelinePaise: pipeline,
  };
}

export async function saveLead(
  input: Partial<Lead> & { name: string },
): Promise<Lead> {
  if (!supabase) throw new Error("Not connected");
  const { data: auth } = await supabase.auth.getUser();
  const row: Row = {
    name: input.name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    company: input.company?.trim() || null,
    city: input.city?.trim() || null,
    source: input.source?.trim() || null,
    stage: input.stage ?? "new",
    value_paise: input.valuePaise ?? 0,
    next_follow_up_at: input.nextFollowUpAt || null,
    notes: input.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("crm_leads").update(row).eq("id", input.id).select(SELECT).single();
    if (error) throw new Error(error.message);
    return toLead(data as Row);
  }

  row.created_by = auth.user?.id ?? null;
  row.owner_id = input.ownerId ?? auth.user?.id ?? null;
  const { data, error } = await supabase.from("crm_leads").insert(row).select(SELECT).single();
  if (error) throw new Error(error.message);
  return toLead(data as Row);
}

export async function moveLead(id: string, stage: LeadStage) {
  if (!supabase) throw new Error("Not connected");
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("crm_leads")
    .update({ stage, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
  // The move is the activity — recorded so the pipeline has a history rather
  // than only a current state, and so last_activity_at moves with it.
  await supabase.from("crm_lead_activities").insert({
    lead_id: id,
    actor_id: auth.user?.id ?? null,
    kind: "stage_change",
    body: `Moved to ${STAGE_LABEL[stage]}`,
  });
}

export async function deleteLead(id: string) {
  if (!supabase) throw new Error("Not connected");
  const { error } = await supabase.from("crm_leads").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function listActivities(leadId: string): Promise<LeadActivity[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("crm_lead_activities")
    .select("id, lead_id, kind, body, created_at, actor:profiles(name, handle)")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((raw) => {
    const r = raw as Row;
    const a = r.actor as Row | null;
    return {
      id: String(r.id),
      leadId: String(r.lead_id),
      actorName: a ? (s(a.name) ?? s(a.handle)) : null,
      kind: (s(r.kind) ?? "note") as LeadActivity["kind"],
      body: s(r.body),
      createdAt: String(r.created_at ?? ""),
    };
  });
}

export async function addActivity(leadId: string, kind: LeadActivity["kind"], body: string) {
  if (!supabase) throw new Error("Not connected");
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("crm_lead_activities").insert({
    lead_id: leadId,
    actor_id: auth.user?.id ?? null,
    kind,
    body: body.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export function leadsCsv(rows: Lead[]): string {
  const head = ["Name", "Company", "Email", "Phone", "City", "Source", "Stage", "Value (₹)", "Owner", "Created"];
  const body = rows.map((l) => [
    l.name, l.company ?? "", l.email ?? "", l.phone ?? "", l.city ?? "",
    l.source ?? "", l.stage, (l.valuePaise / 100).toFixed(2), l.ownerName ?? "", l.createdAt,
  ]);
  return [head, ...body]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}
