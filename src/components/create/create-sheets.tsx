"use client";

/**
 * Focused create sheets — Requirement, Product, Create community.
 *
 * WHY THESE LEFT THE COMPOSER
 *
 * All three used to be chips inside "Create a post", which meant picking Product still
 * showed a status box, an audience picker, a GIF button and a Post button — none of
 * which have anything to do with listing a product. The shared shell also hid the two
 * rules that actually matter: a requirement and a product belong to a BUSINESS, not to
 * a person, and the composer happily let you post either as yourself.
 *
 * So each is now its own sheet with only its own fields, and the business rule is
 * enforced at the top of the sheet rather than discovered at save time.
 *
 * WHAT EACH ONE WRITES
 *
 *   Requirement  rfqs row (with business_id) + a feed post linked to it
 *   Product      products row + its media + a feed post
 *   Community    communities row + owner membership + a default channel
 *
 * Events are deliberately absent: they are created on the events page, which owns the
 * date, venue and ticketing fields, and duplicating that here would mean two event
 * forms drifting apart.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarPlus,
  ClipboardList,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  UsersRound,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import {
  districtsForState,
  resolveDistrict,
  STATE_CODES,
  STATE_LABEL,
} from "@/lib/districts";
import { statesForCountry } from "@/lib/onboarding";
import { closeCreateSheet, submitCreate, toast, useStore } from "@/lib/store";
import { uploadPostMediaDrafts, type LocalMediaDraft } from "@/lib/media-upload";
import { cn } from "@/lib/utils";

import { useT } from "@/components/i18n/use-t";
import {
  categoriesFor,
  DELIVERY_MODE_NEED,
  FREQUENCY,
  NEEDED_WHEN,
  PLACEHOLDERS,
  TRADE_KINDS,
  type TradeKind,
} from "@/lib/requirement-catalog";

/** Uploads the picked images and returns them in the shape a post expects. */
async function toMedia(pics: Pic[], userId: string | null) {
  if (!pics.length) return [];
  const drafts: LocalMediaDraft[] = pics.map((p, i) => ({
    id: `draft_${i}_${p.file.name}`,
    kind: "image",
    file: p.file,
    previewUrl: p.previewUrl,
    name: p.file.name,
  }));
  return uploadPostMediaDrafts(drafts, userId);
}
const MAX_IMAGES = 4;

/* ------------------------------------------------------------------ */
/* Business gate                                                       */
/* ------------------------------------------------------------------ */

type BusinessOption = { id: string; name: string };

/**
 * Requirements and products are posted from a business workspace.
 *
 * When the signed-in person runs more than one, they pick; when they run none, they get
 * a way forward instead of a disabled button with no explanation. Silently falling back
 * to posting as an individual would produce a requirement no supplier can evaluate and
 * a product in nobody's catalogue.
 */
