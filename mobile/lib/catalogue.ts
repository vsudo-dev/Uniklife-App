/**
 * The business catalogue — a shopfront, not a marketplace.
 *
 * Mirrors web `frontend/src/lib/catalogue.ts` on the same two tables (0153). Two nouns
 * — a category and an item — and an item is a name and up to four
 * photographs. Nothing here can be bought, quoted or enquired on.
 *
 * The caps (4 images per item, 10 items per category) are enforced by the
 * database. These constants exist so the UI can stop someone *before* the
 * write fails, which is a better experience than a rejected save — but the
 * database is the authority, and a client that forgot would still be refused.
 */
import { supabase } from "@/lib/supabase";

export const MAX_IMAGES_PER_ITEM = 4;
export const MAX_ITEMS_PER_CATEGORY = 10;

export type CatalogueCategory = {
  id: string;
  businessId: string;
  name: string;
  position: number;
};

export type CatalogueItem = {
  id: string;
  businessId: string;
  categoryId: string | null;
  name: string;
  images: string[];
  position: number;
};

export type CatalogueGroup = { category: CatalogueCategory | null; items: CatalogueItem[] };

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const n = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);

function toCategory(r: Row): CatalogueCategory {
  return { id: s(r.id), businessId: s(r.business_id), name: s(r.name), position: n(r.position) };
}

function toItem(r: Row): CatalogueItem {
  return {
    id: s(r.id),
    businessId: s(r.business_id),
    categoryId: s(r.category_id) || null,
    name: s(r.name),
    images: Array.isArray(r.images) ? (r.images as unknown[]).map(s).filter(Boolean) : [],
    position: n(r.position),
  };
}

/* ---- Read ---------------------------------------------------------------- */

/** A whole catalogue in one round trip — at most a handful of sections of ten. */
export async function fetchCatalogue(businessId: string): Promise<{
  categories: CatalogueCategory[];
  items: CatalogueItem[];
}> {
  if (!supabase || !businessId) return { categories: [], items: [] };
  const [cats, items] = await Promise.all([
    supabase.from("catalogue_categories").select("*").eq("business_id", businessId).order("position"),
    supabase.from("catalogue_items").select("*").eq("business_id", businessId).order("position"),
  ]);
  return {
    categories: ((cats.data ?? []) as Row[]).map(toCategory),
    items: ((items.data ?? []) as Row[]).map(toItem),
  };
}

/* ---- Categories ---------------------------------------------------------- */

export async function createCategory(
  businessId: string,
  name: string,
  position = 0,
): Promise<{ category?: CatalogueCategory; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data, error } = await supabase
    .from("catalogue_categories")
    .insert({ business_id: businessId, name: name.trim(), position })
    .select("*")
    .single();
  if (error || !data) return { error: error?.message || "Could not add the section" };
  return { category: toCategory(data as Row) };
}

export async function renameCategory(id: string, name: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase.from("catalogue_categories").update({ name: name.trim() }).eq("id", id);
  return error ? { error: error.message } : {};
}

/**
 * Deleting a section keeps its items — `category_id` is `on delete set null`,
 * so they become loose rather than disappearing.
 */
export async function deleteCategory(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase.from("catalogue_categories").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

/* ---- Items --------------------------------------------------------------- */

export async function saveItem(input: {
  id?: string;
  businessId: string;
  categoryId: string | null;
  name: string;
  images: string[];
  position?: number;
}): Promise<{ item?: CatalogueItem; error?: string }> {
  if (!supabase) return { error: "Offline" };
  const body = {
    business_id: input.businessId,
    category_id: input.categoryId,
    name: input.name.trim(),
    images: input.images.slice(0, MAX_IMAGES_PER_ITEM),
    position: input.position ?? 0,
    updated_at: new Date().toISOString(),
  };
  const q = input.id
    ? supabase.from("catalogue_items").update(body).eq("id", input.id)
    : supabase.from("catalogue_items").insert(body);
  const { data, error } = await q.select("*").single();
  /* The ten-item cap is a trigger, so it arrives as a raised exception whose
     own words already say what went wrong. */
  if (error || !data) return { error: error?.message || "Could not save the item" };
  return { item: toItem(data as Row) };
}

export async function deleteItem(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase.from("catalogue_items").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

/** Group items under their section, with loose items last. */
export function groupCatalogue(
  categories: CatalogueCategory[],
  items: CatalogueItem[],
): CatalogueGroup[] {
  const byCategory = new Map<string, CatalogueItem[]>();
  const loose: CatalogueItem[] = [];
  for (const it of items) {
    if (!it.categoryId) {
      loose.push(it);
      continue;
    }
    const list = byCategory.get(it.categoryId) ?? [];
    list.push(it);
    byCategory.set(it.categoryId, list);
  }
  const groups: CatalogueGroup[] = categories.map((c) => ({
    category: c,
    items: byCategory.get(c.id) ?? [],
  }));
  if (loose.length) groups.push({ category: null, items: loose });
  return groups;
}
