"use client";

/* ---------------------------------------------------------------------------
   Email Template Studio — Admin → Communications → Email templates.

   A template is only useful if the platform knows when to send it, so the event
   tag is not a detail tucked in a settings tab: it is the axis the whole screen
   is organised around. The list is the event catalogue with its template shown
   inline, which makes the one question that matters — "what does a member
   actually receive when they reset their password?" — answerable at a glance,
   including when the answer is "nothing".

   The editor is a split: blocks on the left, a live render on the right that
   recompiles on every keystroke with sample data merged in. The AI bar sits
   above both, because drafting is the step before designing.
--------------------------------------------------------------------------- */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Eye,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  Minus,
  Monitor,
  MousePointerClick,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  SquareDashed,
  Trash2,
  Type,
  Variable,
  Wand2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import {
  deleteCommTemplate,
  emptyTemplate,
  extractVariables,
  listCommTemplates,
  saveCommTemplate,
  type CommTemplate,
} from "@/lib/communications";
import {
  blockId,
  compileEmailDesign,
  DEFAULT_THEME,
  designToText,
  renderTemplate,
  starterDesign,
  STARTER_SUBJECTS,
  type EmailBlock,
  type EmailDesign,
} from "@/lib/email-design";
import {
  addCommVariable,
  aiBlurb,
  createCommEvent,
  deleteCommEvent,
  deleteCommVariable,
  duplicateOf,
  emptyDesign,
  eventGroupsFor,
  eventInGroup,
  generateEmailDraft,
  lintTemplate,
  listCommEvents,
  listCommVariables,
  previewVars,
  sendTestEmail,
  slugifyKey,
  templateDesign,
  variablesForEvent,
  type CommEvent,
  type CommVariable,
} from "@/lib/email-templates";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Pill, SectionHead } from "./widgets";

/* ============================== root section ============================== */

