/**
 * Post a Requirement — two questions, then one of four forms.
 *
 * WHY THIS SCREEN CHANGED SHAPE
 *
 * It used to be a single buyer form: what do you need, quantity, budget,
 * category. That form can only be filled in by someone buying a physical thing
 * in a measurable amount. A salon owner does not buy by the metre, a caterer has
 * never seen "GSM" or "MOQ", and neither of them had any way to ADVERTISE here —
 * the screen assumed every member was a buyer of goods. More than half of the
 * members this app is for are service businesses.
 *
 * So the screen asks two questions first and shows only what that answer needs:
 *
 *            | I need (RFQ)              | I offer (listing)
 *   ---------+---------------------------+--------------------------------
 *   Product  | 1: what/qty/when/deliver  | 3: what/price/MOQ/area + photo
 *   Service  | 2: what/often/when/where  | 4: what/price/where/days + photo
 *
 * ASKED ONCE, NOT TWICE
 *
 * "I offer" should not have to answer Product-or-Service — a salon only ever
 * offers a service. The brief assumed signup already recorded that, but it does
 * not: signup captures a job TITLE (Founder, Consultant), and `business_type` is
 * free text written only by the admin console and the CSV importer, so it is
 * empty for essentially every real member.
 *
 * The question is therefore asked the first time someone posts, and the answer
 * is written to `businesses.trade_kind` (migration 0146). From then on "I offer"
 * opens their form directly. That keeps the brief's promise — nothing is asked
 * twice — without needing a signup change or a backfill.
 *
 * Labels are English keys resolved through t(), like the rest of the app, so the
 * form follows whichever language the member picked in Settings.
 *
 * The two routing questions used to be the same ChipRow as "When?" and
 * "Category". That is why the screen read as a generic form: every decision
 * looked the same. They are now large choice cards; the four-option answers
 * are a keypad; the rest lives in white cards. The writes are unchanged.
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import {
  BusinessPicker,
  ChoicePair,
  ChipRow,
  CreateSheetScreen,
  Field,
  FieldRow,
  OptionGrid,
  PhotoRow,
  SectionCard,
  TextField,
  uploadPhotos,
  type LocalPhoto,
} from "@/components/create-sheet";
import { useCached } from "@/lib/use-cached";
import { key } from "@/lib/query-cache";
import { listMyBusinesses, canEditBusiness } from "@/lib/business-profiles";
import { createRfqRow, createCatalogueProduct } from "@/lib/rfq";
import {
  categoriesFor,
  DELIVERY_AREA,
  DELIVERY_MODE_NEED,
  DELIVERY_MODE_OFFER,
  FREQUENCY,
  NEEDED_WHEN,
  PLACEHOLDERS,
  PRICING_MODEL,
  TRADE_KINDS,
  WORK_DAYS,
  type Choice,
  type PostMode,
  type TradeKind,
} from "@/lib/requirement-catalog";
import { FEATURE, blockedReason } from "@/lib/entitlements";
import { useSurfaces } from "@/lib/surfaces";
import { supabase } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useT } from "@/providers/locale-provider";
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";
import { FONT, LINE, TYPE } from "@/lib/design";

/** `Choice[]` → option tiles / chips, with each label run through t(). */
const opts = (list: Choice[], t: (s: string) => string) =>
  list.map((c) => ({ id: c.value, label: t(c.label) }));

