"use client";

/**
 * Groups & channels — the staff console for messaging.
 *
 * THE ONE CHOICE THIS SCREEN IS ABOUT
 *
 * A group and a channel differ in exactly one column, `post_policy`, and the
 * create form says so in words rather than in jargon: "everyone can post"
 * against "only admins post, everyone reads". That is the first thing chosen
 * and it is chosen as a consequence, not as a label, because an admin picking
 * "channel" from a dropdown has not necessarily understood that they are
 * silencing two hundred people.
 *
 * WHAT IT WILL NOT DO
 *
 * Delete. There is no delete RPC in the database and that is deliberate — a
 * conversation holds other people's messages. Archiving stops posting and takes
 * the thread out of the list; every word survives. Removing a member is a soft
 * leave for the same reason, and the confirmation says so.
 *
 * A failed read is never rendered as an empty table. `loadMessagingAdmin()`
 * returns an `error`; when it is set the console says so and blanks its KPIs
 * rather than printing zeros that look like facts.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  Check,
  Crown,
  Hash,
  ImagePlus,
  Loader2,
  Pencil,
  Trash2,
  Lock,
  Megaphone,
  MessagesSquare,
  Plus,
  RefreshCw,
  Search,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/lib/store";
import { uploadCmsImage } from "@/lib/cms";
import { cn } from "@/lib/utils";
import {
  JOURNEY_STAGES,
  OPEN_AUDIENCE,
  describeAudience,
  journeyStage,
  type Audience,
  type JourneyKey,
} from "@/lib/uniklife";
import { AudiencePicker } from "@/components/admin/audience-picker";
import {
  addMembers,
  announce,
  createConversation,
  JOIN_POLICY_LABEL,
  JOIN_SOURCE_LABEL,
  loadConversationMembers,
  loadMessagingAdmin,
  removeMember,
  ROLE_LABEL,
  searchMemberDirectory,
  setConversationArchived,
  setMemberRole,
  since,
  updateConversation,
  POST_POLICY_LABEL,
  slugSuggestion,
  when,
  whenExact,
  type ConversationKind,
  type ConversationRow,
  type DirectoryPerson,
  type JoinPolicy,
  type MemberRole,
  type MemberRow,
  type MessagingAdminData,
  type PostPolicy,
} from "@/lib/messaging-admin";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

/* ------------------------------------------------------------ small parts -- */

