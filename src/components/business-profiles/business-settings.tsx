"use client";

/**
 * Business settings — the whole of what an owner can change.
 *
 * The Business Workspace was removed: it was a second app inside the app, with
 * its own sidebar, its own chrome and a dashboard of things that no longer
 * exist. What an owner actually needs is two jobs, and this page is exactly
 * those two:
 *
 *   1. The business's own details — what the directory shows.
 *   2. The catalogue — what they sell, as a name and photographs.
 *
 * Nothing else. No analytics (members do not measure themselves here), no
 * quoting, no enquiry inbox, no leads. If something is not one of those two
 * jobs it does not belong on this page.
 */

import { useCallback, useEffect, useState } from "react";
import { useTabUrl } from "@/components/ui/tabs";
import { ImagePlus, Loader2, Plus, Save, Trash2, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { toast, useStore } from "@/lib/store";
import {
  createCategory,
  deleteCategory,
  deleteItem,
  fetchCatalogue,
  groupCatalogue,
  MAX_IMAGES_PER_ITEM,
  MAX_ITEMS_PER_CATEGORY,
  renameCategory,
  saveItem,
  type CatalogueCategory,
  type CatalogueItem,
} from "@/lib/catalogue";
import { updateBusiness, type MyBusiness } from "@/lib/business-profiles";
import { filesToDrafts, uploadPostMediaDrafts } from "@/lib/media-upload";
import { PhotoSlot } from "@/components/media/photo-slot";
import { cn } from "@/lib/utils";

export function BusinessSettings({ business }: { business: MyBusiness }) {
  const [tab, setTab] = useState<"details" | "catalogue">("details");
  const writeTabUrl = useTabUrl("tab", ["details", "catalogue"], "details", (id) =>
    setTab(id as "details" | "catalogue"),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[17px] font-bold tracking-tight text-ink">{business.name}</h1>
        <p className="mt-0.5 text-[12.5px] text-ink-2">
          Your details and your catalogue. This is everything customers see.
        </p>
      </div>

      <div role="tablist" className="-mx-1 flex gap-0.5 rounded-2xl bg-card-2/80 p-1">
        {(["details", "catalogue"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => { setTab(t); writeTabUrl(t); }}
            className={cn("seg-tab", tab === t ? "seg-tab-active" : "seg-tab-idle")}
          >
            {t === "details" ? "Business details" : "Catalogue"}
          </button>
        ))}
      </div>

      {tab === "details" ? (
        <DetailsForm business={business} />
      ) : (
        <CataloguePanel businessId={business.id} />
      )}
    </div>
  );
}

/* ---- Details ------------------------------------------------------------- */

/**
 * The fields the directory actually shows, and no others.
 *
 * The old create wizard collected brand assets, marketplace settings and a
 * publish step across four screens. The directory renders a name, a category,
 * an address and a line about the business — so those are the fields, and
 * anything beyond them was work asked of an owner for nothing they would see.
 */
