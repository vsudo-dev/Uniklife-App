/**
 * Membership — the member's level and how to move up. Mirrors web /membership.
 *
 * Levels form a ladder (BOSS → UBM → MSGB → SIP → VKM): only the next level
 * above the member's own can be enrolled in, at its full price. "Enrol" opens
 * web checkout in the system browser (no gateway SDK in the app — Play policy);
 * the level is granted server-side when the payment is confirmed, and this
 * screen refreshes on return and whenever the app comes back to the front.
 * Older offline requests ("pending") still show here and can be cancelled.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { findOfferSlug } from "@/lib/enrol";
import { useEnrolCheckout, useOnAppForeground } from "@/lib/use-enrol";
import { EnrolSheet, type EnrolOutcome } from "@/components/enrol/enrol-sheet";
import { ActivityIndicator, RefreshControl, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { JourneyIcon } from "@/components/journey-rail";
import { useMiniPlayerInset } from "@/components/lms-mini-player";
import { BigButton, Card, Pill, SectionHead } from "@/components/affiliate/kit";
import { Touchable } from "@/components/ui/press";
import { readableOn } from "@/lib/color";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";
import {
  cancelPurchase,
  fetchCatalog,
  myPurchases,
  type PurchaseCatalog,
  type PurchaseRequest,
  type PurchaseStatus,
} from "@/lib/purchases";
import { createThemedStyles } from "@/lib/themed-styles";
import { JOURNEY_STAGES, journeyRank, parseJourney, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevelOrDefault } from "@/lib/use-member-level";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function unlockCopy(key: JourneyKey): string {
  if (key === "boss") return "Where every member starts — courses, events and posts open to everyone.";
  return `Opens courses, events and posts for ${key.toUpperCase()} members, plus everything from the levels before it.`;
}

export default function MembershipScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const headerHeight = glassHeaderHeight(insets.top);
  const { session } = useSession();
  const signedIn = !!session?.user?.id;
  const current = useMemberLevelOrDefault();
  const { level: levelParam } = useLocalSearchParams<{ level?: string }>();
  const focus = parseJourney(levelParam);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  const [catalog, setCatalog] = useState<PurchaseCatalog | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [cat, mine] = await Promise.all([fetchCatalog(), myPurchases()]);
    setCatalog(cat.data);
    setPurchases(mine.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load, signedIn]);
  useOnAppForeground(() => void load());
  const { enrol, opening } = useEnrolCheckout(load);

  const pendingByLevel = useMemo(() => {
    const m = new Map<string, PurchaseRequest>();
    for (const p of purchases)
      if (p.kind === "level" && (p.status === "pending" || p.status === "awaiting_payment") && p.level && !m.has(p.level))
        m.set(p.level, p);
    return m;
  }, [purchases]);

  /* `quiet`: called from the enrol sheet, which shows the outcome itself. */
  async function onEnrol(level: JourneyKey, quiet = false): Promise<EnrolOutcome> {
    if (!signedIn) {
      if (!quiet) toastWarn("Sign in required", "Sign in to enrol in a membership level.");
      return { kind: "error", message: "Sign in to enrol in a membership level." };
    }
    setBusy(level);
    try {
      const slug = await findOfferSlug({ level });
      if (!slug) {
        if (!quiet) toastError("Not open for enrolment", "This level is not open for enrolment right now.");
        return { kind: "error", message: "This level is not open for enrolment right now." };
      }
      await enrol(slug);
      return { kind: "handoff" };
    } finally {
      setBusy(null);
    }
  }
  const [sheetLevel, setSheetLevel] = useState<JourneyKey | null>(null);
  const sheetStage = sheetLevel ? JOURNEY_STAGES.find((st) => st.key === sheetLevel) : undefined;
  const sheetOffer = sheetLevel ? catalog?.levels.find((l) => l.level === sheetLevel && l.active) : undefined;

  async function onCancel(req: PurchaseRequest) {
    setBusy(req.id);
    try {
      const res = await cancelPurchase(req.id);
      if (res.ok) {
        toastInfo("Request cancelled", "You can ask again any time.");
        await load();
      } else toastError("Could not cancel", res.error || "Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  const statusMeta: Record<PurchaseStatus, { label: string; tone: string }> = {
    pending: { label: "Enrolment pending", tone: colors.orange },
    awaiting_payment: { label: "Enrolment pending", tone: colors.orange },
    paid: { label: "Enrolment confirmed", tone: colors.events },
    confirmed: { label: "Enrolment confirmed", tone: colors.events },
    failed: { label: "Payment not completed", tone: colors.muted },
    cancelled: { label: "Cancelled", tone: colors.muted },
    rejected: { label: "Not approved", tone: colors.danger },
    refunded: { label: "Refunded", tone: colors.muted },
  };

  const currentStage = JOURNEY_STAGES.find((st) => st.key === current) ?? JOURNEY_STAGES[0];
  const currentTone = readableOn(currentStage.color, colors.bg);
  const titleFor = (p: PurchaseRequest) =>
    p.level
      ? `${p.level.toUpperCase()} membership`
      : catalog?.courses.find((c) => c.courseId === p.courseId)?.title || "Course";

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerHeight + 12,
          paddingHorizontal: 16,
          paddingBottom: Math.max(insets.bottom, 12) + 28 + miniInset,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blue}
            colors={[colors.blue]}
            progressBackgroundColor={colors.surface}
            progressViewOffset={headerHeight}
          />
        }
      >
        <View style={s.currentRow}>
          <Text style={s.currentLabel}>Your level</Text>
          <View style={[s.chip, { backgroundColor: currentTone }]}>
            <JourneyIcon journey={currentStage.key} size={13} color="#FFFFFF" />
            <Text style={s.chipText}>{currentStage.code}</Text>
          </View>
        </View>
        <Text style={s.intro}>
          Levels go BOSS → UBM → MSGB → SIP → VKM, one step at a time. Enrol in the next level
          below; you&apos;re upgraded as soon as your payment is confirmed.
        </Text>

        {!catalog ? (
          <ActivityIndicator color={colors.blue} style={{ marginVertical: 24 }} />
        ) : null}

        {JOURNEY_STAGES.map((stage) => {
          const offer = catalog?.levels.find((l) => l.level === stage.key && l.active);
          const isCurrent = stage.key === current;
          const rank = journeyRank(stage.key);
          const below = rank < journeyRank(current);
          const isNext = rank === journeyRank(current) + 1;
          const prev = JOURNEY_STAGES.find((st) => journeyRank(st.key) === rank - 1);
          const pending = pendingByLevel.get(stage.key);
          const tone = readableOn(stage.color, colors.bg);
          return (
            <Card
              key={stage.key}
              style={[s.levelCard, focus === stage.key ? { borderColor: colors.blue, borderWidth: 2 } : null]}
            >
              <View style={s.levelHead}>
                <View style={[s.levelIcon, { backgroundColor: tone }]}>
                  <JourneyIcon journey={stage.key} size={18} color="#FFFFFF" />
                </View>
                <Text style={[s.levelCode, { color: tone }]}>{stage.code}</Text>
                <View style={{ flex: 1 }} />
                <Text style={s.price}>{offer ? inr(offer.priceInr) : catalog ? "Not available yet" : ""}</Text>
              </View>
              <Text style={s.unlock}>{unlockCopy(stage.key)}</Text>

              {isCurrent ? (
                <Pill label="✓ Your level" tone={colors.events} icon="checkmark-circle-outline" />
              ) : below ? (
                <Pill label="✓ Included in your level" tone={colors.events} icon="checkmark-circle-outline" />
              ) : !isNext ? (
                <View style={s.pendingRow}>
                  <Pill label={`Unlocks after ${prev?.code ?? "the previous level"}`} tone={colors.muted} icon="lock-closed-outline" />
                </View>
              ) : pending?.status === "pending" ? (
                <View style={s.pendingRow}>
                  <Pill label="Enrolment pending" tone={colors.orange} icon="time-outline" />
                  <Touchable
                    onPress={() => void onCancel(pending)}
                    disabled={busy === pending.id}
                    accessibilityLabel={`Cancel ${stage.code} request`}
                  >
                    <Text style={s.cancel}>Cancel</Text>
                  </Touchable>
                </View>
              ) : offer ? (
                <View style={{ gap: 8 }}>
                  {pending?.status === "awaiting_payment" ? (
                    <Pill label="Enrolment pending" tone={colors.orange} icon="time-outline" />
                  ) : null}
                  <BigButton
                    label={`Enrol · ${inr(offer.priceInr)}`}
                    busy={busy === stage.key}
                    disabled={!!busy || opening}
                    onPress={() => setSheetLevel(stage.key)}
                  />
                </View>
              ) : null}
            </Card>
          );
        })}

        <View style={{ height: 8 }} />
        <SectionHead title="My enrolments" />
        {purchases.length === 0 ? (
          <Text style={s.muted}>Nothing yet. Enrolments you make show up here.</Text>
        ) : (
          <Card>
            {purchases.map((p, i) => {
              const st = statusMeta[p.status] ?? statusMeta.pending;
              return (
                <View key={p.id} style={[s.purchaseRow, i > 0 ? s.purchaseDivider : null]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.purchaseTitle} numberOfLines={1}>
                      {titleFor(p)}
                    </Text>
                    <Text style={s.muted}>
                      {inr(p.priceInr)}
                      {p.createdAt
                        ? ` · ${new Date(p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                        : ""}
                    </Text>
                  </View>
                  <Pill label={st.label} tone={st.tone} />
                  {p.status === "pending" ? (
                    <Touchable onPress={() => void onCancel(p)} disabled={busy === p.id} accessibilityLabel="Cancel request">
                      <Text style={s.cancel}>Cancel</Text>
                    </Touchable>
                  ) : null}
                </View>
              );
            })}
          </Card>
        )}
      </Animated.ScrollView>

      <EnrolSheet
        visible={!!sheetLevel}
        onClose={() => setSheetLevel(null)}
        item={
          sheetStage && sheetOffer
            ? {
                title: `${sheetStage.code} membership`,
                eyebrow: "Membership level",
                icon: "ribbon",
                tone: "amber",
                priceLabel: inr(sheetOffer.priceInr),
                meta: `Next step after ${currentStage.code}`,
                perks: [
                  { icon: "lock-open", label: unlockCopy(sheetStage.key) },
                  { icon: "flash", label: "Upgraded as soon as your payment is confirmed" },
                ],
              }
            : null
        }
        ctaLabel={sheetOffer ? `Continue to payment · ${inr(sheetOffer.priceInr)}` : "Continue"}
        paid
        run={() => (sheetLevel ? onEnrol(sheetLevel, true) : Promise.resolve({ kind: "handoff" } as const))}
        blocked={!signedIn ? { title: "Sign in required", body: "Sign in to enrol in a membership level.", icon: "person-circle" } : null}
        success={{ title: "You're upgraded!", body: "Your new level is active.", ctaLabel: "See my membership", onCta: () => void load() }}
      />
      <GlassHeader title="Membership" subtitle="Your level and how to upgrade" scrollY={scrollY} />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  currentRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  currentLabel: { fontSize: 15, fontWeight: "800" as const, color: c.text },
  chip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: { fontSize: 11, fontWeight: "800" as const, letterSpacing: 1, color: "#FFFFFF" },
  intro: { fontSize: 13, lineHeight: 19, color: c.muted, marginTop: 10, marginBottom: 16 },
  levelCard: { marginBottom: 12, gap: 10 },
  levelHead: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  levelIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  levelCode: { fontSize: 16, fontWeight: "900" as const, letterSpacing: 1 },
  price: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  unlock: { fontSize: 13, lineHeight: 18, color: c.muted },
  muted: { fontSize: 12, color: c.muted },
  pendingRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12 },
  cancel: { fontSize: 13, fontWeight: "700" as const, color: c.danger, paddingVertical: 4 },
  purchaseRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, paddingVertical: 10 },
  purchaseDivider: { borderTopWidth: 1, borderTopColor: c.hairline },
  purchaseTitle: { fontSize: 14, fontWeight: "700" as const, color: c.text },
}));
