/* ---------------------------------------------------------------------------
   CMS — pages, blog, help, legal, banners, email templates.
   Stored in public.cms_documents; feed showcase stays in system_settings.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import { maybeCompressImage } from "@/lib/image-compress";
import { sanitizeHtml } from "@/lib/sanitize-html";

export type CmsKind = "page" | "blog" | "help" | "legal" | "banner" | "email";
export type CmsStatus = "draft" | "published" | "archived";

export type CmsDocument = {
  id: string;
  kind: CmsKind;
  slug: string;
  title: string;
  summary: string;
  body: string;
  status: CmsStatus;
  image_url: string | null;
  href: string | null;
  cta_label: string | null;
  sort_order: number;
  meta: Record<string, unknown>;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export const CMS_KINDS: {
  id: CmsKind;
  label: string;
  singular: string;
  hint: string;
}[] = [
  { id: "page", label: "Landing pages", singular: "Page", hint: "Marketing & product pages" },
  { id: "blog", label: "Blog", singular: "Post", hint: "Announcements & articles" },
  { id: "help", label: "Help center", singular: "Article", hint: "FAQs & how-tos" },
  { id: "legal", label: "Legal", singular: "Policy", hint: "Terms, privacy, refund" },
  { id: "banner", label: "Banners", singular: "Banner", hint: "Home & in-app promos" },
  { id: "email", label: "Email templates", singular: "Template", hint: "Transactional copy" },
];

export function cmsKindMeta(kind: CmsKind) {
  return CMS_KINDS.find((k) => k.id === kind) ?? CMS_KINDS[0];
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "untitled";
}

export function emptyCmsDoc(kind: CmsKind, partial?: Partial<CmsDocument>): CmsDocument {
  const title = partial?.title ?? `New ${cmsKindMeta(kind).singular.toLowerCase()}`;
  const now = new Date().toISOString();
  return {
    id: "",
    kind,
    slug: partial?.slug ?? slugify(title),
    title,
    summary: partial?.summary ?? "",
    body: partial?.body ?? "",
    status: partial?.status ?? "draft",
    image_url: partial?.image_url ?? null,
    href: partial?.href ?? (kind === "banner" ? "/explore" : null),
    cta_label: partial?.cta_label ?? (kind === "banner" ? "Learn more" : null),
    sort_order: partial?.sort_order ?? 0,
    meta: partial?.meta ?? (kind === "banner" ? { placement: "home", tone: "brand" } : {}),
    published_at: partial?.published_at ?? null,
    created_at: partial?.created_at ?? now,
    updated_at: partial?.updated_at ?? now,
  };
}

function mapRow(raw: Record<string, unknown>): CmsDocument {
  return {
    id: String(raw.id ?? ""),
    kind: (raw.kind as CmsKind) || "page",
    slug: String(raw.slug ?? ""),
    title: String(raw.title ?? ""),
    summary: String(raw.summary ?? ""),
    body: String(raw.body ?? ""),
    status: (raw.status as CmsStatus) || "draft",
    image_url: raw.image_url == null ? null : String(raw.image_url),
    href: raw.href == null ? null : String(raw.href),
    cta_label: raw.cta_label == null ? null : String(raw.cta_label),
    sort_order: Number(raw.sort_order ?? 0),
    meta: (raw.meta && typeof raw.meta === "object" ? raw.meta : {}) as Record<string, unknown>,
    published_at: raw.published_at == null ? null : String(raw.published_at),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
  };
}

export async function listCmsDocuments(kind?: CmsKind): Promise<{ data: CmsDocument[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Supabase is not configured" };
  let q = supabase
    .from("cms_documents")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("updated_at", { ascending: false });
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => mapRow(r as Record<string, unknown>)), error: null };
}

export async function getCmsBySlug(
  kind: CmsKind,
  slug: string,
): Promise<{ data: CmsDocument | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Supabase is not configured" };
  const { data, error } = await supabase
    .from("cms_documents")
    .select("*")
    .eq("kind", kind)
    .eq("slug", slug)
    .maybeSingle();
  if (error) return { data: null, error: error.message };
  return { data: data ? mapRow(data as Record<string, unknown>) : null, error: null };
}

export async function getPublishedCms(
  kind?: CmsKind,
): Promise<{ data: CmsDocument[]; error: string | null }> {
  if (!supabase) return { data: [], error: "Supabase is not configured" };
  let q = supabase
    .from("cms_documents")
    .select("*")
    .eq("status", "published")
    .order("sort_order", { ascending: true })
    .order("published_at", { ascending: false });
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => mapRow(r as Record<string, unknown>)), error: null };
}

export async function saveCmsDocument(
  doc: CmsDocument,
): Promise<{ data: CmsDocument | null; error: string | null }> {
  if (!supabase) return { data: null, error: "Supabase is not configured" };

  const slug = slugify(doc.slug || doc.title);
  const payload: Record<string, unknown> = {
    kind: doc.kind,
    slug,
    title: doc.title.trim() || "Untitled",
    summary: doc.summary ?? "",
    body: doc.body ?? "",
    status: doc.status,
    image_url: doc.image_url || null,
    href: doc.href || null,
    cta_label: doc.cta_label || null,
    sort_order: doc.sort_order ?? 0,
    meta: doc.meta ?? {},
    updated_at: new Date().toISOString(),
  };
  if (doc.status === "published") {
    payload.published_at = doc.published_at || new Date().toISOString();
  }

  if (doc.id) {
    const { data, error } = await supabase
      .from("cms_documents")
      .update(payload)
      .eq("id", doc.id)
      .select("*")
      .single();
    if (error) return { data: null, error: error.message };
    return { data: mapRow(data as Record<string, unknown>), error: null };
  }

  const { data, error } = await supabase
    .from("cms_documents")
    .insert(payload)
    .select("*")
    .single();
  if (error) return { data: null, error: error.message };
  return { data: mapRow(data as Record<string, unknown>), error: null };
}

export async function deleteCmsDocument(id: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Supabase is not configured" };
  const { error } = await supabase.from("cms_documents").delete().eq("id", id);
  return { error: error?.message ?? null };
}

/** Upload a CMS/cover image via storage gateway or Supabase Storage. */
export async function uploadCmsImage(file: File): Promise<{ url: string | null; error: string | null }> {
  if (!supabase) return { url: null, error: "Supabase is not configured" };
  if (!file.type.startsWith("image/")) return { url: null, error: "Choose an image file" };
  // Compress to WebP first — a large photo usually shrinks well under the cap.
  const out = await maybeCompressImage(file);
  if (out.size > 4 * 1024 * 1024) return { url: null, error: "Keep images under 4 MB" };

  try {
    const fd = new FormData();
    fd.append("file", out);
    fd.append("kind", "image");
    fd.append("service", "cms");
    const { data, error } = await supabase.functions.invoke("storage", { body: fd });
    if (!error && data?.url) return { url: String(data.url), error: null };
  } catch {
    /* fall through */
  }

  const ext = out.type === "image/webp" ? "webp" : (file.name.split(".").pop() || "jpg").toLowerCase().slice(0, 5);
  const path = `cms/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("post-media").upload(path, out, {
    cacheControl: "3600",
    upsert: false,
    contentType: out.type || "image/jpeg",
  });
  if (error) return { url: null, error: error.message };
  const { data } = supabase.storage.from("post-media").getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}

/**
 * Very small markdown → safe HTML for public CMS pages (headings, lists,
 * paragraphs, bold, inline code).
 *
 * Safety: all text is HTML-escaped BEFORE any markdown transform runs, and the
 * only tags ever emitted are a fixed, attribute-free set (<h1-3>, <ul>, <li>,
 * <p>, <strong>, <code>). There is no link/image/attribute generation, so raw
 * HTML such as <script>, onerror= or javascript: URLs cannot survive. The final
 * sanitizeHtml() pass is defense-in-depth: it is a no-op on today's output but
 * guarantees this stays XSS-safe even if the formatter grows richer tags later.
 */
export function cmsBodyToHtml(md: string): string {
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inList = false;

  const flushList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushList();
      continue;
    }
    if (/^###\s+/.test(line)) {
      flushList();
      out.push(`<h3>${inline(escape(line.replace(/^###\s+/, "")))}</h3>`);
      continue;
    }
    if (/^##\s+/.test(line)) {
      flushList();
      out.push(`<h2>${inline(escape(line.replace(/^##\s+/, "")))}</h2>`);
      continue;
    }
    if (/^#\s+/.test(line)) {
      flushList();
      out.push(`<h1>${inline(escape(line.replace(/^#\s+/, "")))}</h1>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(escape(line.replace(/^[-*]\s+/, "")))}</li>`);
      continue;
    }
    flushList();
    out.push(`<p>${inline(escape(line))}</p>`);
  }
  flushList();
  return sanitizeHtml(out.join("\n"));

  function inline(s: string) {
    return s
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }
}