function DetailsForm({ business }: { business: MyBusiness }) {
  const [name, setName] = useState(business.name ?? "");
  const [category, setCategory] = useState(business.category ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [city, setCity] = useState(business.city ?? "");
  const [blurb, setBlurb] = useState(business.blurb ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [logoUrl, setLogoUrl] = useState(business.logoUrl ?? "");
  const [coverUrl, setCoverUrl] = useState(business.coverUrl ?? "");
  const [saving, setSaving] = useState(false);

  /**
   * A picture is saved the moment it lands, not when the form is submitted.
   *
   * These used to ride along with the rest of the form on Save, on the
   * reasoning that picking a logo and walking away should change nothing. In
   * practice it read as data loss: the image appears, you leave — because it
   * looks done — and it is gone on the next load. Every other image on this
   * platform writes immediately (profile photo, profile cover, event cover), so
   * this was also the odd one out. The text fields still wait for Save, which
   * is what a form is for; a picture is not really a form field.
   */
  async function saveImage(field: "logoUrl" | "coverUrl", url: string) {
    if (field === "logoUrl") setLogoUrl(url);
    else setCoverUrl(url);
    const res = await updateBusiness(business.id, { [field]: url });
    if (res?.error) {
      toast(res.error, "danger");
      // Put the old value back rather than leaving the screen claiming a
      // picture the database does not have.
      if (field === "logoUrl") setLogoUrl(business.logoUrl ?? "");
      else setCoverUrl(business.coverUrl ?? "");
      return;
    }
    toast(field === "logoUrl" ? "Logo saved" : "Cover saved", "success");
  }

  const dirty =
    name !== (business.name ?? "") ||
    category !== (business.category ?? "") ||
    address !== (business.address ?? "") ||
    city !== (business.city ?? "") ||
    blurb !== (business.blurb ?? "") ||
    phone !== (business.phone ?? "");

  async function save() {
    if (!name.trim()) return toast("A business needs a name", "danger");
    setSaving(true);
    const res = await updateBusiness(business.id, {
      name: name.trim(),
      category: category.trim(),
      address: address.trim(),
      city: city.trim(),
      blurb: blurb.trim(),
      phone: phone.trim(),
    });
    setSaving(false);
    if (res?.error) return toast(res.error, "danger");
    toast("Saved", "success");
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-card p-4">
      {/* Cover first, logo over it — the shape of the page these two build. */}
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-ink-2">
          Cover <span className="font-medium text-ink-3">· wide banner, 3∶1</span>
        </span>
        <PhotoSlot
          slot="business_cover"
          url={coverUrl}
          mode="card"
          onChange={(url) => void saveImage("coverUrl", url ?? "")}
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">
          Logo <span className="font-medium text-ink-3">· square works best</span>
        </span>
        <PhotoSlot
          slot="business_logo"
          url={logoUrl}
          mode="card"
          size={72}
          onChange={(url) => void saveImage("logoUrl", url ?? "")}
        />
      </div>

      <Field label="Business name" hint="How you appear in the directory">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Category" hint="What you do, in a few words">
        <input
          className="input"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Textiles wholesaler"
        />
      </Field>
      <Field label="Address">
        <input
          className="input"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Shop 14, Governorpet"
        />
      </Field>
      <Field label="City">
        <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>
      <Field label="Phone" hint="Optional">
        <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Field label="About" hint="One or two lines">
        <textarea
          className="input min-h-20 resize-y"
          value={blurb}
          onChange={(e) => setBlurb(e.target.value)}
        />
      </Field>

      <div className="flex justify-end">
        <button type="button" className={btn()} onClick={() => void save()} disabled={saving || !dirty}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink-2">
        {label}
        {hint ? <span className="ml-1 font-medium text-ink-3">· {hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

/* ---- Catalogue ----------------------------------------------------------- */

function CataloguePanel({ businessId }: { businessId: string }) {
  const [categories, setCategories] = useState<CatalogueCategory[]>([]);
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CatalogueItem | "new" | null>(null);
  const [newCategoryId, setNewCategoryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const c = await fetchCatalogue(businessId);
    setCategories(c.categories);
    setItems(c.items);
    setLoading(false);
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addSection() {
    const name = prompt("Section name — e.g. Sarees, Snacks, Services");
    if (!name?.trim()) return;
    const res = await createCategory(businessId, name, categories.length);
    if (res.error) return toast(res.error, "danger");
    void load();
  }

  const groups = groupCatalogue(categories, items);

  if (loading) return <p className="text-[13px] text-ink-3">Loading…</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink-2">
          A name and up to {MAX_IMAGES_PER_ITEM} photos per item, {MAX_ITEMS_PER_CATEGORY} items to a
          section.
        </p>
        <div className="flex gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={() => void addSection()}>
            <Plus className="size-3.5" /> Section
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={() => {
              setNewCategoryId(categories[0]?.id ?? null);
              setEditing("new");
            }}
          >
            <Plus className="size-3.5" /> Item
          </button>
        </div>
      </div>

      {items.length === 0 && categories.length === 0 ? (
        <div className="rounded-2xl border border-line bg-card-2/40 p-6 text-center">
          <ImagePlus className="mx-auto size-6 text-ink-3" />
          <p className="mt-2 text-[13.5px] font-semibold text-ink">Your catalogue is empty</p>
          <p className="mx-auto mt-1 max-w-sm text-[12.5px] text-ink-2">
            Add what you sell — a name and a photo is enough. Group them into sections if you have
            a lot.
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.category?.id ?? "loose"} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold text-ink">
                {g.category?.name ?? "Everything else"}
                <span className="ml-1.5 text-[11.5px] font-medium text-ink-3">
                  {g.items.length}/{MAX_ITEMS_PER_CATEGORY}
                </span>
              </h3>
              {g.category && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    className={btn("ghost", "sm")}
                    onClick={async () => {
                      const name = prompt("Rename section", g.category!.name);
                      if (!name?.trim()) return;
                      await renameCategory(g.category!.id, name);
                      void load();
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className={btn("ghost", "sm")}
                    onClick={async () => {
                      /* Says what actually happens: the items survive. */
                      if (!confirm(`Delete "${g.category!.name}"? Its items stay, without a section.`))
                        return;
                      await deleteCategory(g.category!.id);
                      void load();
                    }}
                  >
                    <Trash2 className="size-3.5 text-danger" />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {g.items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setEditing(it)}
                  className="overflow-hidden rounded-xl border border-line bg-card text-left transition hover:border-line-strong"
                >
                  <div className="aspect-square bg-card-2">
                    {it.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.images[0]} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="grid size-full place-items-center">
                        <ImagePlus className="size-5 text-ink-3" />
                      </div>
                    )}
                  </div>
                  <div className="px-2.5 py-2">
                    <p className="truncate text-[12.5px] font-semibold text-ink">{it.name}</p>
                    {it.images.length > 1 && (
                      <p className="text-[11px] text-ink-3">{it.images.length} photos</p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))
      )}

      {editing && (
        <ItemEditor
          businessId={businessId}
          categories={categories}
          item={editing === "new" ? null : editing}
          defaultCategoryId={newCategoryId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

/* ---- Item editor --------------------------------------------------------- */

function ItemEditor({
  businessId,
  categories,
  item,
  defaultCategoryId,
  onClose,
  onSaved,
}: {
  businessId: string;
  categories: CatalogueCategory[];
  item: CatalogueItem | null;
  defaultCategoryId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? defaultCategoryId);
  const [images, setImages] = useState<string[]>(item?.images ?? []);
  const [busy, setBusy] = useState(false);
  /* The uploader keys R2 objects by uploader, so it needs who is uploading. */
  const userId = useStore((st) => st.authUser?.id ?? null);

  const full = images.length >= MAX_IMAGES_PER_ITEM;

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_IMAGES_PER_ITEM - images.length;
    if (room <= 0) return toast(`Up to ${MAX_IMAGES_PER_ITEM} photos per item`, "danger");
    const { drafts, errors } = filesToDrafts(Array.from(files).slice(0, room));
    if (errors.length) toast(errors[0], "danger");
    if (!drafts.length) return;
    setBusy(true);
    /* Straight to R2 through the storage gateway, like every other upload in
       the app — no base64, no Supabase storage. */
    const uploaded = await uploadPostMediaDrafts(drafts, userId).catch(() => []);
    setBusy(false);
    const urls = uploaded.map((u) => u.url).filter(Boolean);
    if (!urls.length) return toast("Could not upload — try again", "danger");
    setImages((prev) => [...prev, ...urls].slice(0, MAX_IMAGES_PER_ITEM));
  }

  async function save() {
    if (!name.trim()) return toast("Give the item a name", "danger");
    setBusy(true);
    const res = await saveItem({
      id: item?.id,
      businessId,
      categoryId,
      name,
      images,
      position: item?.position ?? 0,
    });
    setBusy(false);
    if (res.error) return toast(res.error, "danger");
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md space-y-3 rounded-2xl border border-line bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-bold text-ink">{item ? "Edit item" : "New item"}</p>
          <button type="button" onClick={onClose} className={btn("ghost", "sm")} aria-label="Close">
            <X className="size-4" />
          </button>
        </div>

        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kanchipuram silk saree"
            autoFocus
          />
        </Field>

        <Field label="Section" hint="Optional">
          <select
            className="input"
            value={categoryId ?? ""}
            onChange={(e) => setCategoryId(e.target.value || null)}
          >
            <option value="">No section</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">
            Photos <span className="font-medium text-ink-3">· {images.length}/{MAX_IMAGES_PER_ITEM}</span>
          </span>
          <div className="grid grid-cols-4 gap-2">
            {images.map((url, i) => (
              <div key={url + i} className="relative aspect-square overflow-hidden rounded-lg bg-card-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                  className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-ink/70 text-bg"
                  aria-label="Remove photo"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
            {!full && (
              <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-line-strong bg-card-2/50">
                {busy ? (
                  <Loader2 className="size-4 animate-spin text-ink-3" />
                ) : (
                  <ImagePlus className="size-4 text-ink-3" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => void pick(e.target.files)}
                />
              </label>
            )}
          </div>
        </div>

        <div className="flex justify-between gap-2 pt-1">
          {item ? (
            <button
              type="button"
              className={btn("ghost", "sm")}
              onClick={async () => {
                if (!confirm(`Delete "${item.name}"?`)) return;
                await deleteItem(item.id);
                onSaved();
              }}
            >
              <Trash2 className="size-3.5 text-danger" /> Delete
            </button>
          ) : (
            <span />
          )}
          <button type="button" className={btn()} onClick={() => void save()} disabled={busy}>
            <Save className="size-4" /> Save
          </button>
        </div>
      </div>
    </div>
  );
}
