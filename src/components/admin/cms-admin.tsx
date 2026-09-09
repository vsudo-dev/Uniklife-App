"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  GalleryHorizontal,
  HelpCircle,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  Mail,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  CMS_KINDS,
  cmsBodyToHtml,
  cmsKindMeta,
  deleteCmsDocument,
  emptyCmsDoc,
  listCmsDocuments,
  saveCmsDocument,
  slugify,
  uploadCmsImage,
  type CmsDocument,
  type CmsKind,
  type CmsStatus,
} from "@/lib/cms";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FeedPromoAdmin } from "./feed-promo-admin";
import { LandingBuilder } from "./landing-builder";
import { Kpi, Panel, Pill, SectionHead, type Tone } from "./widgets";

const KIND_ICON: Record<CmsKind, typeof FileText> = {
  page: FileText,
  blog: BookOpen,
  help: HelpCircle,
  legal: Scale,
  banner: Megaphone,
  email: Mail,
};

type Props = { defaultTab?: string };

export function CmsAdmin({ defaultTab = "overview" }: Props) {
  const [docs, setDocs] = useState<CmsDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CmsDocument | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await listCmsDocuments();
    if (err) {
      setError(err);
      setDocs([]);
    } else {
      setDocs(data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const byKind: Record<CmsKind, { total: number; published: number; draft: number }> = {
      page: { total: 0, published: 0, draft: 0 },
      blog: { total: 0, published: 0, draft: 0 },
      help: { total: 0, published: 0, draft: 0 },
      legal: { total: 0, published: 0, draft: 0 },
      banner: { total: 0, published: 0, draft: 0 },
      email: { total: 0, published: 0, draft: 0 },
    };
    for (const d of docs) {
      byKind[d.kind].total += 1;
      if (d.status === "published") byKind[d.kind].published += 1;
      if (d.status === "draft") byKind[d.kind].draft += 1;
    }
    return byKind;
  }, [docs]);

  const publishedTotal = docs.filter((d) => d.status === "published").length;
  const draftTotal = docs.filter((d) => d.status === "draft").length;

  async function onSave(doc: CmsDocument) {
    setSaving(true);
    setEditing(doc);
    const { data, error: err } = await saveCmsDocument(doc);
    setSaving(false);
    if (err || !data) {
      toast(err ?? "Could not save document", "danger");
      return;
    }
    toast(
      doc.status === "published"
        ? "Published"
        : doc.id
          ? "Document updated"
          : "Document created",
      "success",
    );
    setEditing(data);
    await load();
  }

  async function onDelete(id: string) {
    if (!id) return;
    const ok = await confirmDialog({
      title: "Delete document permanently?",
      description: "This CMS page or article will be removed and can’t be recovered.",
      confirmLabel: "Delete document",
      tone: "danger",
    });
    if (!ok) return;
    const { error: err } = await deleteCmsDocument(id);
    if (err) {
      toast(err, "danger");
      return;
    }
    toast("Document deleted", "info");
    setEditing(null);
    await load();
  }

  function startNew(kind: CmsKind) {
    setEditing(emptyCmsDoc(kind));
  }

  if (editing) {
    return (
      <CmsEditor
        doc={editing}
        saving={saving}
        onChange={setEditing}
        onSave={(doc) => void onSave(doc)}
        onDelete={() => void onDelete(editing.id)}
        onBack={() => setEditing(null)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="CMS"
        sub="Landing pages, feed showcase, blog, help, legal, banners & email templates — live"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              Reload
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => startNew("page")}>
              <Plus className="size-3.5" /> New page
            </button>
          </div>
        }
      />

      {error ? (
        <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px]">
          <p className="font-bold text-warning">Could not load CMS</p>
          <p className="mt-1 text-ink-2">{error}</p>
          <p className="mt-2 text-[11px] text-ink-3">
            Apply migration <code className="rounded bg-card-2 px-1">0012_cms.sql</code> then reload.
          </p>
          <button type="button" className={btn("soft", "sm", "mt-3")} onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : null}

      <Tabs
        urlKey="tab"
        defaultId={defaultTab}
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <OverviewTab
                loading={loading}
                docs={docs}
                counts={counts}
                publishedTotal={publishedTotal}
                draftTotal={draftTotal}
                onOpen={setEditing}
                onNew={startNew}
              />
            ),
          },
          {
            id: "landing",
            label: "Landing page",
            content: (
              <div className="space-y-3">
                <div className="card flex flex-wrap items-center gap-3 border border-brand/20 bg-brand/5 p-4">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
                    <LayoutTemplate className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold">The public homepage</p>
                    <p className="text-[11px] text-ink-3">
                      Drag sections into order, hide what you do not need, rewrite the copy ·
                      published to{" "}
                      <code className="rounded bg-card-2 px-1">system_settings.landing_page</code>
                    </p>
                  </div>
                  <Link
                    href="/"
                    target="_blank"
                    rel="noreferrer"
                    className={btn("ghost", "sm")}
                  >
                    Open live page <ExternalLink className="size-3.5" />
                  </Link>
                </div>
                <LandingBuilder />
              </div>
            ),
          },
          {
            id: "feed",
            label: "Feed showcase",
            content: (
              <div className="space-y-3">
                <div className="card flex flex-wrap items-center gap-3 border border-brand/20 bg-brand/5 p-4">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
                    <GalleryHorizontal className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold">Home feed flip cards</p>
                    <p className="text-[11px] text-ink-3">
                      Editable spotlight rail above the composer · published to{" "}
                      <code className="rounded bg-card-2 px-1">system_settings.feed_promo</code>
                    </p>
                  </div>
                  <Pill tone="brand">Live on /home</Pill>
                </div>
                <FeedPromoAdmin embedded />
              </div>
            ),
          },
          ...CMS_KINDS.map((k) => ({
            id: k.id,
            label: k.label,
            badge: counts[k.id].total || undefined,
            content: (
              <KindList
                kind={k.id}
                docs={docs.filter((d) => d.kind === k.id)}
                loading={loading}
                onOpen={setEditing}
                onNew={() => startNew(k.id)}
              />
            ),
          })),
        ]}
      />
    </div>
  );
}