export function EmailStudio() {
  const [templates, setTemplates] = useState<CommTemplate[]>([]);
  const [events, setEvents] = useState<CommEvent[]>([]);
  const [variables, setVariables] = useState<CommVariable[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CommTemplate | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [t, e, v] = await Promise.all([
      listCommTemplates("email"),
      listCommEvents(),
      listCommVariables(),
    ]);
    if (t.error) toast(t.error, "danger");
    if (e.error) toast(e.error, "danger");
    setTemplates(t.data);
    setEvents(e.data);
    setVariables(v.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** `hint` carries a just-created event's details: `load()` sets state, but this
      runs before React re-renders, so `events` here is still the pre-create
      array and the lookup would miss — naming the template "New email". */
  function startNew(eventKey: string, blank = false, hint?: { name: string; group: string }) {
    const base = emptyTemplate("email");
    const preset = blank ? undefined : STARTER_SUBJECTS[eventKey];
    /* A custom event has no starter, so a blank canvas is the honest default —
       three placeholder blocks to edit or hand to the AI, not a pretend preset
       for a moment the platform knows nothing about. */
    const design = blank ? emptyDesign() : starterDesign(eventKey);
    const ev = events.find((x) => x.key === eventKey) ??
      (hint ? { name: hint.name, group_key: hint.group } as CommEvent : undefined);
    setEditing({
      ...base,
      key: eventKey ? `email.${eventKey}` : base.key,
      name: ev?.name ?? "New email",
      category: ev?.group_key ?? "general",
      event_key: eventKey,
      is_default: true,
      subject: preset?.subject ?? "",
      preview_text: preset?.preview ?? "",
      design: design as unknown as Record<string, unknown>,
      body_html: compileEmailDesign(design, preset?.preview ?? ""),
      body_text: designToText(design),
    });
  }

  if (editing) {
    return (
      <TemplateEditor
        template={editing}
        events={events}
        variables={variables}
        onVariablesChanged={load}
        onClose={() => setEditing(null)}
        onSaved={async (saved) => {
          setEditing(saved);
          await load();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Email templates"
        sub="Design once, tag it to a moment — welcome, follow-up, password reset, billing"
        actions={
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            Refresh
          </button>
        }
      />

      {loading && templates.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading templates…
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          icon={Mail}
          title="Event catalogue not installed"
          description="Migration 0139_email_template_studio.sql creates the events and variables this studio tags templates to. Apply it, then refresh."
        />
      ) : (
        <EventCatalogue
          events={events}
          templates={templates}
          onReload={load}
          onNew={startNew}
          onEdit={setEditing}
          onDuplicate={(t) => setEditing(duplicateOf(t))}
          onDelete={async (t) => {
            const ok = await confirmDialog({
              title: `Delete “${t.name}”?`,
              description: t.is_default
                ? "This is the default template for its event — deleting it means that email stops sending until another is tagged."
                : "This template will no longer be available for sends.",
              confirmLabel: "Delete template",
              tone: "danger",
            });
            if (!ok) return;
            const { error } = await deleteCommTemplate(t.id);
            if (error) toast(error, "danger");
            else {
              toast("Template deleted", "info");
              await load();
            }
          }}
        />
      )}
    </div>
  );
}

/* ============================== catalogue list ============================ */

function EventCatalogue({
  events,
  templates,
  onReload,
  onNew,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  events: CommEvent[];
  templates: CommTemplate[];
  onReload: () => Promise<void>;
  onNew: (eventKey: string, blank?: boolean, hint?: { name: string; group: string }) => void;
  onEdit: (t: CommTemplate) => void;
  onDuplicate: (t: CommTemplate) => void;
  onDelete: (t: CommTemplate) => void;
}) {
  const [query, setQuery] = useState("");
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [newEvent, setNewEvent] = useState(false);

  const byEvent = useMemo(() => {
    const map: Record<string, CommTemplate[]> = {};
    for (const t of templates) {
      const k = t.event_key || "__untagged";
      (map[k] ||= []).push(t);
    }
    for (const list of Object.values(map)) {
      list.sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name));
    }
    return map;
  }, [templates]);

  const live = events.filter((e) => (byEvent[e.key] ?? []).some((t) => t.status === "active"));
  const untagged = byEvent.__untagged ?? [];

  const q = query.trim().toLowerCase();
  const visible = events.filter((e) => {
    if (onlyGaps && (byEvent[e.key] ?? []).some((t) => t.status === "active")) return false;
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.key.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      (byEvent[e.key] ?? []).some((t) => t.name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Events wired" value={`${live.length}/${events.length}`} tone="success" icon={CheckCircle2} />
        <StatCard label="Templates" value={String(templates.length)} tone="brand" icon={Layers} />
        <StatCard
          label="Gaps"
          value={String(events.length - live.length)}
          tone={events.length - live.length ? "warning" : "muted"}
          icon={AlertTriangle}
        />
        <StatCard label="Untagged" value={String(untagged.length)} tone={untagged.length ? "warning" : "muted"} icon={Info} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input input-search h-9 max-w-xs flex-1 text-[13px]"
          placeholder="Search events or templates…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setOnlyGaps((v) => !v)}
          className={cn(
            "pill font-semibold",
            onlyGaps ? "bg-warning/15 text-warning" : "bg-card-2 text-ink-2",
          )}
        >
          Needs a template
        </button>
        <button type="button" className={cn(btn("primary", "sm"), "ml-auto")} onClick={() => setNewEvent(true)}>
          <Plus className="size-3.5" /> Custom template
        </button>
      </div>

      {eventGroupsFor(visible).map((group) => {
        const rows = visible.filter((e) => eventInGroup(e, group.key));
        if (!rows.length) return null;
        return (
          <div key={group.key} className="space-y-2">
            <div className="flex items-baseline gap-2 px-1 pt-2">
              <h3 className="text-[13px] font-extrabold tracking-tight">{group.label}</h3>
              <span className="text-[11px] text-ink-3">{group.hint}</span>
            </div>
            <div className="grid gap-2">
              {rows.map((e) => (
                <EventRow
                  key={e.key}
                  event={e}
                  templates={byEvent[e.key] ?? []}
                  onNew={() => onNew(e.key, !e.is_system)}
                  onEdit={onEdit}
                  onDuplicate={onDuplicate}
                  onDelete={onDelete}
                  onDeleteEvent={
                    e.is_system
                      ? undefined
                      : async () => {
                          const ok = await confirmDialog({
                            title: `Delete the “${e.name}” event?`,
                            description:
                              "The event and the variables you added to it are removed. Any template still tagged to it must be deleted or retagged first.",
                            confirmLabel: "Delete event",
                            tone: "danger",
                          });
                          if (!ok) return;
                          const { error } = await deleteCommEvent(e.key);
                          if (error) toast(error, "danger");
                          else {
                            toast("Custom event deleted", "info");
                            await onReload();
                          }
                        }
                  }
                />
              ))}
            </div>
          </div>
        );
      })}

      {untagged.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2 px-1 pt-2">
            <h3 className="text-[13px] font-extrabold tracking-tight">Untagged</h3>
            <span className="text-[11px] text-ink-3">Not attached to an event — never sent</span>
          </div>
          <div className="card divide-y divide-line">
            {untagged.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="flex size-9 items-center justify-center rounded-xl bg-card-2 text-ink-3">
                  <Mail className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{t.name}</p>
                  <p className="truncate font-mono text-[10px] text-ink-3">{t.key}</p>
                </div>
                <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(t)}>
                  Open
                </button>
                <button type="button" className={btn("ghost", "sm")} onClick={() => onDelete(t)}>
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {visible.length === 0 && (
        <EmptyState
          icon={Mail}
          title="Nothing matches"
          description="No event or template matches that search."
        />
      )}

      {newEvent && (
        <CustomEventModal
          onClose={() => setNewEvent(false)}
          onCreated={async (key, name, group) => {
            setNewEvent(false);
            await onReload();
            // Straight into the editor on a blank canvas — the point of a custom
            // event is the template you are about to write for it. The name is
            // passed through because the refetched events have not rendered yet.
            onNew(key, true, { name, group });
          }}
        />
      )}
    </div>
  );
}

/* --------------------------- custom event modal --------------------------- */

const CUSTOM_GROUPS = [
  { key: "custom", label: "Custom" },
  { key: "lifecycle", label: "Lifecycle" },
  { key: "subscription", label: "Subscriptions & billing" },
  { key: "engagement", label: "Engagement" },
  { key: "system", label: "System" },
];

function CustomEventModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (key: string, name: string, group: string) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [group, setGroup] = useState("custom");
  const [transactional, setTransactional] = useState(false);
  const [busy, setBusy] = useState(false);

  const key = slugifyKey(name);

  async function create() {
    setBusy(true);
    const r = await createCommEvent({ name, description, group, transactional });
    setBusy(false);
    if (r.error || !r.key) {
      toast(r.error ?? "Could not create the event", "danger");
      return;
    }
    toast(`Custom event "${name}" created`, "success");
    await onCreated(r.key, name.trim(), group);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New custom template"
      sub="Create your own event, then write its email — AI included"
      icon={<Sparkles className="size-4" />}
      iconClass="bg-ai/10 text-ai"
      size="md"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "md", "flex-1")}
            disabled={busy || key.length < 3}
            onClick={() => void create()}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Create &amp; design
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="What is this email for?" hint="Becomes the event name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Diwali offer, District meetup invite, Partner announcement"
            autoFocus
          />
        </Field>
        {key && (
          <p className="text-[11px] text-ink-3">
            Event key: <code className="font-mono text-ink-2">{key}</code>
          </p>
        )}
        <Field label="Description" hint="Optional — reminds you later what it is">
          <input
            className="input text-[13px]"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Sent to district members during the festival campaign"
          />
        </Field>
        <Field label="Group" hint="Where it appears in the catalogue">
          <select className="input text-[13px]" value={group} onChange={(e) => setGroup(e.target.value)}>
            {CUSTOM_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
        <ToggleRow
          label="Members cannot opt out"
          desc="Only for security, billing or legal mail. A marketing or announcement email must stay opt-out-able, and its footer keeps the unsubscribe link."
          on={transactional}
          onToggle={() => setTransactional((v) => !v)}
        />
        <p className="text-[11px] leading-relaxed text-ink-3">
          You&rsquo;ll land on a blank canvas. Add your own variables in the editor&rsquo;s Settings
          tab — the AI is told about them, so it writes copy that uses them.
        </p>
      </div>
    </Modal>
  );
}

function StatCard({
  label,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  tone: "success" | "brand" | "warning" | "muted";
  icon: typeof Mail;
}) {
  const tint = {
    success: "bg-success/10 text-success",
    brand: "bg-brand/10 text-brand",
    warning: "bg-warning/10 text-warning",
    muted: "bg-card-2 text-ink-3",
  }[tone];
  return (
    <div className="card p-4">
      <span className={cn("flex size-8 items-center justify-center rounded-lg", tint)}>
        <Icon className="size-4" />
      </span>
      <p className="mt-2.5 text-xl font-extrabold tracking-tight tabular-nums">{value}</p>
      <p className="text-[11px] text-ink-3">{label}</p>
    </div>
  );
}

function EventRow({
  event,
  templates,
  onNew,
  onEdit,
  onDuplicate,
  onDelete,
  onDeleteEvent,
}: {
  event: CommEvent;
  templates: CommTemplate[];
  onNew: () => void;
  onEdit: (t: CommTemplate) => void;
  onDuplicate: (t: CommTemplate) => void;
  onDelete: (t: CommTemplate) => void;
  /** Only supplied for custom events — built-in ones are not deletable. */
  onDeleteEvent?: () => void;
}) {
  const active = templates.find((t) => t.status === "active" && t.is_default) ??
    templates.find((t) => t.status === "active");
  const others = templates.filter((t) => t.id !== active?.id);
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("card overflow-hidden transition", active ? "" : "border-dashed")}>
      <div className="flex flex-wrap items-center gap-3 p-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl",
            active ? "bg-success/10 text-success" : "bg-card-2 text-ink-3",
          )}
        >
          {active ? <CheckCircle2 className="size-4" /> : <Minus className="size-4" />}
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
            {event.name}
            <span className="font-mono text-[10px] font-normal text-ink-3">{event.key}</span>
          </p>
          <p className="truncate text-[11px] text-ink-3">
            {active ? `Sending “${active.name}”` : event.description}
          </p>
        </div>

        {active && (
          <span className="hidden sm:block">
            <Pill tone="success">live</Pill>
          </span>
        )}
        {!active && templates.length > 0 && (
          <span className="hidden sm:block">
            <Pill tone="warning">draft only</Pill>
          </span>
        )}

        {active ? (
          <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(active)}>
            Edit
          </button>
        ) : (
          <button type="button" className={btn("primary", "sm")} onClick={onNew}>
            <Plus className="size-3.5" /> Create
          </button>
        )}

        {onDeleteEvent && (
          <button
            type="button"
            aria-label={`Delete the ${event.name} event`}
            title="Delete this custom event"
            className={btn("ghost", "icon")}
            onClick={onDeleteEvent}
          >
            <Trash2 className="size-3.5 text-danger" />
          </button>
        )}

        {templates.length > 0 && (
          <button
            type="button"
            aria-label="More templates"
            className={btn("ghost", "icon")}
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
          </button>
        )}
      </div>

      {open && (
        <div className="border-t border-line bg-card-2/40 px-3 py-2">
          {[...(active ? [active] : []), ...others].map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[12px]">
                {t.name}
                <span className="ml-2 font-mono text-[10px] text-ink-3">v{t.version}</span>
              </span>
              <Pill tone={t.status === "active" ? "success" : t.status === "draft" ? "warning" : "muted"}>
                {t.status}
              </Pill>
              {t.is_default && <Pill tone="brand">default</Pill>}
              {t.ai_generated && <Pill tone="ai">AI</Pill>}
              <button type="button" className={btn("ghost", "sm")} onClick={() => onEdit(t)}>
                Open
              </button>
              <button type="button" className={btn("ghost", "sm")} onClick={() => onDuplicate(t)}>
                <Copy className="size-3.5" />
              </button>
              <button type="button" className={btn("ghost", "sm")} onClick={() => onDelete(t)}>
                <Trash2 className="size-3.5 text-danger" />
              </button>
            </div>
          ))}
          <button type="button" className={cn(btn("soft", "sm"), "my-1")} onClick={onNew}>
            <Plus className="size-3.5" /> Another variant
          </button>
        </div>
      )}
    </div>
  );
}

