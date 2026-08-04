/**
 * Post a requirement (RFQ) — its own screen, matching the web sheet.
 *
 * Raised from a business workspace: a supplier reading it needs to know which business
 * they would be quoting, and buyer_id alone only records which person tapped the button.
 * The business is resolved before the form appears rather than checked at submit.
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import {
  BusinessPicker,
  ChipRow,
  CreateSheetScreen,
  Field,
  PhotoRow,
  TextField,
  uploadPhotos,
  type LocalPhoto,
} from "@/components/create-sheet";
import { useCached } from "@/lib/use-cached";
import { key } from "@/lib/query-cache";
import { listMyBusinesses, canEditBusiness } from "@/lib/business-profiles";
import { createRfqRow } from "@/lib/rfq";
import { FEATURE, blockedReason } from "@/lib/entitlements";
import { supabase } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";

const CATEGORIES = ["General", "Textiles", "Engineering", "Packaging", "Logistics", "Food", "Electronics"];

export default function RequirementScreen() {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const { data: mine } = useCached(
    userId ? key("post-as-businesses", userId) : null,
    () => listMyBusinesses(userId),
    { ttl: 120_000, persist: true },
  );
  const businesses = useMemo(
    () =>
      (mine ?? [])
        .filter((b) => canEditBusiness(b.role))
        .map((b) => ({ id: b.id, name: b.name })),
    [mine],
  );

  const [businessId, setBusinessId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // One business is the common case and needs no decision.
    if (!businessId && businesses[0]) setBusinessId(businesses[0].id);
  }, [businesses, businessId]);

  /* Same reasoning as the product screen: with Requirements switched off every
     entry point is gone, so anyone here followed a stale link. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.requirements) return;
    toastError("Not available", "Requirements are switched off right now.");
    if (router.canGoBack()) router.back();
    else router.replace("/marketplace" as never);
  }, [surfaces.ready, surfaces.requirements]);

  const canSubmit = title.trim().length > 0 && !!businessId;

  async function submit() {
    if (!canSubmit || !userId) return;
    setSaving(true);
    try {
      // Ask before writing: this screen creates an RFQ row and then a feed post,
      // and a trigger denial on the second would strand the first.
      const blocked = await blockedReason(FEATURE.rfqCreate);
      if (blocked) {
        toastError("Not on your plan", blocked);
        return;
      }
      const created = await createRfqRow({
        buyerId: userId,
        businessId,
        title: title.trim(),
        description: details.trim() || undefined,
        category,
        city: city.trim() || undefined,
        budget: budget.trim() || undefined,
        quantity: qty.trim() || undefined,
      });
      if (created.error || !created.rfqId) {
        toastError("Could not post", created.error || "Please try again");
        return;
      }

      // The RFQ is the record; the post is how suppliers find it.
      const urls = await uploadPhotos(photos);
      const body = [title.trim(), details.trim()].filter(Boolean).join("\n\n");
      const { data: post } = await supabase!
        .from("posts")
        .insert({
          author_id: userId,
          business_id: businessId,
          kind: "requirement",
          text: body || title.trim(),
          rfq_id: created.rfqId,
          visibility: "public",
        })
        .select("id")
        .single();

      if (post?.id && urls.length) {
        await supabase!.from("post_media").insert(
          urls.map((url, position) => ({ post_id: post.id, kind: "image", url, position })),
        );
      }

      toastSuccess("Requirement posted", "Suppliers can now send you quotes.");
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <CreateSheetScreen
      title="Post a requirement"
      subtitle="Suppliers respond with quotes"
      actionLabel="Post requirement"
      actionIcon="clipboard-outline"
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void submit()}
    >
      <BusinessPicker
        businesses={businesses}
        value={businessId}
        onChange={setBusinessId}
        emptyCopy="Requirements are raised by a business, so suppliers know who they are quoting."
      />

      {businesses.length > 0 ? (
        <>
          <Field label="What do you need?">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder="500 metres of cotton twill, 240 GSM"
              autoFocus
            />
          </Field>

          <Field label="Details">
            <TextField
              value={details}
              onChangeText={setDetails}
              placeholder="Specifications, quality, delivery terms…"
              multiline
            />
          </Field>

          <Field label="Category">
            <ChipRow
              options={CATEGORIES.map((c) => ({ id: c, label: c }))}
              value={category}
              onChange={setCategory}
            />
          </Field>

          <Field label="Quantity">
            <TextField value={qty} onChangeText={setQty} placeholder="500 m" />
          </Field>

          <Field label="Budget">
            <TextField value={budget} onChangeText={setBudget} placeholder="₹2,00,000" />
          </Field>

          <Field label="Deliver to">
            <TextField value={city} onChangeText={setCity} placeholder="Kochi" />
          </Field>

          <PhotoRow photos={photos} setPhotos={setPhotos} label="Reference photos" />
        </>
      ) : null}
    </CreateSheetScreen>
  );
}
