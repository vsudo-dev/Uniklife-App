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
 * Labels are Telugu with English underneath, per the brief. The option chips are
 * Telugu only, which is how the mockups show them; the English lives in the
 * field hint so every question is still answerable by a member who reads English
 * more comfortably than Telugu.
 */
import { useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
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
import { createRfqRow, createCatalogueProduct } from "@/lib/rfq";
import {
  categoriesFor,
  DELIVERY_AREA,
  DELIVERY_MODE_NEED,
  DELIVERY_MODE_OFFER,
  FREQUENCY,
  NEEDED_WHEN,
  PLACEHOLDERS,
  POST_MODES,
  PRICING_MODEL,
  TRADE_KINDS,
  WORK_DAYS,
  type Choice,
  type PostMode,
  type TradeKind,
} from "@/lib/requirement-catalog";
import { supabase } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";

/** `Choice[]` → what ChipRow wants. Telugu in the pill, as the mockups show. */
const chips = (list: Choice[]) => list.map((c) => ({ id: c.value, label: c.te }));

/** "Telugu / English" — the hint line under every field label. */
const bothOf = (list: Choice[], v: string) => {
  const hit = list.find((c) => c.value === v);
  return hit ? hit.en : "";
};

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

  const offering = mode === "offer";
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
        if (res.error) return toastError("Could not post", res.error);
        toastSuccess("Posted");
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
      if (res.error) return toastError("Could not post", res.error);
      toastSuccess("Posted");
      router.replace("/marketplace");
    } finally {
      setSaving(false);
    }
  }

  return (
    <CreateSheetScreen
      title="పోస్ట్ చేయండి"
      subtitle={offering ? "Post a listing" : "Post a requirement"}
      actionLabel={offering ? "Post listing" : "Post requirement"}
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void onSubmit()}
    >
      {businesses.length > 1 ? (
        <BusinessPicker
          businesses={businesses}
          value={businessId}
          onChange={setBusinessId}
          emptyCopy="Add a business profile to post here."
        />
      ) : null}

      {/* ---- Question 1 ---- */}
      <Field label="మీరు ఏం చేస్తున్నారు?" hint="What do you want to do?">
        <ChipRow
          options={POST_MODES.map((m) => ({ id: m.value, label: `${m.te} · ${m.en}` }))}
          value={mode}
          onChange={(v) => setMode(v)}
        />
      </Field>

      {/* ---- Question 2 ---- */}
      {showKindQuestion ? (
        <Field
          label="ఏం కావాలి?"
          hint={
            mustAskTradeKind
              ? "Product or service? Asked once, then remembered."
              : "Product or service?"
          }
        >
          <ChipRow
            options={TRADE_KINDS.map((k) => ({ id: k.value, label: `${k.te} · ${k.en}` }))}
            value={kind}
            onChange={(v) => setKind(v)}
          />
        </Field>
      ) : null}

      {/* ================= Form 1 · I need a product ================= */}
      {!offering && kind === "product" ? (
        <>
          <Field label="ఏం వస్తువు కావాలి?" hint="What product do you need?">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder={PLACEHOLDERS.needProduct.te}
            />
          </Field>
          <Field label="ఎన్ని?" hint="How many?">
            <TextField
              value={qty}
              onChangeText={setQty}
              placeholder={PLACEHOLDERS.needProductQty.te}
            />
          </Field>
          <Field label="ఎప్పుడు కావాలి?" hint={`When do you need it? · ${bothOf(NEEDED_WHEN, neededWhen)}`}>
            <ChipRow options={chips(NEEDED_WHEN)} value={neededWhen} onChange={setNeededWhen} />
          </Field>
          <Field label="ఎక్కడికి డెలివరీ?" hint="Deliver to (address)">
            <TextField
              value={deliverTo}
              onChangeText={setDeliverTo}
              placeholder={PLACEHOLDERS.deliverTo.te}
            />
          </Field>
        </>
      ) : null}

      {/* ================= Form 2 · I need a service ================= */}
      {!offering && kind === "service" ? (
        <>
          <Field label="ఏం సేవ కావాలి?" hint="What service do you need?">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder={PLACEHOLDERS.needService.te}
            />
          </Field>
          <Field label="ఎన్నిసార్లు?" hint={`How often? · ${bothOf(FREQUENCY, frequency)}`}>
            <ChipRow options={chips(FREQUENCY)} value={frequency} onChange={setFrequency} />
          </Field>
          <Field label="ఎప్పుడు?" hint={`When? · ${bothOf(NEEDED_WHEN, neededWhen)}`}>
            <ChipRow options={chips(NEEDED_WHEN)} value={neededWhen} onChange={setNeededWhen} />
          </Field>
          {/* The field the old form was missing entirely: a CA works online, an
              electrician has to come to the shop. */}
          <Field label="ఎక్కడ?" hint={`Where? · ${bothOf(DELIVERY_MODE_NEED, whereNeed)}`}>
            <ChipRow options={chips(DELIVERY_MODE_NEED)} value={whereNeed} onChange={setWhereNeed} />
          </Field>
        </>
      ) : null}

      {/* ================= Form 3 · I offer a product ================= */}
      {offering && kind === "product" ? (
        <>
          <Field label="ఏం అమ్ముతున్నారు?" hint="What are you selling?">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder={PLACEHOLDERS.offerProduct.te}
            />
          </Field>
          <Field label="ధర" hint="Price per unit">
            <TextField
              value={price}
              onChangeText={setPrice}
              placeholder="₹18,500"
              keyboardType="numeric"
            />
          </Field>
          <Field label="కనీసం ఎన్ని?" hint="Minimum order">
            <TextField value={moq} onChangeText={setMoq} placeholder="100" />
          </Field>
          <Field label="ఎక్కడికి డెలివరీ చేస్తారు?" hint={`Where do you deliver? · ${bothOf(DELIVERY_AREA, area)}`}>
            <ChipRow options={chips(DELIVERY_AREA)} value={area} onChange={setArea} />
          </Field>
        </>
      ) : null}

      {/* ================= Form 4 · I offer a service ================= */}
      {offering && kind === "service" ? (
        <>
          <Field label="ఏం సేవ ఇస్తారు?" hint="What service do you provide?">
            <TextField
              value={title}
              onChangeText={setTitle}
              placeholder={PLACEHOLDERS.offerService.te}
            />
          </Field>
          <Field label="ధర ఎలా తీసుకుంటారు?" hint={`How do you charge? · ${bothOf(PRICING_MODEL, pricing)}`}>
            <ChipRow options={chips(PRICING_MODEL)} value={pricing} onChange={setPricing} />
          </Field>
          <Field label="ధర" hint="Price">
            <TextField
              value={price}
              onChangeText={setPrice}
              placeholder="₹15,000"
              keyboardType="numeric"
            />
          </Field>
          <Field label="ఎక్కడ చేస్తారు?" hint={`Where do you work? · ${bothOf(DELIVERY_MODE_OFFER, whereOffer)}`}>
            <ChipRow
              options={chips(DELIVERY_MODE_OFFER)}
              value={whereOffer}
              onChange={setWhereOffer}
            />
          </Field>
          {/*
            Days, not timings. A weekday set is something search can filter on;
            opening hours are a conversation the chat already handles. Multi-select,
            so this is a row of toggles rather than a ChipRow.
          */}
          <Field label="ఏ రోజులు?" hint="Which days do you work?">
            <DayToggles value={days} onChange={setDays} />
          </Field>
        </>
      ) : null}

      {/* Category follows the Product/Service answer: a service requirement filed
          under "Textiles" helps nobody find it. */}
      <Field label="కేటగిరీ" hint="Category">
        <ChipRow options={chips(cats)} value={category} onChange={setCategory} />
      </Field>

      <Field label="ఊరు" hint="City">
        <TextField value={city} onChangeText={setCity} placeholder="హైదరాబాద్" />
      </Field>

      {/* The photo is the pitch on a listing, and required for one. A requirement
          does not need one — suppliers respond with quotes. */}
      {offering ? (
        <PhotoRow photos={photos} setPhotos={setPhotos} max={4} label="ఫోటో · Photo (required)" />
      ) : null}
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
 *
 * Labelled in English on purpose: "Mon"/"Tue" are what a weekly planner reads
 * like to these members, and the Telugu forms are longer than the tap target
 * needs to be. The question above it is Telugu, which is where the meaning is.
 */
function DayToggles({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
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
            accessibilityLabel={d.en}
            style={{
              minWidth: 46,
              paddingHorizontal: 10,
              paddingVertical: 9,
              borderRadius: 10,
              borderCurve: "continuous",
              alignItems: "center",
              backgroundColor: on ? colors.blue : colors.card2,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: on ? colors.blue : colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: on ? "600" : "500",
                color: on ? "#fff" : colors.text,
              }}
            >
              {d.en}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}