export default function RequirementScreen() {
  const { session } = useSession();
  const t = useT();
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

  /* ---- The two routing answers ---- */
  const [mode, setMode] = useState<PostMode>("need");
  const [kind, setKind] = useState<TradeKind>("product");
  /**
   * What this business sells, remembered across posts. `null` = never asked, in
   * which case "I offer" has to ask once before it can skip the question again.
   */
  const [tradeKind, setTradeKind] = useState<TradeKind | null>(null);
  const [tradeKindLoaded, setTradeKindLoaded] = useState(false);

  /* ---- Shared fields ---- */
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  /* ---- Form 1: need a product ---- */
  const [qty, setQty] = useState("");
  const [neededWhen, setNeededWhen] = useState(NEEDED_WHEN[0].value);
  const [deliverTo, setDeliverTo] = useState("");

  /* ---- Form 2: need a service ---- */
  const [frequency, setFrequency] = useState(FREQUENCY[0].value);
  const [whereNeed, setWhereNeed] = useState(DELIVERY_MODE_NEED[0].value);

  /* ---- Form 3: offer a product ---- */
  const [price, setPrice] = useState("");
  const [moq, setMoq] = useState("");
  const [area, setArea] = useState(DELIVERY_AREA[0].value);

  /* ---- Form 4: offer a service ---- */
  const [pricing, setPricing] = useState(PRICING_MODEL[0].value);
  const [whereOffer, setWhereOffer] = useState(DELIVERY_MODE_OFFER[0].value);
  const [days, setDays] = useState<number[]>([]);

  useEffect(() => {
    // One business is the common case and needs no decision.
    if (!businessId && businesses.length === 1) setBusinessId(businesses[0].id);
  }, [businesses, businessId]);

  /* Read the remembered answer for whichever business is posting. */
  useEffect(() => {
    let alive = true;
    if (!businessId || !supabase) {
      setTradeKindLoaded(true);
      return;
    }
    setTradeKindLoaded(false);
    void (async () => {
      const { data } = await supabase
        .from("businesses")
        .select("trade_kind")
        .eq("id", businessId)
        .maybeSingle();
      if (!alive) return;
      const remembered = (data?.trade_kind as TradeKind | null) ?? null;
      setTradeKind(remembered);
      // Offering: open their own form straight away rather than asking again.
      if (remembered) setKind(remembered);
      setTradeKindLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [businessId]);

  /* With a surface switched off every entry point to it is gone, so anyone here
     followed a stale link. This screen posts BOTH requirements and listings, so
     it watches both switches and only leaves when the one you are actually on is
     off — killing listings should not evict a buyer mid-requirement. */
  const surfaces = useSurfaces();
  const offering = mode === "offer";
  useEffect(() => {
    if (!surfaces.ready) return;
    const allowed = offering ? surfaces.productCreate : surfaces.requirements;
    if (allowed) return;
    toastError(
      t("Not available"),
      offering
        ? t("Listings are switched off right now.")
        : t("Requirements are switched off right now."),
    );
    if (router.canGoBack()) router.back();
    else router.replace("/marketplace" as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaces.ready, surfaces.requirements, surfaces.productCreate, offering]);
  /* The only case where the second question still has to be asked on an offer. */
  const mustAskTradeKind = offering && tradeKindLoaded && !tradeKind;
  const showKindQuestion = !offering || mustAskTradeKind;

  const cats = categoriesFor(kind);
  useEffect(() => {
    // Category lists differ per kind, so a stale pick would submit a service
    // requirement filed under "Textiles".
    setCategory((cur) => (cats.some((c) => c.value === cur) ? cur : cats[0].value));
  }, [cats]);

  const canSubmit =
    !!title.trim() &&
    !!businessId &&
    !saving &&
    // A listing without a photo does not sell; the brief makes it required.
    (!offering || photos.length > 0);

  async function onSubmit() {
    if (!userId || !businessId) return;
    setSaving(true);
    try {
      /*
        Ask before writing.

        Plan limits are enforced by database triggers, so an over-limit member
        who gets this far has their insert refused by Postgres and sees whatever
        the driver reports. Worse, both paths write twice — a requirement row
        then a post, a product then its media — and a denial on the second step
        strands the first. Checking first turns that into one honest sentence.

        Dropping this check was a regression introduced when the screen was
        rebuilt around the four forms; it is deliberately the first thing in the
        submit path.
      */
      const blocked = await blockedReason(
        offering ? FEATURE.productCreate : FEATURE.rfqCreate,
      );
      if (blocked) {
        toastError(t("Not on your plan"), blocked);
        return;
      }
      if (offering) {
        // Remember the answer so this member is never asked again.
        if (mustAskTradeKind && supabase) {
          await supabase.from("businesses").update({ trade_kind: kind }).eq("id", businessId);
        }
        const uploaded = await uploadPhotos(photos);
        const res = await createCatalogueProduct({
          userId,
          businessId,
          title,
          price,
          city,
          kind,
          moq: kind === "product" ? moq : undefined,
          pricingModel: kind === "service" ? pricing : null,
          deliveryMode: kind === "service" ? whereOffer : null,
          serviceArea: kind === "product" ? area : null,
          workDays: kind === "service" ? days : [],
          imageUrls: uploaded,
        });
        if (res.error) return toastError(t("Could not post"), res.error);

        /*
          The catalogue row is the record; this post is the announcement — the
          same two-write shape the requirement path uses, and dropped in the same
          rebuild. Without it a listing exists in the catalogue and is announced
          to nobody.

          kind is "update", not "product": post_kind has no product label, which
          is why the original product screen used update here too.
        */
        const body = [
          title.trim(),
          price.trim() && `${t("Price")}: ${price.trim()}`,
          kind === "product" && moq.trim() && `${t("Minimum order")}: ${moq.trim()}`,
        ]
          .filter(Boolean)
          .join("\n");

        const { data: post } = await supabase!
          .from("posts")
          .insert({
            author_id: userId,
            business_id: businessId,
            kind: "update",
            // Links the announcement to the catalogue row, so the feed can render
            // it as a listing instead of a bare line of text (0147).
            product_id: res.productId,
            text: body || title.trim(),
            visibility: "public",
          })
          .select("id")
          .single();

        if (post?.id && uploaded.length) {
          await supabase!.from("post_media").insert(
            uploaded.map((url, position) => ({ post_id: post.id, kind: "image", url, position })),
          );
        }

        toastSuccess(t("Listing posted"), t("It is live in your catalogue."));
        router.replace("/marketplace");
        return;
      }

      const res = await createRfqRow({
        buyerId: userId,
        businessId,
        title,
        category,
        city,
        kind,
        quantity: kind === "product" ? qty : undefined,
        neededWhen,
        frequency: kind === "service" ? frequency : null,
        deliveryMode: kind === "service" ? whereNeed : null,
        deliverTo: kind === "product" ? deliverTo : null,
      });
      if (res.error || !res.rfqId) {
        return toastError(t("Could not post"), res.error || t("Please try again"));
      }

      /*
        The RFQ is the record; the post is how suppliers FIND it.

        Rebuilding this screen around the four forms dropped this second write,
        so requirements saved to the marketplace and then appeared nowhere — the
        buyer got a success toast for something no supplier could see. The feed
        post carries rfq_id, which is what links the two.
      */
      const urls = await uploadPhotos(photos);
      const { data: post } = await supabase!
        .from("posts")
        .insert({
          author_id: userId,
          business_id: businessId,
          kind: "requirement",
          text: title.trim(),
          rfq_id: res.rfqId,
          // An open call for suppliers; a narrower audience defeats the point.
          visibility: "public",
        })
        .select("id")
        .single();

      if (post?.id && urls.length) {
        await supabase!.from("post_media").insert(
          urls.map((url, position) => ({ post_id: post.id, kind: "image", url, position })),
        );
      }

      toastSuccess(t("Requirement posted"), t("Suppliers can now send you quotes."));
      router.replace("/marketplace");
    } finally {
      setSaving(false);
    }
  }

  const subtitle = offering
    ? kind === "service"
      ? t("Listing a service")
      : t("Listing a product")
    : kind === "service"
      ? t("Looking for a service")
      : t("Looking for a product");

  const formKey = `${mode}-${kind}`;

  return (
    <CreateSheetScreen
      title={offering ? t("Post a listing") : t("Post a requirement")}
      subtitle={subtitle}
      actionLabel={offering ? t("Post listing") : t("Post requirement")}
      actionIcon={offering ? "cube-outline" : "megaphone-outline"}
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void onSubmit()}
    >
      <BusinessPicker
        businesses={businesses}
        value={businessId}
        onChange={setBusinessId}
        emptyCopy="Add a business profile to post here."
      />

      <Field label={t("What do you want to do?")}>
        <ChoicePair
          value={mode}
          onChange={setMode}
          options={[
            {
              id: "need",
              title: t("I need"),
              hint: t("Ask verified sellers to quote"),
              illustrationId: "post-requirement",
            },
            {
              id: "offer",
              title: t("I offer"),
              hint: t("List what you sell or do"),
              illustrationId: "list-sell",
            },
          ]}
        />
      </Field>

      {showKindQuestion ? (
        <Field
          label={offering ? t("What do you sell?") : t("What do you need?")}
          hint={
            mustAskTradeKind
              ? t("Asked once, then remembered for this business.")
              : undefined
          }
        >
          <ChoicePair
            value={kind}
            onChange={setKind}
            options={TRADE_KINDS.map((k) => ({
              id: k.value,
              title: t(k.label),
              hint:
                k.value === "product"
                  ? t("Goods you can count or ship")
                  : t("Work done for someone"),
              illustrationId: k.value === "product" ? "marketplace" : "communities",
            }))}
          />
        </Field>
      ) : null}

      <Animated.View
        key={formKey}
        entering={FadeInDown.duration(220)}
        layout={LinearTransition}
        style={{ gap: 14 }}
      >
        {/* ================= Form 1 · I need a product ================= */}
        {!offering && kind === "product" ? (
          <>
            <SectionCard title={t("What product do you need?")}>
              <TextField
                value={title}
                onChangeText={setTitle}
                placeholder={t(PLACEHOLDERS.needProduct)}
              />
              <Field label={t("How many?")}>
                <TextField
                  value={qty}
                  onChangeText={setQty}
                  placeholder={t(PLACEHOLDERS.needProductQty)}
                />
              </Field>
            </SectionCard>
            <SectionCard title={t("When do you need it?")}>
              <OptionGrid
                options={opts(NEEDED_WHEN, t)}
                value={neededWhen}
                onChange={setNeededWhen}
              />
            </SectionCard>
            <SectionCard title={t("Where should it go?")}>
              <Field label={t("Deliver to")}>
                <TextField
                  value={deliverTo}
                  onChangeText={setDeliverTo}
                  placeholder={t(PLACEHOLDERS.deliverTo)}
                />
              </Field>
              <Field label={t("City")}>
                <TextField value={city} onChangeText={setCity} placeholder={t("Hyderabad")} />
              </Field>
            </SectionCard>
          </>
        ) : null}

        {/* ================= Form 2 · I need a service ================= */}
        {!offering && kind === "service" ? (
          <>
            <SectionCard title={t("What service do you need?")}>
              <TextField
                value={title}
                onChangeText={setTitle}
                placeholder={t(PLACEHOLDERS.needService)}
              />
            </SectionCard>
            <SectionCard title={t("How often?")}>
              <OptionGrid
                options={opts(FREQUENCY, t)}
                value={frequency}
                onChange={setFrequency}
              />
            </SectionCard>
            <SectionCard title={t("When?")}>
              <OptionGrid
                options={opts(NEEDED_WHEN, t)}
                value={neededWhen}
                onChange={setNeededWhen}
              />
            </SectionCard>
            <SectionCard
              title={t("Where?")}
              hint={t("A CA works online. An electrician comes to the shop.")}
            >
              <OptionGrid
                options={opts(DELIVERY_MODE_NEED, t)}
                value={whereNeed}
                onChange={setWhereNeed}
                columns={3}
              />
            </SectionCard>
            <SectionCard title={t("City")}>
              <TextField value={city} onChangeText={setCity} placeholder={t("Hyderabad")} />
            </SectionCard>
          </>
        ) : null}

        {/* ================= Form 3 · I offer a product ================= */}
        {offering && kind === "product" ? (
          <>
            <PhotoRow
              photos={photos}
              setPhotos={setPhotos}
              max={4}
              label={t("Photo")}
              featured
              required
            />
            <SectionCard title={t("What are you selling?")}>
              <TextField
                value={title}
                onChangeText={setTitle}
                placeholder={t(PLACEHOLDERS.offerProduct)}
              />
              <FieldRow>
                <Field label={t("Price")} style={{ flex: 1 }}>
                  <TextField
                    value={price}
                    onChangeText={setPrice}
                    placeholder="18,500"
                    keyboardType="numeric"
                    prefix="₹"
                  />
                </Field>
                <Field label={t("Minimum order")} style={{ flex: 1 }}>
                  <TextField value={moq} onChangeText={setMoq} placeholder="100" />
                </Field>
              </FieldRow>
            </SectionCard>
            <SectionCard title={t("Where do you deliver?")}>
              <OptionGrid
                options={opts(DELIVERY_AREA, t)}
                value={area}
                onChange={setArea}
                columns={3}
              />
              <Field label={t("City")}>
                <TextField value={city} onChangeText={setCity} placeholder={t("Hyderabad")} />
              </Field>
            </SectionCard>
          </>
        ) : null}

        {/* ================= Form 4 · I offer a service ================= */}
        {offering && kind === "service" ? (
          <>
            <PhotoRow
              photos={photos}
              setPhotos={setPhotos}
              max={4}
              label={t("Photo")}
              featured
              required
            />
            <SectionCard title={t("What service do you provide?")}>
              <TextField
                value={title}
                onChangeText={setTitle}
                placeholder={t(PLACEHOLDERS.offerService)}
              />
              <Field label={t("How do you charge?")}>
                <OptionGrid
                  options={opts(PRICING_MODEL, t)}
                  value={pricing}
                  onChange={setPricing}
                  columns={3}
                />
              </Field>
              <Field label={t("Price")}>
                <TextField
                  value={price}
                  onChangeText={setPrice}
                  placeholder="15,000"
                  keyboardType="numeric"
                  prefix="₹"
                />
              </Field>
            </SectionCard>
            <SectionCard title={t("Where do you work?")}>
              <OptionGrid
                options={opts(DELIVERY_MODE_OFFER, t)}
                value={whereOffer}
                onChange={setWhereOffer}
                columns={3}
              />
              <Field label={t("City")}>
                <TextField value={city} onChangeText={setCity} placeholder={t("Hyderabad")} />
              </Field>
            </SectionCard>
            <SectionCard
              title={t("Which days do you work?")}
              hint={t("Days, not timings — search can filter on a weekday set.")}
            >
              <DayToggles value={days} onChange={setDays} />
            </SectionCard>
          </>
        ) : null}

        <SectionCard title={t("Category")}>
          <ChipRow options={opts(cats, t)} value={category} onChange={setCategory} />
        </SectionCard>
      </Animated.View>
    </CreateSheetScreen>
  );
}

/**
 * Mon–Sun, multi-select.
 *
 * ChipRow is single-select, and rendering one ChipRow per day — which is what
 * this was first — gives seven separate chip containers each carrying their own
 * padding and border, so the row reads as seven controls rather than one. A day
 * picker is one control with seven states, so it is built as one here.
 */
function DayToggles({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {WORK_DAYS.map((d) => {
        const on = value.includes(d.value);
        return (
          <Touchable
            key={d.value}
            onPress={() =>
              onChange(
                on
                  ? value.filter((x) => x !== d.value)
                  : [...value, d.value].sort((a, b) => a - b),
              )
            }
            haptics="selection"
            scaleTo={0.94}
            accessibilityRole="checkbox"
            selected={on}
            accessibilityLabel={t(d.label)}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: 14,
              borderCurve: "continuous",
              alignItems: "center",
              backgroundColor: on ? colors.softMint : colors.inputBg,
            }}
          >
            <Text
              style={{
                fontSize: TYPE.body,
                lineHeight: LINE.body,
                fontFamily: on ? FONT.semibold : FONT.medium,
                color: on ? colors.green : colors.muted,
              }}
            >
              {t(d.label)}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}
