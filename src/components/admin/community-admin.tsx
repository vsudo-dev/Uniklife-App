"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquare,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  UsersRound,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  addCommunityMember,
  communityInviteUrl,
  removeCommunityMember,
  searchProfiles,
  setCommunityMemberRole,
  type ProfileHit,
} from "@/lib/community-ops";
import { communityPathSlug } from "@/lib/entities";
import type { Community } from "@/lib/mock";
import { deleteCommunity, toast, updateCommunity } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

type AdminStatus = "active" | "suspended" | "archived";

type AdminCommunity = Community & {
  ownerId?: string;
  ownerName?: string;
  adminStatus: AdminStatus;
  createdAt?: string;
  memberCountNum: number;
  /** Official. Only staff can set it — enforced by a trigger, not by this screen. */
  verified?: boolean;
  /** Staff visibility switch — true = hidden from member-facing lists. */
  hidden?: boolean;
  /** The district this community is the official one for; imported users are tagged in. */
  district?: string;
};

type MemberRow = {
  userId: string;
  role: string;
  name: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  trust?: number;
};

function mapRow(r: Record<string, unknown>): AdminCommunity {
  const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  const meta = (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Record<string, unknown>;
  const adminStatus = (meta.admin_status === "suspended" || meta.admin_status === "archived"
    ? meta.admin_status
    : "active") as AdminStatus;
  const slug = s(r.slug) || s(r.id);
  const count = n(r.member_count);
  return {
    id: s(r.id),
    slug,
    name: s(r.name),
    members: String(count),
    memberCountNum: count,
    category: s(r.category, "Community"),
    type: s(r.type, "Industry"),
    blurb: s(r.blurb),
    grad: "from-community/30 to-msg/20",
    location: s(r.location) || undefined,
    founded: s(r.founded) || undefined,
    trust: n(r.trust_score) || undefined,
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    ownerId: s(r.owner_id) || undefined,
    adminStatus,
    verified: r.verified === true,
    hidden: r.hidden === true,
    district: s(r.district) || undefined,
    createdAt: s(r.created_at) || undefined,
    membership:
      s(r.membership) === "approval_required"
        ? "Approval Required"
        : s(r.membership) === "invite_only"
          ? "Invite Only"
          : s(r.membership) === "paid"
            ? "Paid"
            : "Public",
  };
}

const STATUS_TONE: Record<AdminStatus, Tone> = {
  active: "success",
  suspended: "danger",
  archived: "muted",
};

export function CommunityAdmin() {
  const [rows, setRows] = useState<AdminCommunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminCommunity | null>(null);
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let { data, error } = await supabase
      .from("communities")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      const fallback = await supabase.from("communities").select("*").order("created_at", { ascending: false }).limit(200);
      data = fallback.data;
      error = fallback.error;
    }
    if (error || !data) {
      setRows([]);
      setLoading(false);
      if (error) toast(error.message, "danger");
      return;
    }
    const mapped = data.map((r) => mapRow(r as Record<string, unknown>));
    // Resolve owner names
    const ownerIds = [...new Set(mapped.map((c) => c.ownerId).filter(Boolean))] as string[];
    if (ownerIds.length && supabase) {
      const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ownerIds);
      const byId = new Map((profiles ?? []).map((p) => [String((p as { id: string }).id), String((p as { name?: string }).name ?? "—")]));
      for (const c of mapped) {
        if (c.ownerId) c.ownerName = byId.get(c.ownerId) ?? "—";
      }
    }
    setRows(mapped);
    setSelected((sel) => (sel ? mapped.find((c) => c.id === sel.id) ?? null : null));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const ch = client
      .channel("admin-communities")
      .on("postgres_changes", { event: "*", schema: "public", table: "communities" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_members" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter(
      (c) =>
        c.name.toLowerCase().includes(t) ||
        (c.category || "").toLowerCase().includes(t) ||
        (c.ownerName || "").toLowerCase().includes(t) ||
        (c.location || "").toLowerCase().includes(t),
    );
  }, [rows, q]);

  const totalMembers = rows.reduce((n, c) => n + c.memberCountNum, 0);
  const suspended = rows.filter((c) => c.adminStatus === "suspended").length;
  const archived = rows.filter((c) => c.adminStatus === "archived").length;

  if (selected) {
    return (
      <AdminCommunityDetail
        community={selected}
        onBack={() => setSelected(null)}
        onChanged={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Community management"
        sub="Live communities — members, status, moderation"
        actions={
          <>
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Refresh
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => setCreateOpen(true)}>
              <BadgeCheck className="size-3.5" /> New official community
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Communities" value={loading ? "…" : String(rows.length)} icon={UsersRound} tone="info" />
        <Kpi label="Members (sum)" value={loading ? "…" : String(totalMembers)} icon={Users} tone="brand" />
        <Kpi label="Suspended" value={loading ? "…" : String(suspended)} icon={ShieldAlert} tone="danger" />
        <Kpi label="Archived" value={loading ? "…" : String(archived)} icon={Archive} tone="muted" />
      </div>

      <input
        className="input input-search-sm max-w-md"
        style={{ paddingLeft: "0.875rem" }}
        placeholder="Search name, owner, category, city…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading communities…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {rows.length === 0
            ? "No communities yet. Users can create them from the app."
            : "No communities match your search."}
        </div>
      ) : (
        <Table head={["Community", "District", "Owner", "Members", "Category", "Status", "Actions"]}>
          {filtered.map((c) => (
            <tr key={c.id} className="cursor-pointer hover:bg-card-2/50" onClick={() => setSelected(c)}>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={c.name} src={c.avatarUrl} size={30} shape="squircle" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate font-semibold">
                      <span className="truncate">{c.name}</span>
                      {/* The one distinction that matters on this screen: platform-run
                          or member-run. Everything else is secondary to it. */}
                      {c.verified && (
                        <BadgeCheck className="size-3.5 shrink-0 text-brand" aria-label="Official" />
                      )}
                      {c.hidden && <Pill tone="muted">Hidden</Pill>}
                    </p>
                    <p className="truncate font-mono text-[10px] text-ink-3">{c.slug}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5 text-[12px]">
                {c.district ? (
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                    {c.district}
                  </span>
                ) : (
                  <span className="text-ink-3">—</span>
                )}
              </td>
              <td className="px-4 py-2.5 text-[12px] text-ink-2">{c.ownerName ?? "—"}</td>
              <td className="px-4 py-2.5 font-semibold tabular-nums">{c.memberCountNum}</td>
              <td className="px-4 py-2.5 text-[12px] text-ink-2">{c.category}</td>
              <td className="px-4 py-2.5">
                <Pill tone={STATUS_TONE[c.adminStatus]}>{c.adminStatus}</Pill>
              </td>
              <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                <button type="button" className={btn("soft", "sm")} onClick={() => setSelected(c)}>
                  Manage
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <NewOfficialCommunityModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void load()}
      />
    </div>
  );
}

/* -------------------------------- detail ---------------------------------- */

function AdminCommunityDetail({
  community,
  onBack,
  onChanged,
}: {
  community: AdminCommunity;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState<AdminStatus>(community.adminStatus);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  /**
   * Official status and district.
   *
   * Optimistic, and reverted on failure, because the RPC can legitimately refuse — a
   * district already claimed by another official community is the common case, and it
   * comes back naming the community that holds it.
   */
  const [official, setOfficialState] = useState(community.verified === true);
  const [districtValue, setDistrictValue] = useState(community.district ?? "");
  const [districtDraft, setDistrictDraft] = useState(community.district ?? "");
  const [verifyBusy, setVerifyBusy] = useState(false);
  /** Directory visibility — same optimistic-with-revert shape as `official`. */
  const [hidden, setHiddenState] = useState(community.hidden === true);
  const [hiddenBusy, setHiddenBusy] = useState(false);

  async function setHiddenFlag(next: boolean) {
    setHiddenBusy(true);
    setHiddenState(next);
    const { setCommunityHidden } = await import("@/lib/community-official");
    const res = await setCommunityHidden(community.id, next);
    setHiddenBusy(false);
    if (res.error) {
      setHiddenState(!next);
      toast(res.error, "danger");
      return;
    }
    toast(
      next
        ? `${community.name} is hidden from members`
        : `${community.name} is visible to members`,
      "success",
    );
    onChanged();
  }

  async function setOfficial(next: boolean) {
    setVerifyBusy(true);
    setOfficialState(next);
    const { setCommunityOfficial } = await import("@/lib/community-official");
    // Turning it off clears the district too: a district held by a community nobody
    // treats as official is a claim that blocks the real one from being created.
    const res = await setCommunityOfficial(community.id, next, next ? districtValue : "");
    setVerifyBusy(false);
    if (res.error) {
      setOfficialState(!next);
      toast(res.error, "danger");
      return;
    }
    if (!next) {
      setDistrictValue("");
      setDistrictDraft("");
    }
    toast(next ? `${community.name} is now Official` : `${community.name} is no longer Official`, next ? "success" : "info");
    onChanged();
  }

  async function saveDistrict() {
    const next = districtDraft.trim();
    setVerifyBusy(true);
    const { setCommunityOfficial } = await import("@/lib/community-official");
    const res = await setCommunityOfficial(community.id, true, next);
    setVerifyBusy(false);
    if (res.error) {
      setDistrictDraft(districtValue);
      toast(res.error, "danger");
      return;
    }
    setDistrictValue(next);
    toast(next ? `Official community for ${next}` : "District cleared", "success");
    onChanged();
  }

  const loadMembers = useCallback(async () => {
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(community.id)) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    setLoadingMembers(true);
    const { data: mem } = await supabase
      .from("community_members")
      .select("user_id, role")
      .eq("community_id", community.id);
    if (!mem?.length) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    const ids = mem.map((m) => String((m as { user_id: string }).user_id));
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, company, city, avatar_url, trust_score")
      .in("id", ids);
    const byId = new Map((profiles ?? []).map((p) => [String((p as { id: string }).id), p as Record<string, unknown>]));
    setMembers(
      mem.map((m) => {
        const row = m as { user_id: string; role: string };
        const p = byId.get(row.user_id) ?? {};
        return {
          userId: row.user_id,
          role: row.role,
          name: String(p.name ?? "Member"),
          company: p.company ? String(p.company) : undefined,
          city: p.city ? String(p.city) : undefined,
          avatarUrl: p.avatar_url ? String(p.avatar_url) : undefined,
          trust: typeof p.trust_score === "number" ? p.trust_score : undefined,
        };
      }),
    );
    setLoadingMembers(false);
  }, [community.id]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  async function setAdminStatus(next: AdminStatus) {
    if (!supabase) return;
    setBusy(true);
    const { data: cur } = await supabase.from("communities").select("metadata").eq("id", community.id).maybeSingle();
    const meta = {
      ...((cur?.metadata && typeof cur.metadata === "object" ? cur.metadata : {}) as object),
      admin_status: next,
    };
    const { error } = await supabase
      .from("communities")
      .update({ metadata: meta, updated_at: new Date().toISOString() })
      .eq("id", community.id);
    setBusy(false);
    if (error) {
      toast(error.message, "danger");
      return;
    }
    setStatus(next);
    toast(`Community ${next}`, next === "active" ? "success" : "info");
    onChanged();
  }

  async function onDelete() {
    setBusy(true);
    const ok = await deleteCommunity(community.id);
    setBusy(false);
    if (ok) {
      setDeleteOpen(false);
      onChanged();
      onBack();
    }
  }

  const publicHref = `/community/${communityPathSlug(community)}`;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All communities
      </button>

      <div className="card overflow-hidden">
        <div className="relative h-16 bg-gradient-to-br from-community/30 to-msg/20">
          {community.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={community.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}
        </div>
        <div className="p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar name={community.name} src={community.avatarUrl} size={56} shape="squircle" className="-mt-10 ring-4 ring-card" />
            <div className="flex flex-wrap gap-2">
              {status === "suspended" ? (
                <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                  Unsuspend
                </button>
              ) : (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("suspended")}>
                  <Ban className="size-3.5 text-danger" /> Suspend
                </button>
              )}
              {status !== "archived" ? (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("archived")}>
                  <Archive className="size-3.5" /> Archive
                </button>
              ) : (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                  Restore
                </button>
              )}
              <button type="button" className={btn("soft", "sm")} onClick={() => setEditOpen(true)}>
                <Pencil className="size-3.5" /> Edit
              </button>
              <button type="button" className={btn("soft", "sm")} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="size-3.5 text-danger" />
              </button>
            </div>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-base font-extrabold">
            {community.name}
            {official && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand">
                <BadgeCheck className="size-3" /> Official
              </span>
            )}
            <Pill tone={STATUS_TONE[status]}>{status}</Pill>
          </p>
          <p className="text-[12px] text-ink-3">
            {community.category} · {community.memberCountNum} members · {community.location || "—"} · Owner:{" "}
            {community.ownerName || "—"}
            {districtValue ? ` · District: ${districtValue}` : ""}
          </p>

          {/* Official + district, together, because the district only means anything
              while the community is official — that is the condition the importer
              matches on. */}
          <div className="mt-3 space-y-2 rounded-xl bg-card-2 p-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-[12px]">
                <span className="font-semibold">Official community</span>
                <span className="block text-[11px] text-ink-3">
                  Shows members a verified badge. Platform-run, not member-run.
                </span>
              </span>
              <Switch
                on={official}
                disabled={verifyBusy}
                label="Official community"
                onToggle={() => void setOfficial(!official)}
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-[12px]">
                <span className="font-semibold">Visible to members</span>
                <span className="block text-[11px] text-ink-3">
                  Off hides it from every member-facing list. Members and
                  auto-joins keep accumulating; nothing is deleted.
                </span>
              </span>
              <Switch
                on={!hidden}
                disabled={hiddenBusy}
                label="Visible to members"
                onToggle={() => void setHiddenFlag(!hidden)}
              />
            </label>
            <div className="flex items-end gap-2">
              <Field
                label="District"
                hint={official ? "Members whose city or business is in this district join automatically" : "Set once the community is official"}
              >
                <input
                  className="input py-1.5 text-[12px]"
                  value={districtDraft}
                  disabled={!official || verifyBusy}
                  onChange={(e) => setDistrictDraft(e.target.value)}
                  placeholder="Ernakulam"
                />
              </Field>
              <button
                type="button"
                className={btn("soft", "sm", "mb-0.5 disabled:opacity-40")}
                disabled={!official || verifyBusy || districtDraft.trim() === (districtValue ?? "")}
                onClick={() => void saveDistrict()}
              >
                Save
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-3">
            <a href={publicHref} target="_blank" rel="noreferrer" className={btn("soft", "sm")}>
              <ExternalLink className="size-3.5" /> Open public page
            </a>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={() => {
                void navigator.clipboard?.writeText(communityInviteUrl(communityPathSlug(community)));
                toast("Invite link copied", "success");
              }}
            >
              Copy invite link
            </button>
            <button type="button" className={btn("community", "sm")} onClick={() => setAddOpen(true)}>
              <UserPlus className="size-3.5" /> Add member
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Members" value={String(members.length || community.memberCountNum)} icon={Users} tone="brand" />
        <Kpi label="Trust" value={community.trust != null ? String(community.trust) : "—"} icon={CheckCircle2} tone="success" />
        <Kpi label="Type" value={community.type || "—"} icon={UsersRound} tone="info" />
        <Kpi
          label="Created"
          value={
            community.createdAt
              ? new Date(community.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" })
              : "—"
          }
          icon={Clock}
          tone="muted"
        />
      </div>

      <Tabs
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <div className="space-y-3">
                <Panel title="About">
                  <p className="text-[13px] leading-relaxed text-ink-2">{community.blurb || "No description."}</p>
                </Panel>
                <Panel title="Details">
                  <div className="grid gap-x-6 text-[13px] sm:grid-cols-2">
                    <DetailRow k="Slug" v={<code className="font-mono text-[11px]">{community.slug}</code>} />
                    <DetailRow k="ID" v={<code className="font-mono text-[10px] text-ink-3">{community.id}</code>} />
                    <DetailRow k="Membership" v={community.membership || "Public"} />
                    <DetailRow k="Owner" v={community.ownerName || "—"} />
                    <DetailRow k="Category" v={community.category || "—"} />
                    <DetailRow k="Location" v={community.location || "—"} />
                  </div>
                </Panel>
              </div>
            ),
          },
          {
            id: "members",
            label: "Members",
            badge: members.length || undefined,
            content: (
              <AdminMembers
                communityId={community.id}
                members={members}
                loading={loadingMembers}
                onAdd={() => setAddOpen(true)}
                onChanged={() => void loadMembers()}
              />
            ),
          },
          {
            id: "settings",
            label: "Settings",
            content: (
              <div className="space-y-3">
                <Panel title="Moderation">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                      Set active
                    </button>
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("suspended")}>
                      Suspend
                    </button>
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("archived")}>
                      Archive
                    </button>
                  </div>
                </Panel>
                <div className="card border border-danger/25 bg-danger/5 p-4">
                  <p className="text-[13px] font-bold text-danger">Danger zone</p>
                  <p className="mt-1 text-[11px] text-ink-3">Soft-delete community (hidden from public lists).</p>
                  <button type="button" className={btn("soft", "sm", "mt-2 text-danger")} onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="size-3.5" /> Delete community
                  </button>
                </div>
              </div>
            ),
          },
        ]}
      />

      <AddMemberModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        communityId={community.id}
        existing={new Set(members.map((m) => m.userId))}
        onAdded={() => {
          void loadMembers();
          onChanged();
        }}
      />

      <EditModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        community={community}
        onSaved={() => {
          onChanged();
          setEditOpen(false);
        }}
      />

      <DeleteModal
        open={deleteOpen}
        name={community.name}
        busy={busy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void onDelete()}
      />
    </div>
  );
}