function useMyBusinesses() {
  const authUser = useStore((s) => s.authUser);
  const [items, setItems] = useState<BusinessOption[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!authUser?.id) {
        setItems([]);
        setLoading(false);
        return;
      }
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) {
        setItems([]);
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("businesses")
        .select("id, name")
        .eq("owner_id", authUser.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      setItems(
        (data ?? []).map((r) => ({
          id: String((r as { id: string }).id),
          name: String((r as { name?: string }).name || "My business"),
        })),
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  return { items, loading };
}

function BusinessPicker({
  items,
  value,
  onChange,
}: {
  items: BusinessOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (items.length <= 1) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-card-2 px-3 py-2">
        <Building2 className="size-4 text-brand" />
        <span className="text-[13px] font-semibold">{items[0]?.name}</span>
        <span className="ml-auto text-[11px] text-ink-3">Posting as your business</span>
      </div>
    );
  }
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink-2">Business</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {items.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Shown instead of the form when the account runs no business yet. */
function NoBusiness({ what }: { what: string }) {
  const router = useRouter();
  return (
    <div className="py-6 text-center">
      <Building2 className="mx-auto size-8 text-ink-3" />
      <p className="mt-3 text-[15px] font-bold">A business workspace is needed</p>
      <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-3">
        {what} are posted from a business, so buyers know who they are dealing with. Set
        one up once and it takes a minute.
      </p>
      <button
        type="button"
        className={btn("primary", "md", "mt-4")}
        onClick={() => {
          closeCreateSheet();
          router.push("/businesses");
        }}
      >
        Create your business
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared image picker                                                 */
/* ------------------------------------------------------------------ */

/**
 * A picked image, held as a local draft until submit.
 *
 * Uploading on submit rather than on pick means abandoning the sheet leaves nothing
 * behind in storage, which matters when someone opens "Add a product", attaches four
 * photos and changes their mind.
 */
type Pic = { file: File; previewUrl: string };

/**
 * Images for requirements and products.
 *
 * A photo is the difference between "need 500 units of blue fabric" and a supplier
 * knowing whether they can supply it, so both sheets carry it — the old composer only
 * offered images on products.
 */
function ImageRow({
  pics,
  setPics,
  max = MAX_IMAGES,
  label,
}: {
  pics: Pic[];
  setPics: (next: Pic[]) => void;
  max?: number;
  label: string;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  function pick(files: FileList | null) {
    if (!files?.length) return;
    const room = max - pics.length;
    if (room <= 0) {
      toast(`Up to ${max} photos`, "info");
      return;
    }
    const added = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, room)
      .map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
    if (added.length) setPics([...pics, ...added]);
    if (fileRef.current) fileRef.current.value = "";
  }

  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-ink-2">
        {label}
        <span className="ml-1 font-normal text-ink-3">
          ({pics.length}/{max})
        </span>
      </span>
      <div className="flex flex-wrap gap-2">
        {pics.map((p, i) => (
          <div key={p.previewUrl} className="relative size-20 overflow-hidden rounded-xl border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.previewUrl} alt="" className="size-full object-cover" />
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => {
                // Release the object URL as it goes, or the tab holds every image the
                // user ever previewed until navigation.
                URL.revokeObjectURL(p.previewUrl);
                setPics(pics.filter((_, k) => k !== i));
              }}
              className="absolute right-1 top-1 rounded-full bg-ink/70 p-0.5 text-bg"
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
        {pics.length < max && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="grid size-20 place-items-center rounded-xl border border-dashed border-line text-ink-3 transition hover:border-brand/40 hover:text-brand disabled:opacity-50"
          >
            <ImagePlus className="size-5" />
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => pick(e.target.files)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Requirement                                                         */
/* ------------------------------------------------------------------ */

function RequirementSheet() {
  const tr = useT();
  const authUserId = useStore((st) => st.authUser?.id ?? null);
  const { items, loading } = useMyBusinesses();
  const [businessId, setBusinessId] = useState("");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  /**
   * Product or service — the question that decides which form this is.
   *
   * The old sheet could only express a product requirement: it asked for a
   * quantity and a budget, which is a form a salon owner or a caterer cannot
   * fill in. Mobile asks this same question with the same two values.
   */
  const [rfqKind, setRfqKind] = useState<TradeKind>("product");
  const [category, setCategory] = useState(categoriesFor("product")[0].value);
  /* Form 1 + Form 2 share "when"; the rest is one or the other. */
  const [neededWhen, setNeededWhen] = useState(NEEDED_WHEN[0].value);
  const [frequency, setFrequency] = useState(FREQUENCY[0].value);
  const [whereNeed, setWhereNeed] = useState(DELIVERY_MODE_NEED[0].value);
  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [deadline, setDeadline] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  /** Progressive disclosure — see the note on the form body. */
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!businessId && items.length) setBusinessId(items[0].id);
  }, [items, businessId]);

  /**
   * Opening values: what the assistant was asked for, then where you are.
   *
   * ONE EFFECT, ON PURPOSE. This was two — the prefill, and a separate
   * "default Deliver-to to your profile city" — and the second quietly beat
   * the first. Both run in the same commit, so the default's closure still saw
   * `city` as "" even though the prefill had just set it, and being later it
   * won. Someone in Guntur who asked the assistant for cotton in Hyderabad got
   * a form addressed to Guntur: wrong in the field that decides which
   * suppliers can serve the requirement, and wrong silently, because the form
   * looked filled in.
   *
   * Collapsing them removes the ordering question rather than answering it.
   * Precedence is stated once, in reading order.
   *
   * Runs once per opened sheet (`applied`), so it never fights someone typing.
   */
  const prefill = useStore((st) => st.createSheet.prefill);
  const myCity = useStore((st) => st.userProfile.city);
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current) return;
    /* Wait for whichever source this sheet is going to have. Applying an empty
       default first and correcting it after would flash the wrong city. */
    if (!prefill && !myCity) return;
    applied.current = true;

    if (prefill?.title) setTitle(prefill.title);
    if (prefill?.quantity) setQty(prefill.quantity);
    if (prefill?.budget) setBudget(prefill.budget);
    if (prefill?.details) {
      setDetails(prefill.details);
      /* Opened, because a field that arrives filled in but hidden is worse
         than one left empty — you cannot check what you cannot see. */
      setMore(true);
    }

    /* Named `nextCity`, not `city` — a local shadowing the state of the same
       name inside the effect that sets it is exactly where the original bug
       hid. */
    const nextCity = prefill?.city || myCity;
    if (nextCity) setCity(nextCity);
  }, [prefill, myCity]);

  useEffect(() => {
    // Category lists differ per kind, so a pick left over from the other list
    // would submit a service requirement filed under "Textiles".
    const list = categoriesFor(rfqKind);
    setCategory((cur) => (list.some((x) => x.value === cur) ? cur : list[0].value));
  }, [rfqKind]);

  const canPost = title.trim().length > 0 && !!businessId;

  async function submit() {
    if (!canPost) return;
    setSaving(true);
    try {
      const media = await toMedia(pics, authUserId);
      await submitCreate({
        type: "requirement",
        text: [title.trim(), details.trim()].filter(Boolean).join("\n\n"),
        category,
        qty,
        budget,
        city,
        deadline,
        rfqKind,
        neededWhen,
        // Null on the form that does not ask, so 0146 CHECK constraints pass.
        frequency: rfqKind === "service" ? frequency : null,
        deliveryMode: rfqKind === "service" ? whereNeed : null,
        deliverTo: rfqKind === "product" ? city : null,
        postAsBusinessId: businessId,
        media,
        // A requirement is an open call for suppliers; a narrower audience would defeat
        // the point of raising one.
        visibility: "public",
      });
      toast("Requirement posted — suppliers can now quote", "success");
      closeCreateSheet();
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="grid place-items-center py-10">
        <Loader2 className="size-5 animate-spin text-ink-3" />
      </div>
    );
  }
  if (!items.length) return <NoBusiness what="Requirements" />;

  return (
    <div className="space-y-3">
      {/* FOUR FIELDS, THEN A DOOR.

          This asked for nine at once — business, title, details, category,
          quantity, budget, city, closing date, photos — which is a form that
          looks like paperwork before you have typed anything. Owners who are
          not fast typists on a phone abandon that, and a requirement never
          posted is worth nothing to either side of this marketplace.

          The four here are the ones a supplier genuinely cannot quote without:
          what, how many, where, and roughly what budget. Everything else has a
          working default — category falls back, the closing date has one, the
          business is picked automatically when you only have one — so it can
          wait behind a disclosure for the people who want it.

          Nothing was removed. It is the same form; it just stops demanding all
          of itself up front. */}

      {/* The one exception to hiding things: when you run more than one
          business, which of them is asking is not a detail. Posting a
          requirement under the wrong company is an expensive mistake to make
          silently, so the picker stays up front. With a single business it is
          just a label, and it can wait with the rest. */}
      {items.length > 1 ? (
        <BusinessPicker items={items} value={businessId} onChange={setBusinessId} />
      ) : null}

      {/* THE QUESTION THAT DECIDES THE REST OF THE FORM.

          Everything below used to assume a product: a quantity and a budget.
          A salon owner does not buy by the metre and a caterer prices monthly,
          so neither could describe what they actually needed. This is the same
          question mobile asks, with the same two values, so a requirement
          raised on either client means the same thing in the database. */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("What do you need?")}</span>
        <div className="flex gap-2">
          {TRADE_KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setRfqKind(k.value)}
              aria-pressed={rfqKind === k.value}
              className={`flex-1 rounded-xl border px-3 py-2.5 text-sm transition ${
                rfqKind === k.value
                  ? "border-brand bg-brand/10 font-semibold text-brand"
                  : "border-line bg-card-2/40 font-medium text-ink-2 hover:bg-card-2"
              }`}
            >
              {tr(k.label)}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">
          {rfqKind === "service" ? tr("What service do you need?") : tr("What product do you need?")}
        </span>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            rfqKind === "service"
              ? tr(PLACEHOLDERS.needService)
              : tr(PLACEHOLDERS.needProduct)
          }
          autoFocus
        />
      </label>

      {/* Form 1 asks how many and where to deliver; Form 2 asks how often and
          where the work happens. "Where" is the field whose absence broke the
          service case entirely — a CA works online, an electrician has to come
          to the shop, and the old form could not tell them apart. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {rfqKind === "product" ? (
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("How many?")}</span>
            <input
              className="input"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder={tr(PLACEHOLDERS.needProductQty)}
            />
          </label>
        ) : (
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("How often?")}</span>
            <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {FREQUENCY.map((f) => (
                <option key={f.value} value={f.value}>
                  {tr(f.label)}
                </option>
              ))}
            </select>
          </label>
        )}

        {rfqKind === "product" ? (
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("Deliver to")}</span>
            <input
              className="input"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Vijayawada"
            />
          </label>
        ) : (
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("Where?")}</span>
            <select className="input" value={whereNeed} onChange={(e) => setWhereNeed(e.target.value)}>
              {DELIVERY_MODE_NEED.map((d) => (
                <option key={d.value} value={d.value}>
                  {tr(d.label)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">{tr("When do you need it?")}</span>
          <select className="input" value={neededWhen} onChange={(e) => setNeededWhen(e.target.value)}>
            {NEEDED_WHEN.map((w) => (
              <option key={w.value} value={w.value}>
                {tr(w.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">
            Budget <span className="font-medium text-ink-3">· optional</span>
          </span>
          <input className="input" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="₹2,00,000" />
        </label>
      </div>

      {more ? (
        <div className="space-y-3 rounded-xl border border-line bg-card-2/40 p-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">Details</span>
            <textarea
              className="input min-h-24 resize-y"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Specifications, quality expectations, delivery terms…"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Category</span>
              {/* Categories follow the Product/Service answer: the industrial list
                  had no salon, no catering and no photography in it, and a service
                  requirement filed under "Textiles" helps nobody find it. */}
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categoriesFor(rfqKind).map((c) => (
                  <option key={c.value} value={c.value}>
                    {tr(c.label)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Quotes close</span>
              <input
                type="date"
                className="input"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
          </div>

          {items.length <= 1 ? (
            <BusinessPicker items={items} value={businessId} onChange={setBusinessId} />
          ) : null}
          <ImageRow pics={pics} setPics={setPics} label="Reference photos" />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-2.5 text-[12.5px] font-bold text-ink-2 transition hover:border-line-strong hover:bg-card-2 hover:text-ink"
        >
          <Plus className="size-3.5" />
          Add more details
          <span className="font-medium text-ink-3">· specs, photos, closing date</span>
        </button>
      )}

      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <button type="button" className={btn("soft", "md")} onClick={closeCreateSheet} disabled={saving}>
          Cancel
        </button>
        <button
          type="button"
          className={btn("primary", "md", "disabled:opacity-40")}
          disabled={!canPost || saving}
          onClick={() => void submit()}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <ClipboardList className="size-4" />}
          Post requirement
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Product                                                             */
/* ------------------------------------------------------------------ */

function ProductSheet() {
  const authUserId = useStore((st) => st.authUser?.id ?? null);
  const { items, loading } = useMyBusinesses();
  const [businessId, setBusinessId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [moq, setMoq] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!businessId && items.length) setBusinessId(items[0].id);
  }, [items, businessId]);

  const canSave = title.trim().length > 0 && !!businessId;

  async function submit() {
    if (!canSave) return;
    setSaving(true);
    try {
      // Uploaded once and reused for both writes — uploading twice would double the
      // storage bill and give the catalogue and the feed different copies of the photo.
      const media = await toMedia(pics, authUserId);

      const { saveProduct } = await import("@/lib/catalogue");
      const res = await saveProduct({
        businessId,
        title: title.trim(),
        description: description.trim() || undefined,
        price: price.trim() ? Number(price.replace(/[^\d.]/g, "")) || null : null,
        unit: unit.trim() || undefined,
        moq: moq.trim() || undefined,
        active: true,
        media: media.map((m) => ({ url: m.url })),
      });
      if (res.error) {
        toast(res.error, "danger");
        return;
      }
      // The catalogue row is the record; the post is how anyone finds out it exists.
      await submitCreate({
        type: "product",
        text: description.trim(),
        title: title.trim(),
        price,
        postAsBusinessId: businessId,
        media,
        visibility: "public",
      });
      toast("Product added to your catalogue", "success");
      closeCreateSheet();
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="grid place-items-center py-10">
        <Loader2 className="size-5 animate-spin text-ink-3" />
      </div>
    );
  }
  if (!items.length) return <NoBusiness what="Products" />;

  return (
    <div className="space-y-3">
      <BusinessPicker items={items} value={businessId} onChange={setBusinessId} />

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Product or service</span>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Cotton twill fabric — 240 GSM"
          autoFocus
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Description</span>
        <textarea
          className="input min-h-24 resize-y"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What it is, what it is used for, what makes it good."
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Price</span>
          <input className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₹180" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Per</span>
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="metre" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Min. order</span>
          <input className="input" value={moq} onChange={(e) => setMoq(e.target.value)} placeholder="100 m" />
        </label>
      </div>

      <ImageRow pics={pics} setPics={setPics} label="Photos" />

      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <button type="button" className={btn("soft", "md")} onClick={closeCreateSheet} disabled={saving}>
          Cancel
        </button>
        <button
          type="button"
          className={btn("primary", "md", "disabled:opacity-40")}
          disabled={!canSave || saving}
          onClick={() => void submit()}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Package className="size-4" />}
          Add product
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create community                                                    */
/* ------------------------------------------------------------------ */

function CommunitySheet() {
  const router = useRouter();
  const myCity = useStore((s) => s.userProfile.city);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Business");
  const [blurb, setBlurb] = useState("");
  const [membership, setMembership] = useState<"public" | "approval_required">("public");
  const [saving, setSaving] = useState(false);

  /* Where it belongs, asked here rather than guessed from the name later.
     Prefilled from the member's own city — the usual answer — and always
     editable, including to "not tied to one state" for a national or topic
     community. */
  const home = useMemo(() => resolveDistrict(myCity), [myCity]);
  const [stateName, setStateName] = useState<string>(home ? STATE_LABEL[home.state] : "");
  const [district, setDistrict] = useState<string>(home?.name ?? "");

  const stateCode = useMemo(
    () => STATE_CODES.find((c) => STATE_LABEL[c] === stateName) ?? null,
    [stateName],
  );
  /** Districts are only listed for states Unikbiz has a registry for. */
  const districtOptions = useMemo(
    () => (stateCode ? districtsForState(stateCode) : []),
    [stateCode],
  );

  const canCreate = name.trim().length > 1;

  async function submit() {
    if (!canCreate) return;
    setSaving(true);
    try {
      await submitCreate({
        type: "community",
        name: name.trim(),
        category: category.trim() || "Business",
        text: blurb.trim(),
        state: stateName || undefined,
        district: district.trim() || undefined,
        communityScope: "none",
      });
      toast(`${name.trim()} created`, "success");
      closeCreateSheet();
      router.push("/communities");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Community name</span>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Kochi Textile Exporters"
          autoFocus
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Category</span>
        <input
          className="input"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Business"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">State</span>
          <select
            className="input"
            value={stateName}
            onChange={(e) => {
              setStateName(e.target.value);
              setDistrict("");
            }}
          >
            <option value="">Not tied to one state</option>
            {statesForCountry("IN").map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">
            District <span className="font-medium text-ink-3">· optional</span>
          </span>
          {districtOptions.length ? (
            <select
              className="input"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">All of {stateName}</option>
              {districtOptions.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder={stateName ? "District or city" : "Pick a state first"}
              disabled={!stateName}
            />
          )}
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">What is it for?</span>
        <textarea
          className="input min-h-20 resize-y"
          value={blurb}
          onChange={(e) => setBlurb(e.target.value)}
          placeholder="Who should join and what you will discuss."
        />
      </label>

      <div>
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Who can join</span>
        <div className="flex gap-2">
          {(
            [
              { id: "public" as const, label: "Anyone can join" },
              { id: "approval_required" as const, label: "Approve each member" },
            ]
          ).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setMembership(o.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                membership === o.id ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <button type="button" className={btn("soft", "md")} onClick={closeCreateSheet} disabled={saving}>
          Cancel
        </button>
        <button
          type="button"
          className={btn("primary", "md", "disabled:opacity-40")}
          disabled={!canCreate || saving}
          onClick={() => void submit()}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <UsersRound className="size-4" />}
          Create community
        </button>
      </div>
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Event                                                               */
/* ------------------------------------------------------------------ */

const EVENT_CATEGORIES = ["Meetup", "Webinar", "Conference", "Expo", "Networking", "Workshop"];

/**
 * Hosting an event.
 *
 * Reachable from the events page, and from the composer's Event chip — which navigates
 * here rather than rendering a second event form inside "Create a post". An event owns a
 * date, a time, a mode, a venue and a price; none of that belongs in a status box, and
 * two forms writing the same table drift apart within a release.
 */
function EventSheet() {
  const authUserId = useStore((st) => st.authUser?.id ?? null);
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [category, setCategory] = useState(EVENT_CATEGORIES[0]);
  const [mode, setMode] = useState<"Online" | "In-person">("In-person");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [price, setPrice] = useState("");
  const [pics, setPics] = useState<Pic[]>([]);
  const [saving, setSaving] = useState(false);

  const canHost = title.trim().length > 0 && date.trim().length > 0;

  async function submit() {
    if (!canHost) return;
    setSaving(true);
    try {
      const media = await toMedia(pics, authUserId);
      await submitCreate({
        type: "event",
        title: title.trim(),
        text: about.trim(),
        category,
        mode,
        date,
        time,
        venue: venue.trim(),
        city: city.trim(),
        price: price.trim(),
        media,
        visibility: "public",
      });
      toast("Event published", "success");
      closeCreateSheet();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">Event name</span>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Kochi Exporters Meetup"
          autoFocus
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Date</span>
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Start time</span>
          <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">How is it held?</span>
        <div className="flex gap-2">
          {(["In-person", "Online"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                mode === m ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">
            {mode === "Online" ? "Joining link" : "Venue"}
          </span>
          <input
            className="input"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder={mode === "Online" ? "https://meet…" : "Bolgatty Palace"}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">City</span>
          <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Kochi" />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Category</span>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Ticket price</span>
          <input className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Free" />
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-ink-2">About</span>
        <textarea
          className="input min-h-24 resize-y"
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          placeholder="Who it is for and what happens."
        />
      </label>

      <ImageRow pics={pics} setPics={setPics} max={1} label="Cover image" />

      <div className="flex justify-end gap-2 border-t border-line pt-3">
        <button type="button" className={btn("soft", "md")} onClick={closeCreateSheet} disabled={saving}>
          Cancel
        </button>
        <button
          type="button"
          className={btn("primary", "md", "disabled:opacity-40")}
          disabled={!canHost || saving}
          onClick={() => void submit()}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <CalendarPlus className="size-4" />}
          Publish event
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Host                                                                */
/* ------------------------------------------------------------------ */

const SHEET_META = {
  requirement: {
    title: "Post a requirement",
    sub: "Suppliers respond with quotes — posted from your business",
  },
  product: {
    title: "Add a product or service",
    sub: "Goes into your catalogue and the marketplace",
  },
  community: {
    title: "Create a community",
    sub: "A space for your industry, city or trade",
  },
  event: {
    title: "Host an event",
    sub: "Meetups, webinars and expos — listed on the events page",
  },
} as const;

export function CreateSheets() {
  const kind = useStore((s) => s.createSheet.kind);
  const meta = useMemo(() => (kind ? SHEET_META[kind] : null), [kind]);

  return (
    <Modal open={!!kind} onClose={closeCreateSheet} title={meta?.title ?? ""} sub={meta?.sub}>
      {kind === "requirement" && <RequirementSheet />}
      {kind === "product" && <ProductSheet />}
      {kind === "community" && <CommunitySheet />}
      {kind === "event" && <EventSheet />}
    </Modal>
  );
}