/* -------------------------------- overview -------------------------------- */

function OverviewTab({
  loading,
  docs,
  counts,
  publishedTotal,
  draftTotal,
  onOpen,
  onNew,
}: {
  loading: boolean;
  docs: CmsDocument[];
  counts: Record<CmsKind, { total: number; published: number; draft: number }>;
  publishedTotal: number;
  draftTotal: number;
  onOpen: (d: CmsDocument) => void;
  onNew: (k: CmsKind) => void;
}) {
  const recent = [...docs].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Documents" value={loading ? "…" : String(docs.length)} icon={FileText} tone="brand" />
        <Kpi label="Published" value={loading ? "…" : String(publishedTotal)} icon={CheckCircle2} tone="success" />
        <Kpi label="Drafts" value={loading ? "…" : String(draftTotal)} icon={Pencil} tone="warning" />
        <Kpi label="Feed showcase" value="Live" icon={Sparkles} tone="ai" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            /* tabs are parent-controlled; deep link for feed via hash not needed — user can click tab */
          }}
          className="card card-hover flex items-start gap-3 p-4 text-left"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-ai/10 text-ai">
            <GalleryHorizontal className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-bold">Feed flip showcase</span>
            <span className="block text-[11px] text-ink-3">Home rail · open Feed showcase tab</span>
          </span>
        </button>
        {CMS_KINDS.map((k) => {
          const Icon = KIND_ICON[k.id];
          const c = counts[k.id];
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => onNew(k.id)}
              className="card card-hover flex items-start gap-3 p-4 text-left"
            >
              <span className={cn("flex size-9 items-center justify-center rounded-xl", kindToneBg(k.id))}>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold">{k.label}</span>
                <span className="block text-[11px] text-ink-3">
                  {c.total} total · {c.published} live · {c.draft} draft
                </span>
              </span>
              <Plus className="size-4 shrink-0 text-ink-3" />
            </button>
          );
        })}
      </div>

      <Panel title="Recently updated" sub="Click a row to edit">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading documents…
          </div>
        ) : recent.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">No documents yet — create a page or apply the CMS migration.</p>
        ) : (
          <div className="divide-y divide-line">
            {recent.map((d) => {
              const Icon = KIND_ICON[d.kind];
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpen(d)}
                  className="flex w-full items-center gap-3 py-2.5 text-left transition hover:bg-card-2/60"
                >
                  <Icon className="size-4 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{d.title}</span>
                    <span className="block truncate text-[11px] text-ink-3">
                      {cmsKindMeta(d.kind).singular} · /{d.slug}
                    </span>
                  </span>
                  <StatusPill status={d.status} />
                </button>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

/* -------------------------------- kind list -------------------------------- */

function KindList({
  kind,
  docs,
  loading,
  onOpen,
  onNew,
}: {
  kind: CmsKind;
  docs: CmsDocument[];
  loading: boolean;
  onOpen: (d: CmsDocument) => void;
  onNew: () => void;
}) {
  const meta = cmsKindMeta(kind);
  const Icon = KIND_ICON[kind];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn("flex size-8 items-center justify-center rounded-lg", kindToneBg(kind))}>
            <Icon className="size-4" />
          </span>
          <div>
            <p className="text-[14px] font-bold">{meta.label}</p>
            <p className="text-[11px] text-ink-3">{meta.hint}</p>
          </div>
        </div>
        <button type="button" className={btn("primary", "sm")} onClick={onNew}>
          <Plus className="size-3.5" /> New {meta.singular.toLowerCase()}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-12 text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      ) : docs.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-[13px] font-semibold">No {meta.label.toLowerCase()} yet</p>
          <p className="mt-1 text-[12px] text-ink-3">Create your first {meta.singular.toLowerCase()} to publish it live.</p>
          <button type="button" className={btn("primary", "sm", "mt-4")} onClick={onNew}>
            <Plus className="size-3.5" /> Create
          </button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {docs.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onOpen(d)}
              className="card card-hover flex flex-col gap-2 p-4 text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13px] font-bold leading-snug">{d.title}</p>
                <StatusPill status={d.status} />
              </div>
              <p className="line-clamp-2 text-[12px] text-ink-3">{d.summary || "No summary"}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[11px] text-ink-3">
                <code className="truncate rounded bg-card-2 px-1.5 py-0.5 font-mono text-[10px]">/{d.slug}</code>
                <span>{new Date(d.updated_at).toLocaleDateString()}</span>
              </div>
              {d.status === "published" && d.kind !== "email" && d.kind !== "banner" ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand">
                  <Eye className="size-3" /> Public at /content/{d.kind}/{d.slug}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- editor ----------------------------------- */

function CmsEditor({
  doc,
  saving,
  onChange,
  onSave,
  onDelete,
  onBack,
}: {
  doc: CmsDocument;
  saving: boolean;
  onChange: (d: CmsDocument) => void;
  onSave: (doc: CmsDocument) => void;
  onDelete: () => void;
  onBack: () => void;
}) {
  const meta = cmsKindMeta(doc.kind);
  const isBanner = doc.kind === "banner";
  const isEmail = doc.kind === "email";
  const publicPath = `/content/${doc.kind}/${doc.slug}`;
  const [uploading, setUploading] = useState(false);

  function patch(p: Partial<CmsDocument>): CmsDocument {
    const next = { ...doc, ...p };
    onChange(next);
    return next;
  }

  async function onFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    const { url, error } = await uploadCmsImage(file);
    setUploading(false);
    if (error || !url) {
      toast(error ?? "Upload failed", "danger");
      return;
    }
    patch({ image_url: url });
    toast("Image uploaded", "success");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" /> Back to CMS
        </button>
        <div className="flex flex-wrap gap-2">
          {doc.id && doc.status === "published" && !isEmail && !isBanner ? (
            <Link href={publicPath} target="_blank" className={btn("ghost", "sm")}>
              <ExternalLink className="size-3.5" /> View public
            </Link>
          ) : null}
          {doc.id ? (
            <button type="button" className={btn("ghost", "sm")} onClick={onDelete}>
              <Trash2 className="size-3.5 text-danger" /> Delete
            </button>
          ) : null}
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={saving}
            onClick={() => onSave({ ...doc, status: "draft" })}
          >
            <Archive className="size-3.5" /> Save draft
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={saving || !doc.title.trim()}
            onClick={() => onSave({ ...doc, status: "published" })}
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            {doc.status === "published" ? "Save" : "Publish"}
          </button>
        </div>
      </div>

      <SectionHead
        title={`${doc.id ? "Edit" : "New"} ${meta.singular.toLowerCase()}`}
        sub={`${meta.label} · ${doc.status}`}
        actions={<StatusPill status={doc.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-3">
          <Panel title="Content">
            <div className="space-y-3">
              <Field label="Title">
                <input
                  className="input h-10 w-full"
                  value={doc.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    const next: Partial<CmsDocument> = { title };
                    if (!doc.id) next.slug = slugify(title);
                    patch(next);
                  }}
                />
              </Field>
              <Field label="Slug" hint="URL segment — unique per type">
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  value={doc.slug}
                  onChange={(e) => patch({ slug: slugify(e.target.value) })}
                />
              </Field>
              <Field label="Summary">
                <input
                  className="input h-10 w-full"
                  value={doc.summary}
                  onChange={(e) => patch({ summary: e.target.value })}
                  placeholder="Short description for lists & SEO"
                />
              </Field>
              {!isBanner ? (
                <Field label={isEmail ? "Template body" : "Body (Markdown)"} hint={isEmail ? "Use {{name}}, {{reset_url}} placeholders" : "Supports # headings, lists, **bold**"}>
                  <textarea
                    className="input min-h-[280px] w-full resize-y font-mono text-[12px] leading-relaxed"
                    value={doc.body}
                    onChange={(e) => patch({ body: e.target.value })}
                    placeholder={isEmail ? "Subject: …\n\nHi {{name}},…" : "# Heading\n\nWrite your content…"}
                  />
                </Field>
              ) : null}
            </div>
          </Panel>

          {!isBanner && !isEmail && doc.body ? (
            <Panel title="Preview" sub="How the public page roughly renders">
              <div
                className="prose-cms max-w-none space-y-2 text-[13px] leading-relaxed text-ink-2 [&_h1]:text-xl [&_h1]:font-extrabold [&_h1]:text-ink [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink [&_h3]:text-sm [&_h3]:font-bold [&_code]:rounded [&_code]:bg-card-2 [&_code]:px-1 [&_ul]:list-disc [&_ul]:pl-5"
                dangerouslySetInnerHTML={{ __html: cmsBodyToHtml(doc.body) }}
              />
            </Panel>
          ) : null}
        </div>

        <div className="space-y-3">
          <Panel title="Status & options">
            <div className="space-y-3">
              <Field label="Status">
                <select
                  className="input h-10 w-full"
                  value={doc.status}
                  onChange={(e) => patch({ status: e.target.value as CmsStatus })}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </Field>
              <Field label="Sort order" hint="Lower numbers appear first">
                <input
                  type="number"
                  className="input h-10 w-full"
                  value={doc.sort_order}
                  onChange={(e) => patch({ sort_order: Number(e.target.value) || 0 })}
                />
              </Field>
              {(isBanner || doc.kind === "page") && (
                <>
                  <Field label="Link / path">
                    <input
                      className="input h-10 w-full font-mono text-[12px]"
                      value={doc.href ?? ""}
                      onChange={(e) => patch({ href: e.target.value })}
                      placeholder="/explore"
                    />
                  </Field>
                  <Field label="CTA label">
                    <input
                      className="input h-10 w-full"
                      value={doc.cta_label ?? ""}
                      onChange={(e) => patch({ cta_label: e.target.value })}
                      placeholder="Learn more"
                    />
                  </Field>
                </>
              )}
              {isBanner ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                  <div>
                    <p className="text-[13px] font-bold">Show on home</p>
                    <p className="text-[11px] text-ink-3">Placement · home strip</p>
                  </div>
                  <Switch
                    on={String(doc.meta?.placement ?? "home") === "home"}
                    onToggle={() =>
                      patch({
                        meta: {
                          ...doc.meta,
                          placement: doc.meta?.placement === "home" ? "none" : "home",
                        },
                      })
                    }
                    label="Home banner"
                  />
                </div>
              ) : null}
            </div>
          </Panel>

          {(isBanner || doc.kind === "blog" || doc.kind === "page") && (
            <Panel title="Cover image">
              <div
                className="mb-2 flex aspect-[16/9] items-center justify-center overflow-hidden rounded-xl border border-dashed border-line bg-card-2"
                style={
                  doc.image_url
                    ? { backgroundImage: `url(${doc.image_url})`, backgroundSize: "cover", backgroundPosition: "center" }
                    : undefined
                }
              >
                {!doc.image_url ? <ImagePlus className="size-7 text-ink-3" /> : null}
              </div>
              <Field label="Image URL">
                <input
                  className="input h-10 w-full font-mono text-[11px]"
                  value={doc.image_url ?? ""}
                  onChange={(e) => patch({ image_url: e.target.value || null })}
                  placeholder="https://… or upload below"
                />
              </Field>
              <div className="mt-2 flex gap-2">
                <label className={btn("soft", "sm", "cursor-pointer")}>
                  {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      void onFile(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>
                {doc.image_url ? (
                  <button type="button" className={btn("ghost", "sm")} onClick={() => patch({ image_url: null })}>
                    Clear
                  </button>
                ) : null}
              </div>
            </Panel>
          )}

          {doc.id ? (
            <Panel title="Meta">
              <div className="space-y-1.5 text-[11px] text-ink-3">
                <p>
                  ID · <code className="font-mono text-ink-2">{doc.id}</code>
                </p>
                <p>Updated · {new Date(doc.updated_at).toLocaleString()}</p>
                {doc.published_at ? <p>Published · {new Date(doc.published_at).toLocaleString()}</p> : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- bits ------------------------------------- */

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      {children}
      {hint ? <span className="block text-[10px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

function StatusPill({ status }: { status: CmsStatus }) {
  const tone: Tone =
    status === "published" ? "success" : status === "archived" ? "muted" : "warning";
  return <Pill tone={tone}>{status}</Pill>;
}

function kindToneBg(kind: CmsKind) {
  switch (kind) {
    case "page":
      return "bg-brand/10 text-brand";
    case "blog":
      return "bg-analytics/10 text-analytics";
    case "help":
      return "bg-success/10 text-success";
    case "legal":
      return "bg-card-2 text-ink-2";
    case "banner":
      return "bg-warning/10 text-warning";
    case "email":
      return "bg-ai/10 text-ai";
  }
}