function Note({ children, tone }: { children: React.ReactNode; tone?: "warning" | "danger" }) {
  return (
    <p
      className={cn(
        "text-[11px] leading-relaxed",
        tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink-3",
      )}
    >
      {children}
    </p>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-wrap items-start gap-3 border-danger/30 bg-danger/5 p-4">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger">
        <AlertCircle className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-danger">Could not read groups and channels</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">
          {message}. Nothing below is a real list — treat this screen as unknown until the read
          succeeds, rather than as a platform with no groups on it.
        </p>
      </div>
      {onRetry && (
        <button type="button" className={btn("soft", "sm")} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

function KindPill({ kind }: { kind: ConversationKind }) {
  return kind === "channel" ? (
    <Pill tone="ai">
      <Megaphone className="size-3" /> Channel
    </Pill>
  ) : (
    <Pill tone="brand">
      <MessagesSquare className="size-3" /> Group
    </Pill>
  );
}

function PostPolicyPill({ policy }: { policy: PostPolicy }) {
  return policy === "admins" ? (
    <Pill tone="warning">
      <Lock className="size-3" /> Only admins post
    </Pill>
  ) : (
    <Pill tone="success">
      <Users className="size-3" /> Everyone posts
    </Pill>
  );
}

function ProgrammePill({ programme }: { programme: JourneyKey }) {
  const stage = journeyStage(programme);
  return <Pill tone="info">{stage?.code ?? programme.toUpperCase()}</Pill>;
}

const ROLE_TONE: Record<MemberRole, Tone> = { owner: "brand", admin: "info", member: "muted" };

/* ================================================================ screen === */

type KindFilter = "all" | "group" | "channel" | "archived";

export function MessagingAdmin() {
  const [data, setData] = useState<MessagingAdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<KindFilter>("all");
  const [programme, setProgramme] = useState<"" | JourneyKey>("");
  const [query, setQuery] = useState("");

  const [creating, setCreating] = useState(false);
  const [membersOf, setMembersOf] = useState<ConversationRow | null>(null);
  const [archiveRow, setArchiveRow] = useState<ConversationRow | null>(null);
  const [announceRow, setAnnounceRow] = useState<ConversationRow | null>(null);
  const [editRow, setEditRow] = useState<ConversationRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const next = await loadMessagingAdmin();
    setData(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const failed = Boolean(data?.error);
  const all = useMemo(() => data?.conversations ?? [], [data]);
  const totals = data?.totals;

  /* A failed read must not print a zero that reads like a fact. */
  const kpi = (n: number | undefined) => (failed || n === undefined ? "—" : String(n));

  /* The search box and the programme picker narrow everything; the tabs then
     cut that down by kind. Keeping them in that order means each tab's badge is
     a real count of what is behind it, not a count of the tab you are on. */
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((c) => {
      if (programme && c.programme !== programme) return false;
      if (q && !`${c.title} ${c.slug ?? ""} ${c.description ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, programme, query]);

  const listFor = useCallback(
    (which: KindFilter) =>
      matching.filter((c) => {
        if (which === "archived") return Boolean(c.archivedAt);
        if (c.archivedAt) return false;
        return which === "all" || c.kind === which;
      }),
    [matching],
  );

  const filtered = useMemo(() => listFor(tab), [listFor, tab]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin text-brand" /> Reading groups and channels…
      </div>
    );
  }

  const table = (
    <ConversationTable
      rows={filtered}
      onMembers={setMembersOf}
      onEdit={setEditRow}
      onAnnounce={setAnnounceRow}
      onArchive={setArchiveRow}
      onUnarchive={async (row) => {
        const res = await setConversationArchived(row.id, false);
        if (!res.ok) {
          toast(res.error || "Could not bring that back", "danger");
          return;
        }
        toast(`${row.title} is active again`, "success");
        void load();
      }}
    />
  );

  return (
    <div className="space-y-5">
      <SectionHead
        title="Groups & channels"
        sub="The programme rooms — BOSS, UBM, MSGB, SIP and VKM groups and channels. Each community's own chat is managed under Communities."
        actions={
          <>
            <button type="button" className={btn("primary", "sm")} onClick={() => setCreating(true)}>
              <Plus className="size-3.5" /> New group or channel
            </button>
            <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
            </button>
          </>
        }
      />

      {data?.error && <LoadError message={data.error} onRetry={() => void load()} />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Kpi label="Groups" value={kpi(totals?.groups)} icon={MessagesSquare} tone="brand" />
        <Kpi label="Channels" value={kpi(totals?.channels)} icon={Megaphone} tone="ai" />
        <Kpi label="Programme threads" value={kpi(totals?.programmeThreads)} icon={UsersRound} tone="info" />
        <Kpi label="Memberships" value={kpi(totals?.memberships)} icon={Users} tone="success" />
        <Kpi label="Archived" value={kpi(totals?.archived)} icon={Archive} tone="muted" />
      </div>

      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
            <input
              className="input input-search-sm pl-8"
              placeholder="Search by name, short name or description"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className="input w-auto"
            value={programme}
            onChange={(e) => setProgramme(e.target.value as "" | JourneyKey)}
          >
            <option value="">Every programme</option>
            {JOURNEY_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.code}
              </option>
            ))}
          </select>
        </div>
        <Note>
          A group and a channel are the same thing with one difference: in a channel only admins may
          post. Filter by kind below.
        </Note>
        {/* Honest about the one thing this list cannot promise. The row-level
            policy on `conversations` still grants SELECT to participants only —
            staff can manage any thread but can only *see* the ones they are in,
            so a group another admin created is invisible here until they add
            you. Saying so beats a list that quietly looks complete. */}
        <Note tone="warning">
          This lists the groups and channels you are a participant of. Reading a conversation is
          still participant-only in the database, so a thread another admin created will not appear
          until you are added to it.
        </Note>
      </Panel>

      <Tabs
        urlKey="tab"
        activeId={tab}
        onChange={(id) => setTab(id as KindFilter)}
        items={[
          {
            id: "all",
            label: "All",
            badge: listFor("all").length || undefined,
            content: table,
          },
          {
            id: "group",
            label: "Groups",
            badge: listFor("group").length || undefined,
            content: table,
          },
          {
            id: "channel",
            label: "Channels",
            badge: listFor("channel").length || undefined,
            content: table,
          },
          {
            id: "archived",
            label: "Archived",
            badge: listFor("archived").length || undefined,
            content: table,
          },
        ]}
      />

      {editRow && (
        <EditRoomModal
          conversation={editRow}
          onClose={() => setEditRow(null)}
          onSaved={() => {
            setEditRow(null);
            void load();
          }}
        />
      )}

      {announceRow && (
        <AnnounceModal
          conversation={announceRow}
          onClose={() => setAnnounceRow(null)}
          onSent={() => {
            setAnnounceRow(null);
            void load();
          }}
        />
      )}

      {creating && (
        <CreateModal
          communities={data?.communities ?? []}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            void load();
          }}
        />
      )}

      {membersOf && (
        <MembersModal
          conversation={membersOf}
          onClose={() => setMembersOf(null)}
          onChanged={() => void load()}
        />
      )}

      {archiveRow && (
        <ArchiveModal
          conversation={archiveRow}
          onClose={() => setArchiveRow(null)}
          onDone={() => {
            setArchiveRow(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

/* ================================================================= list ==== */

function ConversationTable({
  rows,
  onMembers,
  onEdit,
  onAnnounce,
  onArchive,
  onUnarchive,
}: {
  rows: ConversationRow[];
  onMembers: (row: ConversationRow) => void;
  onEdit: (row: ConversationRow) => void;
  onAnnounce: (row: ConversationRow) => void;
  onArchive: (row: ConversationRow) => void;
  onUnarchive: (row: ConversationRow) => void;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title="Nothing here"
        description="No group or channel matches this filter. Create one, or widen the filter."
      />
    );
  }

  return (
    <Table head={["Name", "Kind", "Who can post", "Belongs to", "Joining", "Members", "Last activity", ""]}>
      {rows.map((c) => (
        <tr key={c.id} className={cn("hover:bg-card-2/60", c.archivedAt && "opacity-60")}>
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <Avatar name={c.title} src={c.avatarUrl} size={30} shape="squircle" seed={c.id} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{c.title}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {c.slug ? (
                    <span className="inline-flex items-center gap-0.5 font-mono">
                      <Hash className="size-3" />
                      {c.slug}
                    </span>
                  ) : (
                    "No short name"
                  )}
                  {c.description ? ` · ${c.description}` : ""}
                </p>
              </div>
            </div>
          </td>
          <td className="px-4 py-2.5">
            <KindPill kind={c.kind} />
          </td>
          <td className="px-4 py-2.5">
            <PostPolicyPill policy={c.postPolicy} />
          </td>
          <td className="px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {c.programme && <ProgrammePill programme={c.programme} />}
              {c.communityName && <Pill tone="muted">{c.communityName}</Pill>}
              {!c.programme && !c.communityName && <span className="text-[12px] text-ink-3">The platform</span>}
              {c.audience.all === false && <Pill tone="brand">{describeAudience(c.audience)}</Pill>}
            </div>
          </td>
          <td className="px-4 py-2.5 text-[12px] text-ink-2">{JOIN_POLICY_LABEL[c.joinPolicy]}</td>
          <td className="px-4 py-2.5">
            <span className="text-[13px] font-bold">{c.memberCount}</span>
            {c.memberLimit != null && <span className="text-[11px] text-ink-3"> / {c.memberLimit}</span>}
          </td>
          <td className="px-4 py-2.5" title={whenExact(c.lastMessageAt)}>
            <span className="text-[12px] text-ink-2">{since(c.lastMessageAt)}</span>
            {c.archivedAt && (
              <p className="text-[11px] text-ink-3">Archived {when(c.archivedAt)}</p>
            )}
          </td>
          <td className="px-4 py-2.5">
            <div className="flex justify-end gap-1.5">
              <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(c)}>
                <Pencil className="size-3.5" /> Edit
              </button>
              <button type="button" className={btn("soft", "sm")} onClick={() => onMembers(c)}>
                <Users className="size-3.5" /> Members
              </button>
              <button type="button" className={btn("soft", "sm")} onClick={() => onAnnounce(c)}>
                <Megaphone className="size-3.5" /> Announce
              </button>
              {c.archivedAt ? (
                <button type="button" className={btn("ghost", "sm")} onClick={() => onUnarchive(c)}>
                  Bring back
                </button>
              ) : (
                <button type="button" className={btn("ghost", "sm")} onClick={() => onArchive(c)}>
                  <Archive className="size-3.5" /> Archive
                </button>
              )}
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}

/* ================================================================= edit ==== */

/**
 * Icon, name, description and the two rules. The icon is square and shown
 * the same size wherever rooms are listed (Channels on web and app, the chat
 * header); it goes through the storage gateway to R2 like every upload.
 */
function EditRoomModal({
  conversation,
  onClose,
  onSaved,
}: {
  conversation: ConversationRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(conversation.title);
  const [description, setDescription] = useState(conversation.description ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(conversation.avatarUrl);
  const [postPolicy, setPostPolicy] = useState<PostPolicy>(conversation.postPolicy);
  const [joinPolicy, setJoinPolicy] = useState<JoinPolicy>(conversation.joinPolicy);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    const { url, error } = await uploadCmsImage(file);
    setUploading(false);
    if (!url) {
      toast(error || "Upload failed", "danger");
      return;
    }
    setAvatarUrl(url);
  }

  async function save() {
    if (!title.trim()) {
      toast("Give it a name", "danger");
      return;
    }
    setSaving(true);
    const res = await updateConversation(conversation.id, {
      title,
      description: description || null,
      avatarUrl,
      postPolicy,
      joinPolicy,
    });
    setSaving(false);
    if (!res.ok) {
      toast(res.error || "Could not save", "danger");
      return;
    }
    toast(`${title.trim()} saved`, "success");
    onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${conversation.kind === "channel" ? "channel" : "group"}`}
      sub={conversation.slug ? `#${conversation.slug}` : undefined}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className={btn("ghost", "md")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "md")}
            disabled={saving || uploading}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={title || conversation.title} src={avatarUrl} size={64} shape="squircle" seed={conversation.id} />
          <div className="flex flex-wrap gap-2">
            <label className={cn(btn("soft", "sm"), "cursor-pointer")}>
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
              {avatarUrl ? "Replace icon" : "Upload icon"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {avatarUrl ? (
              <button type="button" className={btn("ghost", "sm")} onClick={() => setAvatarUrl(null)}>
                <Trash2 className="size-3.5 text-danger" /> Remove
              </button>
            ) : null}
          </div>
        </div>
        <p className="-mt-2 text-[11px] text-ink-3">Square image, PNG, JPEG or WebP. Without one, the room shows its initials.</p>

        <Field label="Name">
          <input className="input w-full" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea
            className="input min-h-20 w-full resize-y"
            value={description}
            maxLength={280}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this room is for"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Who can post">
            <select className="input w-full" value={postPolicy} onChange={(e) => setPostPolicy(e.target.value as PostPolicy)}>
              {(Object.keys(POST_POLICY_LABEL) as PostPolicy[]).map((k) => (
                <option key={k} value={k}>
                  {POST_POLICY_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Joining">
            <select className="input w-full" value={joinPolicy} onChange={(e) => setJoinPolicy(e.target.value as JoinPolicy)}>
              {(Object.keys(JOIN_POLICY_LABEL) as JoinPolicy[]).map((k) => (
                <option key={k} value={k}>
                  {JOIN_POLICY_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* =============================================================== create ==== */

type CreateDraft = {
  kind: ConversationKind;
  title: string;
  description: string;
  slug: string;
  slugTouched: boolean;
  postPolicy: PostPolicy;
  joinPolicy: JoinPolicy;
  programme: "" | JourneyKey;
  audience: Audience;
  communityId: string;
  memberLimit: string;
};

const BLANK: CreateDraft = {
  kind: "group",
  title: "",
  description: "",
  slug: "",
  slugTouched: false,
  postPolicy: "everyone",
  joinPolicy: "invite",
  programme: "",
  audience: OPEN_AUDIENCE,
  communityId: "",
  memberLimit: "",
};

/**
 * The leading choice is not "group or channel" — those are two words that mean
 * nothing until you know the product. It is what happens to the two hundred
 * people who will be in it: can they talk back, or are they an audience.
 */
function KindChoice({
  value,
  onChange,
}: {
  value: ConversationKind;
  onChange: (kind: ConversationKind) => void;
}) {
  const options: {
    kind: ConversationKind;
    icon: typeof MessagesSquare;
    title: string;
    line: string;
    tone: string;
  }[] = [
    {
      kind: "group",
      icon: MessagesSquare,
      title: "Group",
      line: "Everyone can post. Like a WhatsApp group — anybody in it can reply and everybody sees it.",
      tone: "bg-brand/10 text-brand",
    },
    {
      kind: "channel",
      icon: Megaphone,
      title: "Channel",
      line: "Only admins post, everyone reads. Like a Telegram channel — members cannot reply, so it stays an announcement.",
      tone: "bg-ai/10 text-ai",
    },
  ];

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const active = value === o.kind;
        const Icon = o.icon;
        return (
          <button
            key={o.kind}
            type="button"
            onClick={() => onChange(o.kind)}
            className={cn(
              "rounded-2xl border p-3 text-left transition",
              active ? "border-brand bg-brand/5" : "border-line bg-card-2 hover:border-line-strong",
            )}
          >
            <span className="flex items-center gap-2">
              <span className={cn("flex size-7 items-center justify-center rounded-lg", o.tone)}>
                <Icon className="size-4" />
              </span>
              <span className="text-[13px] font-bold">{o.title}</span>
              {active && <Check className="ml-auto size-4 text-brand" />}
            </span>
            <span className="mt-1.5 block text-[11px] leading-relaxed text-ink-3">{o.line}</span>
          </button>
        );
      })}
    </div>
  );
}

function CreateModal({
  communities,
  onClose,
  onCreated,
}: {
  communities: { id: string; name: string }[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState<CreateDraft>(BLANK);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<CreateDraft>) => setForm((f) => ({ ...f, ...patch }));

  /* Choosing a channel sets the policy that makes it one. It stays editable —
     a channel someone deliberately opened to everyone is a legitimate thing to
     want, and the database allows it — but the default is not left to chance. */
  const chooseKind = (kind: ConversationKind) =>
    set({ kind, postPolicy: kind === "channel" ? "admins" : "everyone" });

  const slug = form.slugTouched ? form.slug : slugSuggestion(form.title);
  const ready = form.title.trim().length > 1;

  const mismatch =
    (form.kind === "channel" && form.postPolicy === "everyone") ||
    (form.kind === "group" && form.postPolicy === "admins");

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="New group or channel"
      sub="One column decides which it is: who may post."
      icon={<MessagesSquare className="size-4" />}
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-2">What are you making?</p>
          <KindChoice value={form.kind} onChange={chooseKind} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" hint="What members will see">
            <input
              className="input font-bold"
              placeholder={form.kind === "channel" ? "BOSS announcements" : "BOSS cohort"}
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Short name" hint="Optional, but unique">
            <input
              className="input font-mono text-xs"
              placeholder="boss-cohort"
              value={slug}
              onChange={(e) => set({ slug: e.target.value, slugTouched: true })}
            />
          </Field>
        </div>

        <Note>
          The short name is what the member importer matches a spreadsheet cell against. Put
          <span className="font-mono"> {slug || "boss-cohort"} </span>
          in a &ldquo;groups&rdquo; column and everyone on that row lands in here. The importer also
          accepts the full name, so a short name is optional — but a name typed slightly differently
          in a spreadsheet will not match, and a short name is harder to get wrong.
        </Note>

        <Field label="Description" hint="Shown under the name">
          <textarea
            className="input min-h-16 resize-y"
            placeholder="What this thread is for, in one line."
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Who can post">
            <select
              className="input"
              value={form.postPolicy}
              onChange={(e) => set({ postPolicy: e.target.value as PostPolicy })}
            >
              <option value="everyone">Everyone can post</option>
              <option value="admins">Only admins post, everyone reads</option>
            </select>
          </Field>
          <Field label="How people get in">
            <select
              className="input"
              value={form.joinPolicy}
              onChange={(e) => set({ joinPolicy: e.target.value as JoinPolicy })}
            >
              <option value="closed">Admins add people — nobody joins on their own</option>
              <option value="invite">By invitation</option>
              <option value="open">Anyone can join</option>
            </select>
          </Field>
        </div>

        {mismatch && (
          <Note tone="warning">
            {form.kind === "channel"
              ? "This is marked a channel but everyone can post in it, which makes it a group in practice."
              : "This is marked a group but only admins can post in it, which makes it a broadcast channel in practice."}{" "}
            The posting rule is the one the database enforces.
          </Note>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Programme" hint="Optional">
            <select
              className="input"
              value={form.programme}
              onChange={(e) => set({ programme: e.target.value as "" | JourneyKey })}
            >
              <option value="">Not a cohort thread</option>
              {JOURNEY_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.code}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Community" hint="Optional">
            <select
              className="input"
              value={form.communityId}
              onChange={(e) => set({ communityId: e.target.value })}
            >
              <option value="">Not tied to a community</option>
              {communities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Member limit" hint="Blank for none">
            <input
              className="input"
              type="number"
              min={1}
              placeholder="—"
              value={form.memberLimit}
              onChange={(e) => set({ memberLimit: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Who is this room for?">
          <AudiencePicker
            value={form.audience}
            onChange={(audience) => set({ audience })}
            noun={form.kind}
          />
        </Field>

        {form.programme && (
          <Note>
            Members reach a programme group by their stage, not by hand: anyone whose profile says{" "}
            {journeyStage(form.programme)?.code} and who is enrolled is added automatically, and stays
            in it when they move on. Someone who left is never put back by an import.
          </Note>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !ready}
            onClick={async () => {
              setBusy(true);
              const res = await createConversation({
                kind: form.kind,
                title: form.title,
                description: form.description,
                slug,
                postPolicy: form.postPolicy,
                joinPolicy: form.joinPolicy,
                programme: form.programme || null,
                audience: form.audience,
                communityId: form.communityId || null,
                memberLimit: form.memberLimit ? Number(form.memberLimit) || null : null,
              });
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not create that", "danger");
                return;
              }
              /* A partial success — created, but the limit did not save — still
                 has an error to say, and saying nothing would hide it. */
              if (res.error) toast(res.error, "info");
              else toast(`${form.title.trim()} created. You own it — add people next.`, "success");
              onCreated();
            }}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            Create {form.kind}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================== members ==== */

function MembersModal({
  conversation,
  onClose,
  onChanged,
}: {
  conversation: ConversationRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [removeRow, setRemoveRow] = useState<MemberRow | null>(null);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadConversationMembers(conversation.id);
    setMembers(res.members);
    setError(res.error);
    setLoading(false);
  }, [conversation.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => `${m.name} ${m.handle ?? ""} ${m.email ?? ""}`.toLowerCase().includes(q));
  }, [members, filter]);

  async function changeRole(m: MemberRow, role: MemberRole) {
    setBusyUser(m.userId);
    const res = await setMemberRole(conversation.id, m.userId, role);
    setBusyUser(null);
    if (!res.ok) {
      toast(res.error || "Could not change that role", "danger");
      return;
    }
    toast(`${m.name} is now ${ROLE_LABEL[role].toLowerCase()}`, "success");
    void load();
    onChanged();
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="xl"
        title={conversation.title}
        sub={`${conversation.kind === "channel" ? "Channel" : "Group"} · ${
          conversation.postPolicy === "admins" ? "only admins post" : "everyone posts"
        } · ${members.length} member${members.length === 1 ? "" : "s"}`}
        icon={conversation.kind === "channel" ? <Megaphone className="size-4" /> : <MessagesSquare className="size-4" />}
      >
        <div className="space-y-3">
          {error && <LoadError message={error} onRetry={() => void load()} />}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
              <input
                className="input input-search-sm pl-8"
                placeholder="Filter this list"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            <button type="button" className={btn("primary", "sm")} onClick={() => setAdding(true)}>
              <UserPlus className="size-3.5" /> Add people
            </button>
          </div>

          {conversation.memberLimit != null && (
            <Note tone={members.length >= conversation.memberLimit ? "warning" : undefined}>
              {members.length >= conversation.memberLimit
                ? `This is at its limit of ${conversation.memberLimit}. Further additions stop silently at the cap.`
                : `Limit ${conversation.memberLimit} — room for ${conversation.memberLimit - members.length} more.`}
            </Note>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-ink-3">
              <Loader2 className="size-4 animate-spin text-brand" /> Reading the member list…
            </div>
          ) : shown.length === 0 ? (
            <EmptyState
              icon={Users}
              title={members.length === 0 ? "Nobody in here yet" : "No match"}
              description={
                members.length === 0
                  ? "Add people from the member directory. Everyone added this way is recorded as added by an admin."
                  : "No member matches that filter."
              }
            />
          ) : (
            <Table head={["Member", "Role", "How they got here", "Joined", ""]}>
              {shown.map((m) => (
                <tr key={m.userId} className="hover:bg-card-2/60">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={m.name} src={m.avatarUrl} size={28} seed={m.userId} />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold">{m.name}</p>
                        <p className="truncate text-[11px] text-ink-3">
                          {m.handle ? `@${m.handle}` : (m.email ?? "—")}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill tone={ROLE_TONE[m.role]}>
                      {m.role === "owner" && <Crown className="size-3" />}
                      {m.role === "admin" && <Shield className="size-3" />}
                      {ROLE_LABEL[m.role]}
                    </Pill>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-2">{JOIN_SOURCE_LABEL[m.joinSource]}</td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-3" title={whenExact(m.joinedAt)}>
                    {when(m.joinedAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {busyUser === m.userId && <Loader2 className="size-3.5 animate-spin text-ink-3" />}
                      <select
                        className="input h-8 w-auto py-1 text-[12px]"
                        value={m.role}
                        disabled={busyUser === m.userId}
                        onChange={(e) => void changeRole(m, e.target.value as MemberRole)}
                        aria-label={`Role for ${m.name}`}
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                        <option value="owner">Owner</option>
                      </select>
                      <button
                        type="button"
                        className={btn("ghost", "sm", "text-danger")}
                        onClick={() => setRemoveRow(m)}
                      >
                        <UserMinus className="size-3.5" /> Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )}

          <Note>
            Removing someone is a soft leave: their membership row stays with the date they left on
            it, so &ldquo;who was in this thread when that message was sent&rdquo; is still
            answerable. Nothing they wrote is deleted, and they stop seeing the thread.
            {conversation.programme &&
              " Someone removed from a programme group is not put back by the next import — only by an admin adding them again here."}
          </Note>
        </div>
      </Modal>

      {adding && (
        <AddMembersModal
          conversation={conversation}
          existing={new Set(members.map((m) => m.userId))}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            void load();
            onChanged();
          }}
        />
      )}

      {removeRow && (
        <Modal
          open
          layer="nested"
          size="sm"
          onClose={() => setRemoveRow(null)}
          title={`Remove ${removeRow.name}?`}
          sub="A soft leave — the row stays, the person goes."
          icon={<UserMinus className="size-4" />}
          iconClass="bg-danger/10 text-danger"
        >
          <div className="space-y-3">
            <Note>
              {removeRow.name} loses access to {conversation.title} immediately. Their membership is
              marked as left rather than deleted, their messages stay where they are, and an admin
              can add them back. Everyone in the thread sees a note saying they left.
            </Note>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn("soft", "sm")} onClick={() => setRemoveRow(null)}>
                Keep them
              </button>
              <button
                type="button"
                className={btn("danger", "sm")}
                onClick={async () => {
                  const target = removeRow;
                  setRemoveRow(null);
                  const res = await removeMember(conversation.id, target.userId);
                  if (!res.ok) {
                    toast(res.error || "Could not remove them", "danger");
                    return;
                  }
                  toast(`${target.name} removed`, "success");
                  void load();
                  onChanged();
                }}
              >
                <UserMinus className="size-3.5" /> Remove
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------ add people -- */

function AddMembersModal({
  conversation,
  existing,
  onClose,
  onAdded,
}: {
  conversation: ConversationRow;
  existing: Set<string>;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(true);
  const [picked, setPicked] = useState<DirectoryPerson[]>([]);
  const [busy, setBusy] = useState(false);

  /* Debounced so typing a name does not fire a query per keystroke. */
  useEffect(() => {
    let live = true;
    setSearching(true);
    const t = setTimeout(async () => {
      const res = await searchMemberDirectory(query);
      if (!live) return;
      setPeople(res.people);
      setError(res.error);
      setSearching(false);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const pickedIds = useMemo(() => new Set(picked.map((p) => p.id)), [picked]);

  const toggle = (p: DirectoryPerson) =>
    setPicked((list) => (pickedIds.has(p.id) ? list.filter((x) => x.id !== p.id) : [...list, p]));

  return (
    <Modal
      open
      layer="nested"
      size="lg"
      onClose={onClose}
      title={`Add people to ${conversation.title}`}
      sub="Search the member directory. Everyone you add is recorded as added by an admin, with your name on it."
      icon={<UserPlus className="size-4" />}
    >
      <div className="space-y-3">
        {error && <LoadError message={error} onRetry={() => setQuery((q) => q)} />}

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
          <input
            className="input input-search-sm pl-8"
            autoFocus
            placeholder="Name, @handle or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {picked.length > 0 && (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-card-2 p-2">
            {picked.map((p) => (
              <button
                key={p.id}
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-1 text-[11px] font-semibold text-brand"
                onClick={() => toggle(p)}
              >
                {p.name}
                <span aria-hidden>×</span>
              </button>
            ))}
          </div>
        )}

        <div className="max-h-72 overflow-y-auto rounded-xl border border-line">
          {searching ? (
            <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
              <Loader2 className="size-4 animate-spin text-brand" /> Searching the directory…
            </div>
          ) : people.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-ink-3">
              Nobody matches &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {people.map((p) => {
                const already = existing.has(p.id);
                const chosen = pickedIds.has(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={already}
                      onClick={() => toggle(p)}
                      className={cn(
                        "flex w-full items-center gap-2.5 px-3 py-2 text-left transition",
                        already ? "opacity-45" : "hover:bg-card-2",
                        chosen && "bg-brand/5",
                      )}
                    >
                      <Avatar name={p.name} src={p.avatarUrl} size={28} seed={p.id} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold">{p.name}</p>
                        <p className="truncate text-[11px] text-ink-3">
                          {p.handle ? `@${p.handle}` : (p.email ?? "—")}
                        </p>
                      </div>
                      {p.programme && <ProgrammePill programme={p.programme} />}
                      {already ? (
                        <Pill tone="muted">Already in</Pill>
                      ) : chosen ? (
                        <Check className="size-4 text-brand" />
                      ) : (
                        <Plus className="size-4 text-ink-3" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Note>
          {conversation.postPolicy === "admins"
            ? "This is a channel: the people you add will read it, not post in it. Make someone an admin if they need to speak."
            : "Everyone you add can post here straight away."}{" "}
          Each addition is written with your name against it, so anyone asking &ldquo;why am I in
          this group&rdquo; can be answered.
        </Note>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || picked.length === 0}
            onClick={async () => {
              setBusy(true);
              const res = await addMembers(
                conversation.id,
                picked.map((p) => p.id),
                "admin",
              );
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not add them", "danger");
                return;
              }
              const added = res.added ?? 0;
              if (added < picked.length) {
                toast(
                  res.full
                    ? `Added ${added}. The rest did not fit — this thread is at its member limit.`
                    : `Added ${added} of ${picked.length}. The others were already members.`,
                  "info",
                );
              } else {
                toast(`Added ${added} ${added === 1 ? "person" : "people"}`, "success");
              }
              onAdded();
            }}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
            Add {picked.length || ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================== archive ==== */

function ArchiveModal({
  conversation,
  onClose,
  onDone,
}: {
  conversation: ConversationRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={`Archive ${conversation.title}?`}
      sub="There is no delete, and that is deliberate."
      icon={<Archive className="size-4" />}
      iconClass="bg-warning/10 text-warning"
    >
      <div className="space-y-3">
        <Note>
          Archiving closes the thread: nobody can post in it any more, and it drops out of the
          working list. Nothing is destroyed — every message, and every record of who was in it,
          stays exactly where it is, and you can bring the thread back from the Archived tab.
        </Note>
        <Note>
          There is no delete anywhere in this console because the messages in here belong to{" "}
          {conversation.memberCount} {conversation.memberCount === 1 ? "person" : "people"}, not to
          the platform.
        </Note>
        <div className="flex justify-end gap-2">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Leave it open
          </button>
          <button
            type="button"
            className={btn("outline", "sm", "border-warning/40 text-warning")}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await setConversationArchived(conversation.id, true);
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not archive that", "danger");
                return;
              }
              toast(`${conversation.title} archived`, "success");
              onDone();
            }}
          >
            <Archive className="size-3.5" /> Archive
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================ announce ==== */

/**
 * Say something to a whole room at once.
 *
 * This is a message, not a notice board: it lands in the thread, in the unread
 * count and in realtime like any other post, and members answer it in the group
 * (or read it in the channel, where only admins may reply). Pinning is the only
 * thing that makes it different — a pinned announcement sits above the scroll
 * on /channels instead of being buried by the next fifty messages.
 *
 * Posting puts the staff account in the room as an admin first. That is
 * deliberate: an announcement carries the name of whoever sent it, and letting
 * yourself into a room is a thing worth leaving a record of.
 */
function AnnounceModal({
  conversation,
  onClose,
  onSent,
}: {
  conversation: ConversationRow;
  onClose: () => void;
  onSent: () => void;
}) {
  const [text, setText] = useState("");
  const [pin, setPin] = useState(true);
  const [busy, setBusy] = useState(false);

  return (
    <Modal open onClose={onClose} title={`Announce in ${conversation.title}`} size="md">
      <div className="space-y-3">
        <p className="text-[12px] text-ink-3">
          Goes to {conversation.memberCount} member{conversation.memberCount === 1 ? "" : "s"}
          {conversation.audience.all === false ? ` · ${describeAudience(conversation.audience)}` : ""}.
          {conversation.postPolicy === "admins"
            ? " This is a channel, so members will read it and not reply."
            : " This is a group, so members can reply to it."}
        </p>

        <Field label="Announcement">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder="What do they need to know?"
            className="w-full resize-y rounded-xl border border-line bg-card px-3 py-2 text-[13px] outline-none focus:border-brand"
          />
        </Field>

        <label className="flex items-center gap-2 text-[12.5px]">
          <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />
          Pin it above the conversation
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !text.trim()}
            onClick={async () => {
              setBusy(true);
              const res = await announce(conversation.id, text, pin);
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not post that", "danger");
                return;
              }
              toast(`Announced in ${conversation.title}`, "success");
              onSent();
            }}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Megaphone className="size-3.5" />}
            Post announcement
          </button>
        </div>
      </div>
    </Modal>
  );
}