/* ================================= editor ================================= */

type FocusTarget = {
  el: HTMLInputElement | HTMLTextAreaElement;
  commit: (value: string) => void;
};

const EDITOR_TABS = [
  { id: "design", label: "Design", icon: Layers },
  { id: "content", label: "Subject", icon: Type },
  { id: "theme", label: "Theme", icon: Palette },
  { id: "code", label: "HTML", icon: Code2 },
  { id: "settings", label: "Settings", icon: Settings2 },
] as const;

type EditorTab = (typeof EDITOR_TABS)[number]["id"];

function TemplateEditor({
  template,
  events,
  variables,
  onVariablesChanged,
  onClose,
  onSaved,
}: {
  template: CommTemplate;
  events: CommEvent[];
  variables: CommVariable[];
  onVariablesChanged: () => Promise<void>;
  onClose: () => void;
  onSaved: (saved: CommTemplate) => void;
}) {
  const [form, setForm] = useState<CommTemplate>(template);
  const [tab, setTab] = useState<EditorTab>("design");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const focusRef = useRef<FocusTarget | null>(null);

  /* The design is the source of truth while the Design tab is in use; HTML is
     recompiled from it. A template with no blocks (hand-written, or imported
     from the old editor) stays in code mode and its HTML is edited directly. */
  const design = useMemo<EmailDesign | null>(() => templateDesign(form), [form]);
  const codeMode = design === null;

  const scopedVars = useMemo(
    () => variablesForEvent(variables, form.event_key),
    [variables, form.event_key],
  );
  const sampleVars = useMemo(
    () => previewVars(variables, form.event_key, form.test_data),
    [variables, form.event_key, form.test_data],
  );

  const compiledHtml = useMemo(
    () => (design ? compileEmailDesign(design, form.preview_text) : form.body_html),
    [design, form.preview_text, form.body_html],
  );

  const preview = useMemo(
    () => ({
      subject: renderTemplate(form.subject, sampleVars, true),
      html: renderTemplate(compiledHtml, sampleVars, true),
    }),
    [form.subject, compiledHtml, sampleVars],
  );

  const issues = useMemo(
    () => lintTemplate({ ...form, body_html: compiledHtml }, design, scopedVars),
    [form, compiledHtml, design, scopedVars],
  );
  const errors = issues.filter((i) => i.level === "error");

  const set = useCallback(<K extends keyof CommTemplate>(k: K, v: CommTemplate[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setDirty(true);
  }, []);

  const setDesign = useCallback((next: EmailDesign) => {
    setForm((f) => ({ ...f, design: next as unknown as Record<string, unknown> }));
    setDirty(true);
  }, []);

  /** Insert a merge token at the caret of whichever field was last focused. */
  const insertToken = useCallback((token: string) => {
    const target = focusRef.current;
    if (!target) {
      toast("Click into a text field first, then pick a variable", "info");
      return;
    }
    const { el, commit } = target;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const chunk = `{{${token}}}`;
    commit(el.value.slice(0, start) + chunk + el.value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + chunk.length;
      el.setSelectionRange(pos, pos);
    });
  }, []);

  const save = useCallback(async () => {
    if (errors.length) {
      toast(errors[0].message, "danger");
      return;
    }
    setSaving(true);
    const payload: CommTemplate = {
      ...form,
      body_html: compiledHtml,
      body_text: design ? designToText(design) : form.body_text,
      variables: extractVariables(form.subject, compiledHtml, form.body_text),
    };
    const { data, error } = await saveCommTemplate(payload);
    setSaving(false);
    if (error || !data) {
      toast(error || "Save failed", "danger");
      return;
    }
    setForm(data);
    setDirty(false);
    toast(`Saved · v${data.version}`, "success");
    onSaved(data);
  }, [errors, form, compiledHtml, design, onSaved]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  async function leave() {
    if (dirty) {
      const ok = await confirmDialog({
        title: "Discard unsaved changes?",
        description: "The edits to this template have not been saved.",
        confirmLabel: "Discard",
        tone: "danger",
      });
      if (!ok) return;
    }
    onClose();
  }

  const event = events.find((e) => e.key === form.event_key);

  return (
    <div className="space-y-4">
      {/* ------------------------------ top bar ----------------------------- */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn("ghost", "icon")} onClick={() => void leave()} aria-label="Back">
          <ArrowLeft className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <input
            className="w-full truncate bg-transparent text-lg font-extrabold tracking-tight outline-none"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Template name"
          />
          <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
            <span className="font-mono">{form.key}</span>
            {event ? (
              <Pill tone="brand">{event.name}</Pill>
            ) : (
              <Pill tone="warning">untagged</Pill>
            )}
            {dirty && <span className="text-warning">● unsaved</span>}
          </p>
        </div>

        {/* Sized wrapper, not `w-auto` — `.input` sets `width: 100%` and wins,
            which stretched this select across the whole toolbar. */}
        <div className="w-32 shrink-0">
          <select
            className="input text-[13px]"
            value={form.status}
            onChange={(e) => set("status", e.target.value as CommTemplate["status"])}
            aria-label="Template status"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        <button type="button" className={btn("soft", "md")} onClick={() => setTestOpen(true)}>
          <Send className="size-4" /> Send test
        </button>
        <button type="button" className={btn("primary", "md")} disabled={saving} onClick={() => void save()}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save
        </button>
      </div>

      {/* ------------------------------- AI bar ----------------------------- */}
      <AiBar
        eventKey={form.event_key}
        eventName={event?.name ?? ""}
        variables={scopedVars}
        onDraft={(draft) => {
          const base = design ?? emptyDesign();
          setForm((f) => ({
            ...f,
            subject: draft.subject || f.subject,
            preview_text: draft.preview_text || f.preview_text,
            ai_generated: true,
            design: {
              ...base,
              blocks: draft.blocks ?? base.blocks,
            } as unknown as Record<string, unknown>,
          }));
          setDirty(true);
          setTab("design");
        }}
      />

      {/* ------------------------------- split ------------------------------ */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* left — editor */}
        <div className="min-w-0 space-y-3">
          <div className="-mx-1 flex flex-wrap gap-0.5 rounded-2xl bg-card-2/80 p-1">
            {EDITOR_TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn("seg-tab", tab === t.id ? "seg-tab-active" : "seg-tab-idle")}
                >
                  <Icon className="size-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {tab === "design" &&
            (codeMode ? (
              <div className="card p-5 text-center">
                <p className="text-[13px] font-semibold">This template is hand-written HTML</p>
                <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-ink-3">
                  It has no block document, so the visual editor has nothing to show. Edit it under
                  HTML, or start from blocks — that replaces the HTML with a compiled design.
                </p>
                <button
                  type="button"
                  className={cn(btn("soft", "sm"), "mt-4")}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: "Replace the hand-written HTML?",
                      description:
                        "Switching to blocks recompiles the body from the visual design. The current HTML is not kept.",
                      confirmLabel: "Use blocks",
                      tone: "danger",
                    });
                    if (!ok) return;
                    setDesign(starterDesign(form.event_key));
                  }}
                >
                  <Layers className="size-3.5" /> Start from blocks
                </button>
              </div>
            ) : (
              <BlockEditor
                design={design}
                onChange={setDesign}
                registerFocus={(t) => (focusRef.current = t)}
              />
            ))}

          {tab === "content" && (
            <div className="card space-y-3 p-4">
              <Field label="Subject" hint={`${form.subject.length} chars`}>
                <input
                  className="input"
                  value={form.subject}
                  onChange={(e) => set("subject", e.target.value)}
                  onFocus={(e) =>
                    (focusRef.current = { el: e.currentTarget, commit: (v) => set("subject", v) })
                  }
                  placeholder="Welcome to {{app_name}}, {{user_first_name}}"
                />
              </Field>
              <Field label="Preview text" hint="Grey line after the subject in the inbox">
                <input
                  className="input"
                  value={form.preview_text}
                  onChange={(e) => set("preview_text", e.target.value)}
                  onFocus={(e) =>
                    (focusRef.current = {
                      el: e.currentTarget,
                      commit: (v) => set("preview_text", v),
                    })
                  }
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="From name"
                  hint="New templates start as Uniklife Team. Blank falls back to the provider default."
                >
                  <input
                    className="input"
                    value={form.from_name}
                    onChange={(e) => set("from_name", e.target.value)}
                    placeholder="Uniklife Team"
                  />
                </Field>
                <Field
                  label="Reply-to"
                  hint="Keep this a monitored address — several templates invite a reply."
                >
                  <input
                    className="input"
                    value={form.reply_to}
                    onChange={(e) => set("reply_to", e.target.value)}
                    placeholder="info@uniklife.com"
                  />
                </Field>
              </div>
              <SubjectPreview subject={preview.subject} preheader={renderTemplate(form.preview_text, sampleVars, true)} />
            </div>
          )}

          {tab === "theme" && design && (
            <ThemeEditor
              design={design}
              onChange={setDesign}
            />
          )}
          {tab === "theme" && !design && (
            <div className="card p-5 text-center text-[13px] text-ink-3">
              Theme controls apply to block designs. This template is hand-written HTML.
            </div>
          )}

          {tab === "code" && (
            <div className="card space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-bold">Compiled HTML</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    className={btn("ghost", "sm")}
                    onClick={() => {
                      void navigator.clipboard?.writeText(compiledHtml);
                      toast("HTML copied", "info");
                    }}
                  >
                    <Copy className="size-3.5" /> Copy
                  </button>
                </div>
              </div>
              {!codeMode && (
                <p className="rounded-lg bg-card-2 px-3 py-2 text-[11px] leading-relaxed text-ink-3">
                  This is generated from the blocks in Design and is rewritten on every save. To hand-edit
                  the HTML, delete every block first — the template then stays in code mode.
                </p>
              )}
              <textarea
                className="input min-h-[420px] resize-y font-mono text-[11px] leading-relaxed"
                value={codeMode ? form.body_html : compiledHtml}
                readOnly={!codeMode}
                onChange={(e) => codeMode && set("body_html", e.target.value)}
                spellCheck={false}
              />
              <Field label="Plain-text fallback" hint={codeMode ? "" : "Generated from blocks"}>
                <textarea
                  className="input min-h-24 resize-y text-[12px]"
                  value={design ? designToText(design) : form.body_text}
                  readOnly={!codeMode}
                  onChange={(e) => codeMode && set("body_text", e.target.value)}
                />
              </Field>
            </div>
          )}

          {tab === "settings" && (
            <SettingsTab
              form={form}
              events={events}
              variables={variables}
              set={set}
              issues={issues}
              onVariablesChanged={onVariablesChanged}
            />
          )}
        </div>

        {/* right — preview + variables */}
        <div className="min-w-0 space-y-3">
          <PreviewPane
            subject={preview.subject}
            html={preview.html}
            device={device}
            onDevice={setDevice}
            issues={issues}
          />
          <VariablePalette
            variables={scopedVars}
            testData={form.test_data}
            eventName={event?.name ?? "this template"}
            onInsert={insertToken}
            onTestData={(token, value) =>
              set("test_data", { ...form.test_data, [token]: value })
            }
          />
        </div>
      </div>

      {testOpen && (
        <SendTestModal
          template={form}
          subject={preview.subject}
          html={preview.html}
          text={renderTemplate(design ? designToText(design) : form.body_text, sampleVars, false)}
          onClose={() => setTestOpen(false)}
        />
      )}
    </div>
  );
}

