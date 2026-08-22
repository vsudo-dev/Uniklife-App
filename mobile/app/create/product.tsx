/**
 * Add a product or service — its own screen, matching the web sheet.
 *
 * Goes into a business catalogue, so the business is resolved first. The chosen
 * one is passed explicitly: the catalogue writer used to take whichever business
 * the user owned first, which quietly filed products under the wrong one for
 * anyone running two.
 *
 * The form used to be seven labelled boxes stacked the same way. Listings sell
 * on the picture, then the name, then the price — so that is the order now,
 * grouped into white cards. The write path is unchanged.
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import {
  BusinessPicker,
  CreateSheetScreen,
  Field,
  FieldRow,
  PhotoRow,
  SectionCard,
  TextField,
  uploadPhotos,
  type LocalPhoto,
} from "@/components/create-sheet";
import { useCached } from "@/lib/use-cached";
import { key } from "@/lib/query-cache";
import { listMyBusinesses, canEditBusiness } from "@/lib/business-profiles";
import { createCatalogueProduct } from "@/lib/rfq";
import { supabase } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";

export default function ProductScreen() {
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
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [moq, setMoq] = useState("");
  const [city, setCity] = useState("");
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!businessId && businesses[0]) setBusinessId(businesses[0].id);
  }, [businesses, businessId]);

  /**
   * Every way into this screen is hidden while product posting is off, so
   * arriving here means a deep link, a notification or a screen left open
   * across the switch. Turn them around before they fill the form in.
   */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.productCreate) return;
    toastError("Not available", "Product posting is switched off right now.");
    if (router.canGoBack()) router.back();
    else router.replace("/marketplace" as never);
  }, [surfaces.ready, surfaces.productCreate]);

  const canSubmit = title.trim().length > 0 && !!businessId;

  async function submit() {
    if (!canSubmit || !userId) return;
    setSaving(true);
    try {
      // Uploaded once and shared by the catalogue row and the post — uploading twice
      // would double the storage bill and leave two copies that can drift.
      const urls = await uploadPhotos(photos);

      const cat = await createCatalogueProduct({
        userId,
        businessId,
        title: title.trim(),
        price: price.trim(),
        unit: unit.trim() || undefined,
        moq: moq.trim() || undefined,
        city: city.trim() || undefined,
      });
      if (cat.error && !cat.productId) {
        toastError("Could not add product", cat.error);
        return;
      }

      if (cat.productId && urls.length) {
        await supabase!.from("product_media").insert(
          urls.map((url, position) => ({ product_id: cat.productId, url, position })),
        );
      }

      const body = [
        title.trim(),
        price.trim() && `₹${price.trim()}${unit.trim() ? ` / ${unit.trim()}` : ""}`,
        moq.trim() && `MOQ: ${moq.trim()}`,
        description.trim(),
      ]
        .filter(Boolean)
        .join("\n");

      const { data: post } = await supabase!
        .from("posts")
        .insert({
          author_id: userId,
          business_id: businessId,
          // Same reason as events: the catalogue row is the record, and this link
          // is what lets the feed render it as a product (0147).
          product_id: cat.productId,
          // post_kind has no 'product' label; the catalogue row is the record and this
          // is the announcement.
          kind: "update",
          text: body || title.trim(),
          visibility: "public",
        })
        .select("id")
        .single();

      if (post?.id && urls.length) {
        await supabase!.from("post_media").insert(
          urls.map((url, position) => ({ post_id: post.id, kind: "image", url, position })),
        );
      }

      toastSuccess("Product added", "It is live in your catalogue.");
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <CreateSheetScreen
      title="Add a listing"
      subtitle="Goes into your catalogue and the marketplace"
      actionLabel="Add listing"
      actionIcon="cube-outline"
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void submit()}
    >
      <BusinessPicker
        businesses={businesses}
        value={businessId}
        onChange={setBusinessId}
        emptyCopy="Products live in a business catalogue."
      />

      {businesses.length > 0 ? (
        <>
          <PhotoRow
            photos={photos}
            setPhotos={setPhotos}
            max={4}
            label="Photos"
            featured
          />

          <SectionCard title="What are you listing?" hint="Name it the way a buyer would search.">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder="Cotton twill fabric — 240 GSM"
              autoFocus
            />
            <Field label="Description">
              <TextField
                value={description}
                onChangeText={setDescription}
                placeholder="What it is, what it is used for."
                multiline
              />
            </Field>
          </SectionCard>

          <SectionCard title="Price">
            <FieldRow>
              <Field label="Amount" style={{ flex: 1.2 }}>
                <TextField
                  value={price}
                  onChangeText={setPrice}
                  placeholder="180"
                  keyboardType="numeric"
                  prefix="₹"
                />
              </Field>
              <Field label="Per" style={{ flex: 1 }}>
                <TextField value={unit} onChangeText={setUnit} placeholder="metre" />
              </Field>
            </FieldRow>
            <Field label="Minimum order">
              <TextField value={moq} onChangeText={setMoq} placeholder="100 m" />
            </Field>
          </SectionCard>

          <SectionCard title="Where from?">
            <TextField value={city} onChangeText={setCity} placeholder="Kochi" />
          </SectionCard>
        </>
      ) : null}
    </CreateSheetScreen>
  );
}