function AdminMembers({
  communityId,
  members,
  loading,
  onAdd,
  onChanged,
}: {
  communityId: string;
  members: MemberRow[];
  loading: boolean;
  onAdd: () => void;
  onChanged: () => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading members…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button type="button" className={btn("community", "sm")} onClick={onAdd}>
          <UserPlus className="size-3.5" /> Add member
        </button>
      </div>
      {members.length === 0 ? (
        <div className="card p-8 text-center text-[13px] text-ink-3">No members yet.</div>
      ) : (
        <Table head={["Member", "Role", "Trust", "Actions"]}>
          {members.map((m) => (
            <tr key={m.userId}>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={m.name} src={m.avatarUrl} size={30} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.name}</p>
                    <p className="truncate text-[11px] text-ink-3">{[m.company, m.city].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5">
                {m.role === "owner" ? (
                  <Pill tone="warning">owner</Pill>
                ) : (
                  <select
                    className="input h-8 w-28 py-0 text-[11px] font-semibold capitalize"
                    value={m.role === "admin" || m.role === "moderator" ? m.role : "member"}
                    onChange={async (e) => {
                      const role = e.target.value as "member" | "moderator" | "admin";
                      const { error } = await setCommunityMemberRole(communityId, m.userId, role);
                      if (error) toast(error, "danger");
                      else {
                        toast(`${m.name} → ${role}`, "success");
                        onChanged();
                      }
                    }}
                  >
                    <option value="member">member</option>
                    <option value="moderator">moderator</option>
                    <option value="admin">admin</option>
                  </select>
                )}
              </td>
              <td className="px-4 py-2.5 font-semibold">{m.trust ?? "—"}</td>
              <td className="px-4 py-2.5">
                <div className="flex justify-end gap-1.5">
                  {m.role !== "owner" ? (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: "Remove member?",
                          description: "They’ll lose access to private community content until invited again.",
                          detail: m.name,
                          confirmLabel: "Remove member",
                          tone: "danger",
                        });
                        if (!ok) return;
                        const { error } = await removeCommunityMember(communityId, m.userId);
                        if (error) toast(error, "danger");
                        else {
                          toast("Member removed", "info");
                          onChanged();
                        }
                      }}
                    >
                      <Ban className="size-3.5 text-danger" />
                    </button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function AddMemberModal({
  open,
  onClose,
  communityId,
  existing,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  communityId: string;
  existing: Set<string>;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([]);
      return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      void searchProfiles(q).then((rows) => {
        if (!active) return;
        setHits(rows.filter((r) => !existing.has(r.id)));
        setSearching(false);
      });
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [q, open, existing]);

  return (
    <Modal open={open} onClose={onClose} title="Add member" sub="Search profiles and invite" size="lg">
      <div className="space-y-3">
        <input
          className="input"
          placeholder="Search name, email, company…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        {searching ? <p className="text-[12px] text-ink-3">Searching…</p> : null}
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {hits.map((p) => (
            <div key={p.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <Avatar name={p.name} src={p.avatarUrl} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{p.name}</p>
                <p className="truncate text-[11px] text-ink-3">{p.email || p.company || "—"}</p>
              </div>
              <button
                type="button"
                className={btn("community", "sm")}
                onClick={async () => {
                  const { error } = await addCommunityMember(communityId, p.id);
                  if (error) toast(error, "danger");
                  else {
                    toast(`${p.name} added`, "success");
                    onAdded();
                    setHits((h) => h.filter((x) => x.id !== p.id));
                  }
                }}
              >
                <UserPlus className="size-3.5" /> Add
              </button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function EditModal({
  open,
  onClose,
  community,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  community: AdminCommunity;
  onSaved: () => void;
}) {
  const [name, setName] = useState(community.name);
  const [blurb, setBlurb] = useState(community.blurb ?? "");
  const [category, setCategory] = useState(community.category ?? "");
  const [location, setLocation] = useState(community.location ?? "");

  useEffect(() => {
    if (!open) return;
    setName(community.name);
    setBlurb(community.blurb ?? "");
    setCategory(community.category ?? "");
    setLocation(community.location ?? "");
  }, [open, community]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit community"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "md", "flex-1")}
            onClick={() => {
              updateCommunity(community.id, {
                name: name.trim(),
                blurb: blurb.trim(),
                category: category.trim(),
                location: location.trim(),
              });
              onSaved();
            }}
          >
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea className="input min-h-24 resize-y" value={blurb} onChange={(e) => setBlurb(e.target.value)} />
        </Field>
        <Field label="Category">
          <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
        <Field label="Location">
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function DeleteModal({
  open,
  name,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [confirm, setConfirm] = useState("");
  useEffect(() => {
    if (open) setConfirm("");
  }, [open]);
  const ok = confirm.trim() === name;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete community?"
      sub="Soft-deletes the community (hidden from public lists)."
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!ok || busy}
            onClick={onConfirm}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Trash2 className="size-4" /> {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      }
    >
      <Field label={`Type “${name}” to confirm`}>
        <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={name} />
      </Field>
    </Modal>
  );
}

function DetailRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line py-2 last:border-0">
      <span className="text-ink-3">{k}</span>
      <span className="max-w-[65%] text-right font-medium">{v}</span>
    </div>
  );
}

/**
 * Creates a community that is official from the moment it exists.
 *
 * The district field is the important one and the reason this dialog exists: it is
 * what binds a community to a district so the user importer can tag people into it.
 * Districts that already have an official community are listed, because the failure
 * mode here is importing 4,000 users for a district whose community was never created
 * — they import fine and simply join nothing.
 */
function NewOfficialCommunityModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");
  const [category, setCategory] = useState("Business");
  const [blurb, setBlurb] = useState("");
  const [saving, setSaving] = useState(false);
  const [taken, setTaken] = useState<{ district: string; name: string }[]>([]);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDistrict("");
    setCategory("Business");
    setBlurb("");
    void import("@/lib/community-official").then(async ({ listOfficialDistricts }) => {
      setTaken(await listOfficialDistricts());
    });
  }, [open]);

  const clash = taken.find(
    (t) => t.district.trim().toLowerCase() === district.trim().toLowerCase(),
  );

  async function save() {
    setSaving(true);
    try {
      const { createOfficialCommunity } = await import("@/lib/community-official");
      const res = await createOfficialCommunity({
        name,
        district: district.trim() || undefined,
        category,
        blurb,
      });
      if (res.error) {
        toast(res.error, "danger");
        return;
      }
      toast(
        district.trim()
          ? `${name} created — official community for ${district.trim()}`
          : `${name} created as an official community`,
        "success",
      );
      onCreated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New official community"
      sub="Verified on creation. Members see it marked Official."
    >
      <div className="space-y-3">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ernakulam Business Network"
          />
        </Field>

        <Field
          label="District"
          hint="Optional — imported users from this district join automatically"
        >
          <input
            className={cn("input", clash && "border-danger/50")}
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder="Ernakulam"
          />
        </Field>
        {clash && (
          <p className="text-[11px] font-semibold text-danger">
            {clash.name} is already the official community for {clash.district}.
          </p>
        )}

        <Field label="Category">
          <input
            className="input"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Business"
          />
        </Field>

        <Field label="Description" hint="Optional">
          <textarea
            className="input min-h-20 resize-y"
            value={blurb}
            onChange={(e) => setBlurb(e.target.value)}
            placeholder="What this community is for."
          />
        </Field>

        {taken.length > 0 && (
          <div className="rounded-xl bg-card-2 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">
              Districts already covered
            </p>
            <p className="mt-1 text-[11px] text-ink-2">
              {taken.map((t) => t.district).join(" · ")}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("soft", "md")} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !name.trim() || !!clash}
            className={btn("primary", "md", "disabled:opacity-40")}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />}
            Create
          </button>
        </div>
      </div>
    </Modal>
  );
}