/* ================================= AI bar ================================= */

const TONES = ["Warm and friendly", "Direct and professional", "Urgent", "Celebratory"];

function AiBar({
  eventKey,
  eventName,
  variables,
  onDraft,
}: {
  eventKey: string;
  eventName: string;
  variables: CommVariable[];
  onDraft: (d: { subject?: string; preview_text?: string; blocks?: EmailBlock[] }) => void;
}) {
  const [brief, setBrief] = useState("");
  const [tone, setTone] = useState(TONES[0]);
  const [busy, setBusy] = useState(false);

  const blurb = aiBlurb(eventName);

  async function run() {
    const text = brief.trim();
    if (!text) {
      toast("Describe what this email should say", "info");
      return;
    }
    setBusy(true);
    const draft = await generateEmailDraft({
      eventKey,
      eventName,
      brief: text,
      tone,
      variables,
    });
    setBusy(false);
    if (draft.error) {
      toast(draft.error, "danger");
      return;
    }
    onDraft(draft);
    toast("AI draft loaded into the designer — edit anything before saving", "ai");
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-ai/25 bg-gradient-to-br from-ai/[0.07] via-card to-brand/[0.05] p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
          <Sparkles className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-extrabold tracking-tight">Write this email with AI</p>
          {/* One string rather than an expression spliced into JSX text: the
              boundary between `}` and the following words is where the space
              between "email" and "using" was being lost. */}
          <p className="text-[11px] text-ink-3">{blurb}</p>
        </div>
      </div>

      {/*
        `.input` hardcodes `width: 100%`, which beats Tailwind's `sm:w-auto` —
        so the tone select claimed the whole row and the brief input, sized by
        `flex-1` (basis 0), collapsed to a sliver of padding. Both controls are
        now wrapped in elements Tailwind can size without fighting that rule:
        the select fills a fixed-width box, and the text field is the only thing
        that grows.
      */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          className="input min-w-0 flex-1 text-[13px]"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !busy) void run();
          }}
          placeholder="What should this email say? e.g. nudge members who never listed a business"
          aria-label="What the email should say"
        />
        <div className="w-full sm:w-48 sm:shrink-0">
          <select
            className="input text-[12px]"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            aria-label="Tone"
          >
            {TONES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={btn("ai", "md", "w-full sm:w-auto sm:shrink-0")}
          disabled={busy}
          onClick={() => void run()}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          {busy ? "Writing…" : "Generate"}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {[
          "Keep it under 80 words",
          "Add a clear single call to action",
          "Mention the deadline",
          "Make it festive for Diwali",
        ].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => setBrief((b) => (b ? `${b}. ${chip}` : chip))}
            className="pill bg-card-2 text-[11px] font-semibold text-ink-2 transition hover:bg-line/70"
          >
            <Bot className="size-3" /> {chip}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ============================== block editor ============================== */

const BLOCK_PALETTE: { type: EmailBlock["type"]; label: string; icon: typeof Type }[] = [
  { type: "heading", label: "Heading", icon: Type },
  { type: "text", label: "Text", icon: Type },
  { type: "button", label: "Button", icon: MousePointerClick },
  { type: "list", label: "List", icon: Layers },
  { type: "panel", label: "Callout", icon: Info },
  { type: "otp", label: "Code box", icon: KeyRound },
  { type: "image", label: "Image", icon: ImageIcon },
  { type: "divider", label: "Divider", icon: Minus },
  { type: "spacer", label: "Spacer", icon: SquareDashed },
  { type: "code", label: "Raw HTML", icon: Code2 },
];

function newBlock(type: EmailBlock["type"]): EmailBlock {
  const base: EmailBlock = { id: blockId(), type };
  switch (type) {
    case "heading":
      return { ...base, text: "Heading", level: 2 };
    case "text":
      return { ...base, text: "Write your message here." };
    case "button":
      return { ...base, text: "Open Uniklife", url: "{{app_url}}", variant: "solid", align: "left" };
    case "list":
      return { ...base, items: ["First point", "Second point"] };
    case "panel":
      return { ...base, text: "Something worth calling out.", tone: "brand" };
    case "otp":
      return { ...base, text: "{{otp}}" };
    case "image":
      return { ...base, src: "", alt: "", size: 520, align: "center" };
    case "spacer":
      return { ...base, size: 16 };
    case "code":
      return { ...base, html: "<p>Raw HTML</p>" };
    default:
      return base;
  }
}

function BlockEditor({
  design,
  onChange,
  registerFocus,
}: {
  design: EmailDesign;
  onChange: (d: EmailDesign) => void;
  registerFocus: (t: FocusTarget | null) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(design.blocks[0]?.id ?? null);

  function update(id: string, patch: Partial<EmailBlock>) {
    onChange({
      ...design,
      blocks: design.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    });
  }
  function move(index: number, dir: -1 | 1) {
    const next = [...design.blocks];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ ...design, blocks: next });
  }
  function remove(id: string) {
    onChange({ ...design, blocks: design.blocks.filter((b) => b.id !== id) });
  }
  function add(type: EmailBlock["type"]) {
    const block = newBlock(type);
    onChange({ ...design, blocks: [...design.blocks, block] });
    setOpenId(block.id);
  }

  return (
    <div className="space-y-3">
      <div className="card divide-y divide-line">
        {design.blocks.length === 0 && (
          <p className="p-6 text-center text-[13px] text-ink-3">
            No blocks. Add one below — or leave it empty to hand-write HTML instead.
          </p>
        )}
        {design.blocks.map((block, i) => {
          const open = openId === block.id;
          const meta = BLOCK_PALETTE.find((p) => p.type === block.type);
          const Icon = meta?.icon ?? Type;
          return (
            <div key={block.id}>
              <div className="flex items-center gap-2 p-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-card-2 text-ink-3">
                  <Icon className="size-3.5" />
                </span>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setOpenId(open ? null : block.id)}
                >
                  <p className="truncate text-[12px] font-bold">{meta?.label ?? block.type}</p>
                  <p className="truncate text-[11px] text-ink-3">
                    {block.text || block.items?.join(" · ") || block.src || block.html || "—"}
                  </p>
                </button>
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-label="Move up"
                    className={btn("ghost", "icon", "size-7")}
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                  >
                    <ChevronUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    className={btn("ghost", "icon", "size-7")}
                    onClick={() => move(i, 1)}
                    disabled={i === design.blocks.length - 1}
                  >
                    <ChevronDown className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete block"
                    className={btn("ghost", "icon", "size-7")}
                    onClick={() => remove(block.id)}
                  >
                    <Trash2 className="size-3.5 text-danger" />
                  </button>
                </div>
              </div>

              {open && (
                <div className="space-y-2.5 border-t border-line bg-card-2/30 p-3">
                  <BlockFields
                    block={block}
                    onChange={(patch) => update(block.id, patch)}
                    registerFocus={registerFocus}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card p-3">
        <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Add block</p>
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_PALETTE.map((p) => {
            const Icon = p.icon;
            return (
              <button key={p.type} type="button" className={btn("soft", "sm")} onClick={() => add(p.type)}>
                <Icon className="size-3.5" /> {p.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function BlockFields({
  block,
  onChange,
  registerFocus,
}: {
  block: EmailBlock;
  onChange: (patch: Partial<EmailBlock>) => void;
  registerFocus: (t: FocusTarget | null) => void;
}) {
  const focus = (commit: (v: string) => void) => (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => registerFocus({ el: e.currentTarget, commit });

  const align = (
    <Field label="Align">
      <select
        className="input"
        value={block.align ?? "left"}
        onChange={(e) => onChange({ align: e.target.value as EmailBlock["align"] })}
      >
        <option value="left">Left</option>
        <option value="center">Center</option>
        <option value="right">Right</option>
      </select>
    </Field>
  );

  switch (block.type) {
    case "heading":
      return (
        <>
          <Field label="Text">
            <input
              className="input"
              value={block.text ?? ""}
              onChange={(e) => onChange({ text: e.target.value })}
              onFocus={focus((v) => onChange({ text: v }))}
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Size">
              <select
                className="input"
                value={String(block.level ?? 2)}
                onChange={(e) => onChange({ level: Number(e.target.value) as 1 | 2 | 3 })}
              >
                <option value="1">Large</option>
                <option value="2">Medium</option>
                <option value="3">Small</option>
              </select>
            </Field>
            {align}
          </div>
        </>
      );

    case "text":
    case "panel":
      return (
        <>
          <Field label="Text" hint="**bold**, *italic*, [label](url)">
            <textarea
              className="input min-h-24 resize-y text-[13px]"
              value={block.text ?? ""}
              onChange={(e) => onChange({ text: e.target.value })}
              onFocus={focus((v) => onChange({ text: v }))}
            />
          </Field>
          {block.type === "panel" ? (
            <Field label="Tone">
              <select
                className="input"
                value={block.tone ?? "brand"}
                onChange={(e) => onChange({ tone: e.target.value as EmailBlock["tone"] })}
              >
                <option value="brand">Brand</option>
                <option value="muted">Neutral</option>
                <option value="success">Success</option>
                <option value="warning">Warning</option>
                <option value="danger">Danger</option>
              </select>
            </Field>
          ) : (
            align
          )}
        </>
      );

    case "button":
      return (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Label">
              <input
                className="input"
                value={block.text ?? ""}
                onChange={(e) => onChange({ text: e.target.value })}
                onFocus={focus((v) => onChange({ text: v }))}
              />
            </Field>
            <Field label="Link" hint="A {{variable}} or https:// URL">
              <input
                className="input font-mono text-[12px]"
                value={block.url ?? ""}
                onChange={(e) => onChange({ url: e.target.value })}
                onFocus={focus((v) => onChange({ url: v }))}
              />
            </Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Style">
              <select
                className="input"
                value={block.variant ?? "solid"}
                onChange={(e) => onChange({ variant: e.target.value as "solid" | "outline" })}
              >
                <option value="solid">Solid</option>
                <option value="outline">Outline</option>
              </select>
            </Field>
            {align}
          </div>
        </>
      );

    case "list":
      return (
        <Field label="Items" hint="One per line">
          <textarea
            className="input min-h-24 resize-y text-[13px]"
            value={(block.items ?? []).join("\n")}
            onChange={(e) => onChange({ items: e.target.value.split("\n") })}
            onFocus={focus((v) => onChange({ items: v.split("\n") }))}
          />
        </Field>
      );

    case "otp":
      return (
        <Field label="Code" hint="Usually the {{otp}} variable">
          <input
            className="input font-mono"
            value={block.text ?? ""}
            onChange={(e) => onChange({ text: e.target.value })}
            onFocus={focus((v) => onChange({ text: v }))}
          />
        </Field>
      );

    case "image":
      return (
        <>
          <Field label="Image URL">
            <input
              className="input font-mono text-[12px]"
              value={block.src ?? ""}
              onChange={(e) => onChange({ src: e.target.value })}
              onFocus={focus((v) => onChange({ src: v }))}
              placeholder="https://…"
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Alt text">
              <input
                className="input"
                value={block.alt ?? ""}
                onChange={(e) => onChange({ alt: e.target.value })}
              />
            </Field>
            <Field label="Width (px)">
              <input
                type="number"
                className="input"
                value={block.size ?? 520}
                onChange={(e) => onChange({ size: Number(e.target.value) || 520 })}
              />
            </Field>
          </div>
          <Field label="Links to (optional)">
            <input
              className="input font-mono text-[12px]"
              value={block.url ?? ""}
              onChange={(e) => onChange({ url: e.target.value })}
            />
          </Field>
        </>
      );

    case "spacer":
      return (
        <Field label="Height (px)">
          <input
            type="number"
            className="input"
            value={block.size ?? 16}
            onChange={(e) => onChange({ size: Number(e.target.value) || 16 })}
          />
        </Field>
      );

    case "code":
      return (
        <Field label="Raw HTML" hint="Inserted as-is inside the body">
          <textarea
            className="input min-h-28 resize-y font-mono text-[12px]"
            value={block.html ?? ""}
            onChange={(e) => onChange({ html: e.target.value })}
            onFocus={focus((v) => onChange({ html: v }))}
            spellCheck={false}
          />
        </Field>
      );

    default:
      return <p className="text-[12px] text-ink-3">Nothing to configure.</p>;
  }
}

/* =============================== theme editor ============================= */

function ThemeEditor({
  design,
  onChange,
}: {
  design: EmailDesign;
  onChange: (d: EmailDesign) => void;
}) {
  const theme = { ...DEFAULT_THEME, ...design.theme };
  const set = <K extends keyof typeof theme>(k: K, v: (typeof theme)[K]) =>
    onChange({ ...design, theme: { ...theme, [k]: v } });

  return (
    <div className="card space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <ColorField label="Brand" value={theme.brand} onChange={(v) => set("brand", v)} />
        <ColorField label="Page" value={theme.bg} onChange={(v) => set("bg", v)} />
        <ColorField label="Card" value={theme.card} onChange={(v) => set("card", v)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Width (px)">
          <input
            type="number"
            className="input"
            value={theme.width}
            onChange={(e) => set("width", Math.max(320, Math.min(760, Number(e.target.value) || 600)))}
          />
        </Field>
        <Field label="Card radius">
          <input
            type="number"
            className="input"
            value={theme.radius}
            onChange={(e) => set("radius", Math.max(0, Math.min(32, Number(e.target.value) || 0)))}
          />
        </Field>
        <Field label="Button radius">
          <input
            type="number"
            className="input"
            value={theme.buttonRadius}
            onChange={(e) => set("buttonRadius", Math.max(0, Math.min(32, Number(e.target.value) || 0)))}
          />
        </Field>
      </div>

      <ToggleRow
        label="Show logo"
        desc="Header image at the top of the card"
        on={theme.showLogo}
        onToggle={() => set("showLogo", !theme.showLogo)}
      />
      {theme.showLogo && (
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <Field label="Logo URL">
            <input
              className="input font-mono text-[12px]"
              value={theme.logoUrl}
              onChange={(e) => set("logoUrl", e.target.value)}
            />
          </Field>
          <Field label="Width">
            <input
              type="number"
              className="input"
              value={theme.logoWidth}
              onChange={(e) => set("logoWidth", Number(e.target.value) || 116)}
            />
          </Field>
        </div>
      )}

      <ToggleRow
        label="Show footer"
        desc="Legal line, address and unsubscribe"
        on={theme.showFooter}
        onToggle={() => set("showFooter", !theme.showFooter)}
      />
      {theme.showFooter && (
        <>
          <Field label="Footer note">
            <input
              className="input text-[13px]"
              value={theme.footerNote}
              onChange={(e) => set("footerNote", e.target.value)}
            />
          </Field>
          <Field label="Address line">
            <input
              className="input text-[13px]"
              value={theme.address}
              onChange={(e) => set("address", e.target.value)}
            />
          </Field>
          <ToggleRow
            label="Unsubscribe links"
            desc="Required for marketing email. Transactional email may omit them."
            on={theme.showUnsubscribe}
            onToggle={() => set("showUnsubscribe", !theme.showUnsubscribe)}
          />
        </>
      )}
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          className="size-9 shrink-0 cursor-pointer rounded-lg border border-line bg-card"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff"}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} colour`}
        />
        <input
          className="input font-mono text-[12px]"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </Field>
  );
}

function ToggleRow({
  label,
  desc,
  on,
  onToggle,
}: {
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{label}</p>
        <p className="text-[11px] leading-relaxed text-ink-3">{desc}</p>
      </div>
      <Switch label={label} on={on} onToggle={onToggle} />
    </div>
  );
}

/* ============================== settings tab ============================== */

function SettingsTab({
  form,
  events,
  variables,
  set,
  issues,
  onVariablesChanged,
}: {
  form: CommTemplate;
  events: CommEvent[];
  variables: CommVariable[];
  set: <K extends keyof CommTemplate>(k: K, v: CommTemplate[K]) => void;
  issues: { level: "error" | "warn"; message: string }[];
  onVariablesChanged: () => Promise<void>;
}) {
  return (
    <div className="card space-y-3 p-4">
      <Field label="Send on" hint="The moment this template is used">
        <select
          className="input"
          value={form.event_key}
          onChange={(e) => set("event_key", e.target.value)}
        >
          <option value="">— Untagged (never sends) —</option>
          {eventGroupsFor(events).map((g) => {
            const rows = events.filter((e) => eventInGroup(e, g.key));
            if (!rows.length) return null;
            return (
              <optgroup key={g.key} label={g.label}>
                {rows.map((e) => (
                  <option key={e.key} value={e.key}>
                    {e.name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </Field>

      <ToggleRow
        label="Default for this event"
        desc="The one template that actually sends. Turning this on demotes the current default."
        on={form.is_default}
        onToggle={() => set("is_default", !form.is_default)}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Key" hint="Unique id used in code">
          <input
            className="input font-mono text-[12px]"
            value={form.key}
            onChange={(e) => set("key", e.target.value)}
          />
        </Field>
        <Field label="Locale">
          <input className="input" value={form.locale} onChange={(e) => set("locale", e.target.value)} />
        </Field>
      </div>

      <Field label="Category">
        <input
          className="input"
          value={form.category}
          onChange={(e) => set("category", e.target.value)}
          placeholder="lifecycle, auth, subscription…"
        />
      </Field>

      {form.event_key && (
        <EventVariablesEditor
          eventKey={form.event_key}
          eventName={events.find((e) => e.key === form.event_key)?.name ?? form.event_key}
          variables={variables.filter((v) => v.scope === form.event_key)}
          onChanged={onVariablesChanged}
        />
      )}

      <div className="rounded-xl border border-line bg-card-2/40 p-3">
        <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Checks</p>
        {issues.length === 0 ? (
          <p className="flex items-center gap-1.5 text-[12px] text-success">
            <CheckCircle2 className="size-3.5" /> Nothing to flag.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {issues.map((i, n) => (
              <li key={n} className="flex items-start gap-1.5 text-[12px] leading-relaxed">
                <AlertTriangle
                  className={cn("mt-0.5 size-3.5 shrink-0", i.level === "error" ? "text-danger" : "text-warning")}
                />
                <span className={i.level === "error" ? "text-danger" : "text-ink-2"}>{i.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* --------------------------- event variables ------------------------------- */

/**
 * Add and remove this event's own merge variables.
 *
 * The globals are fixed, but an event you invented has whatever tokens your
 * message needs. Adding one here feeds four things at once: the insert palette,
 * the live preview's sample value, the linter (which otherwise flags it as
 * unknown and warns it will send empty), and the AI prompt — which is built from
 * this same list, so the model is told to use your token rather than inventing
 * its own.
 */
function EventVariablesEditor({
  eventKey,
  eventName,
  variables,
  onChanged,
}: {
  eventKey: string;
  eventName: string;
  variables: CommVariable[];
  onChanged: () => Promise<void>;
}) {
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [example, setExample] = useState("");
  const [isLink, setIsLink] = useState(false);
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!token.trim()) {
      toast("Give the variable a token", "info");
      return;
    }
    setBusy(true);
    const r = await addCommVariable({ scope: eventKey, token, label, example, isLink });
    setBusy(false);
    if (r.error) {
      toast(r.error, "danger");
      return;
    }
    setToken("");
    setLabel("");
    setExample("");
    setIsLink(false);
    await onChanged();
    toast("Variable added", "success");
  }

  async function remove(v: CommVariable) {
    const { error } = await deleteCommVariable(v.id);
    if (error) {
      toast(error, "danger");
      return;
    }
    await onChanged();
    toast(`{{${v.token}}} removed`, "info");
  }

  const slug = slugifyKey(token);

  return (
    <div className="rounded-xl border border-line bg-card-2/40 p-3">
      <p className="mb-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
        Variables for {eventName}
      </p>
      <p className="mb-2.5 text-[11px] leading-relaxed text-ink-3">
        Your own tokens, on top of the globals. The AI is told about these, so it writes copy that
        uses them.
      </p>

      {variables.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {variables.map((v) => (
            <div key={v.id} className="flex items-center gap-2">
              <code className="shrink-0 text-[11px] text-ai">{`{{${v.token}}}`}</code>
              <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">
                {v.label}
                {v.example && <span className="text-ink-3"> · e.g. {v.example}</span>}
              </span>
              {v.is_link && <Pill tone="muted">link</Pill>}
              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => void remove(v)}
                aria-label={`Remove ${v.token}`}
              >
                <Trash2 className="size-3.5 text-danger" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Token" hint={slug && slug !== token ? `saved as ${slug}` : "letters, digits, _"}>
          <input
            className="input font-mono text-[12px]"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="offer_code"
          />
        </Field>
        <Field label="Label">
          <input
            className="input text-[13px]"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Offer code"
          />
        </Field>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <Field label="Example value" hint="Used by the preview">
          <input
            className="input text-[13px]"
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="DIWALI25"
          />
        </Field>
        <button
          type="button"
          onClick={() => setIsLink((v) => !v)}
          className={cn(
            "pill self-end font-semibold",
            isLink ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-3",
          )}
        >
          it&rsquo;s a link
        </button>
        <button
          type="button"
          className={cn(btn("soft", "md"), "self-end")}
          disabled={busy}
          onClick={() => void add()}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Add
        </button>
      </div>
    </div>
  );
}

/* =============================== preview pane ============================= */

function SubjectPreview({ subject, preheader }: { subject: string; preheader: string }) {
  return (
    <div className="rounded-xl border border-line bg-card-2/40 p-3">
      <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Inbox line</p>
      <div className="flex gap-2.5">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/12 text-[11px] font-black text-brand">
          U
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold">{subject || "(no subject)"}</p>
          <p className="truncate text-[12px] text-ink-3">{preheader || "No preview text set"}</p>
        </div>
      </div>
    </div>
  );
}

function PreviewPane({
  subject,
  html,
  device,
  onDevice,
  issues,
}: {
  subject: string;
  html: string;
  device: "desktop" | "mobile";
  onDevice: (d: "desktop" | "mobile") => void;
  issues: { level: "error" | "warn"; message: string }[];
}) {
  const errors = issues.filter((i) => i.level === "error").length;
  const warns = issues.length - errors;

  return (
    <div className="card overflow-hidden xl:sticky xl:top-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <span className="flex size-7 items-center justify-center rounded-lg bg-brand/10 text-brand">
          <Eye className="size-3.5" />
        </span>
        <p className="min-w-0 flex-1 truncate text-[12px] font-bold">{subject || "(no subject)"}</p>
        {errors > 0 && <Pill tone="danger">{errors} to fix</Pill>}
        {errors === 0 && warns > 0 && <Pill tone="warning">{warns} note{warns > 1 ? "s" : ""}</Pill>}
        {issues.length === 0 && <Pill tone="success">clean</Pill>}
        <div className="flex rounded-lg bg-card-2 p-0.5">
          <button
            type="button"
            aria-label="Desktop preview"
            onClick={() => onDevice("desktop")}
            className={cn(
              "flex size-7 items-center justify-center rounded-md transition",
              device === "desktop" ? "bg-card text-ink shadow-soft" : "text-ink-3",
            )}
          >
            <Monitor className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Mobile preview"
            onClick={() => onDevice("mobile")}
            className={cn(
              "flex size-7 items-center justify-center rounded-md transition",
              device === "mobile" ? "bg-card text-ink shadow-soft" : "text-ink-3",
            )}
          >
            <Smartphone className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="flex justify-center bg-[#eef1f7] p-3 dark:bg-[#0e1116]">
        {/*
          Email bodies are arbitrary rich HTML, and raw-HTML blocks let staff
          paste whatever they like. Rendering that with dangerouslySetInnerHTML
          would execute any <script>/onerror= it contains in the admin's own
          session. A fully-restricted iframe (empty sandbox — no scripts, no
          same-origin, no forms) shows the HTML and CSS faithfully while
          neutralising active content and isolating it from app state.
        */}
        <iframe
          title="Email preview"
          sandbox=""
          srcDoc={html || "<p style=\"font-family:sans-serif;color:#8a8f98\">Nothing to preview yet.</p>"}
          className={cn(
            "h-[62vh] min-h-[420px] rounded-xl border border-line bg-white transition-all",
            device === "mobile" ? "w-[390px] max-w-full" : "w-full",
          )}
        />
      </div>
    </div>
  );
}

/* ============================ variable palette ============================ */

function VariablePalette({
  variables,
  testData,
  eventName,
  onInsert,
  onTestData,
}: {
  variables: CommVariable[];
  testData: Record<string, string>;
  eventName: string;
  onInsert: (token: string) => void;
  onTestData: (token: string, value: string) => void;
}) {
  const [showValues, setShowValues] = useState(false);

  return (
    <div className="card p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-ai/10 text-ai">
          <Variable className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-bold">Variables</p>
          <p className="truncate text-[11px] text-ink-3">
            Click one to drop it where your cursor is — {eventName}
          </p>
        </div>
        <button
          type="button"
          className={btn("ghost", "sm")}
          onClick={() => setShowValues((v) => !v)}
        >
          {showValues ? "Hide" : "Sample values"}
        </button>
      </div>

      {showValues ? (
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {variables.map((v) => (
            <div key={`${v.scope}.${v.token}`} className="flex items-center gap-2">
              <code className="w-40 shrink-0 truncate text-[11px] text-ink-2">{`{{${v.token}}}`}</code>
              <input
                className="input h-8 flex-1 text-[12px]"
                value={testData[v.token] ?? ""}
                placeholder={v.example}
                onChange={(e) => onTestData(v.token, e.target.value)}
              />
            </div>
          ))}
          {variables.length === 0 && (
            <p className="py-3 text-center text-[12px] text-ink-3">
              Tag this template to an event to get its variables.
            </p>
          )}
        </div>
      ) : (
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
          {variables.map((v) => (
            <button
              key={`${v.scope}.${v.token}`}
              type="button"
              title={`${v.label} — e.g. ${v.example}`}
              onClick={() => onInsert(v.token)}
              className={cn(
                "pill font-mono text-[11px] font-semibold transition",
                v.scope === "global"
                  ? "bg-card-2 text-ink-2 hover:bg-line/70"
                  : "bg-ai/10 text-ai hover:bg-ai/15",
              )}
            >
              {v.token}
            </button>
          ))}
          {variables.length === 0 && (
            <p className="py-3 text-center text-[12px] text-ink-3">
              Tag this template to an event to get its variables.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================== send test ================================= */

function SendTestModal({
  template,
  subject,
  html,
  text,
  onClose,
}: {
  template: CommTemplate;
  subject: string;
  html: string;
  text: string;
  onClose: () => void;
}) {
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!to.includes("@")) {
      toast("Enter a valid email address", "danger");
      return;
    }
    setBusy(true);
    const r = await sendTestEmail({
      to: to.trim(),
      subject,
      html,
      text,
      template_id: template.id || undefined,
      from_name: template.from_name || undefined,
      reply_to: template.reply_to || undefined,
    });
    setBusy(false);
    if (r.ok) {
      toast(`Sent via ${r.vendor}${r.latency_ms ? ` · ${r.latency_ms}ms` : ""}`, "success");
      onClose();
    } else {
      toast(r.error || "Send failed", "danger");
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Send a test"
      sub="Goes out through the default email provider, with sample values merged in"
      icon={<Send className="size-4" />}
      size="sm"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "md", "flex-1")}
            disabled={busy}
            onClick={() => void send()}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Send
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Send to">
          <input
            className="input"
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="you@example.com"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy) void send();
            }}
          />
        </Field>
        <div className="rounded-xl border border-line bg-card-2/40 p-3">
          <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Subject</p>
          <p className="mt-1 text-[13px] font-semibold">{subject || "(no subject)"}</p>
        </div>
        <p className="text-[11px] leading-relaxed text-ink-3">
          This sends the current editor state, including unsaved edits. Unresolved variables are sent
          blank rather than as <code>{"{{token}}"}</code>.
        </p>
      </div>
    </Modal>
  );
}
