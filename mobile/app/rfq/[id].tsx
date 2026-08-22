import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  AppIcon,
  ClipboardList,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Trash2,
  Send,
} from "@/components/ui/app-icon";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Avatar } from "@/components/avatar";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { QuoteSheet } from "@/components/quote-sheet";
import { RfqEditSheet } from "@/components/rfq-edit-sheet";
import { Touchable } from "@/components/ui/press";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import {
  fetchRfqDetail,
  type MarketBundle,
  type MarketRfq,
} from "@/lib/marketplace";
import { backOr } from "@/lib/navigation";
import { key, update } from "@/lib/query-cache";
import {
  canQuoteRfq,
  daysUntilClose,
  deleteMyRfq,
  formatIndianBudget,
  isRfqExpired,
  postedDetailLabel,
  type MyRfq,
} from "@/lib/rfq";
import { shadow } from "@/lib/shadow";
import { createThemedStyles } from "@/lib/themed-styles";
import { useCached } from "@/lib/use-cached";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useTheme } from "@/providers/theme-provider";

function absoluteDate(iso?: string | null, withTime = false): string {
  if (!iso) return "Not specified";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not specified";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : null),
  });
}

function closingLabel(iso?: string | null): string {
  const days = daysUntilClose(iso);
  if (days === null) return "No closing date";
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

function editTarget(rfq: MarketRfq): MyRfq {
  return {
    id: rfq.id,
    title: rfq.title,
    category: rfq.category,
    city: rfq.city,
    budget: rfq.budget,
    quantity: rfq.quantity,
    status: rfq.status,
    quoteCount: rfq.quotes,
    closesAt: rfq.closesAt || null,
    createdAt: rfq.postedAt || "",
    awardedAt: null,
    startedAt: null,
    completedAt: null,
    firstQuoteAt: null,
  };
}

export default function RfqDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const rfqId = String(id || "");
  const detailKey = rfqId ? key("rfq", rfqId) : null;
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session, loading: sessionLoading } = useSession();

  /* Same as the product screen: a requirement link outlives the switch. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.requirements) return;
    if (router.canGoBack()) router.back();
    else router.replace("/marketplace" as never);
  }, [surfaces.ready, surfaces.requirements]);
  const myId = session?.user?.id ?? null;
  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const { data: rfq, loading } = useCached(
    detailKey,
    () => fetchRfqDetail(rfqId),
    { ttl: 60_000 },
  );
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const isOwner = !!(myId && rfq?.buyer?.id === myId);
  const editable = useMemo(() => (rfq ? editTarget(rfq) : null), [rfq]);

  function patchRfq(patch: Partial<MarketRfq>) {
    if (!detailKey) return;
    update<MarketRfq | null>(detailKey, (current) =>
      current ? { ...current, ...patch } : current,
    );
  }

  async function withdraw() {
    if (!rfq) return;
    const ok = await confirm({
      title: "Withdraw this requirement?",
      message: rfq.quotes
        ? `“${rfq.title}” comes off the marketplace and feed. ${rfq.quotes} supplier${
            rfq.quotes === 1 ? " has" : "s have"
          } already quoted; their quotation records remain.`
        : `“${rfq.title}” comes off the marketplace and feed, and suppliers can no longer quote on it.`,
      confirmLabel: "Withdraw",
      cancelLabel: "Keep",
      tone: "danger",
      icon: "trash-outline",
    });
    if (!ok) return;
    setWithdrawing(true);
    const result = await deleteMyRfq(rfq.id);
    setWithdrawing(false);
    if (result.error) {
      toastError("Could not withdraw", result.error);
      return;
    }
    update<MarketBundle>(key("marketplace"), (current) => ({
      ...current,
      rfqs: current.rfqs.filter((item) => item.id !== rfq.id),
    }));
    toastSuccess("Requirement withdrawn");
    backOr("/marketplace");
  }

  if (loading && rfq === undefined) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: H }]}>
          <ActivityIndicator color={colors.market} size="large" />
          <Text style={s.loadingText}>Loading requirement…</Text>
        </View>
        <GlassHeader title="Requirement" tint="amber" />
      </View>
    );
  }

  if (!rfq) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: H }]}>
          <ClipboardList size={42} color={colors.muted} strokeWidth={1.8} />
          <Text style={s.emptyTitle}>Requirement not found</Text>
          <Text style={s.emptyCopy}>It may have been withdrawn or is no longer public.</Text>
          <Touchable onPress={() => backOr("/marketplace")} style={[s.primaryButton, { backgroundColor: colors.market }]}>
            <Text style={s.primaryButtonText}>Back to marketplace</Text>
          </Touchable>
        </View>
        <GlassHeader title="Requirement" tint="amber" />
      </View>
    );
  }

  /* Quotability, not raw status. An expired requirement keeps `status = 'open'`
     because nothing sweeps it, so asking status alone offers a quote button the
     server will refuse (migration 0129). */
  const statusOpen = canQuoteRfq(rfq);
  const expired = isRfqExpired(rfq.closesAt);
  const profileKey = rfq.buyer?.handle || rfq.buyer?.id;
  const facts = [
    ["cube-outline", "Quantity", rfq.quantity || "Not specified"],
    ["cash-outline", "Budget", formatIndianBudget(rfq.budget)],
    ["location-outline", "Delivery city", rfq.city || "Not specified"],
    ["pricetag-outline", "Category", rfq.category || "General"],
    ["calendar-outline", "Closing date", `${absoluteDate(rfq.closesAt)} · ${closingLabel(rfq.closesAt)}`],
    ["document-text-outline", "Quotes received", `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"}`],
  ] as const;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: H + 10, paddingBottom: 40 + insets.bottom }}
      >
        <View style={s.hero}>
          <View style={s.heroMeta}>
            <View style={[s.statusPill, statusOpen ? s.statusOpen : s.statusOther]}>
              <Text style={[s.statusText, statusOpen ? s.statusTextOpen : s.statusTextOther]}>
                {expired && rfq.status === "open" ? "closed" : rfq.status.replace(/_/g, " ")}
              </Text>
            </View>
            <Text style={s.heroCategory} numberOfLines={1}>
              {[rfq.category, rfq.city].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Text style={s.title}>{rfq.title}</Text>
          <Text style={[s.description, !rfq.description && s.descriptionMuted]}>
            {rfq.description.trim() || "No additional description was provided."}
          </Text>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Requirement details</Text>
          <View style={s.factList}>
            {facts.map(([icon, label, value], index) => (
              <View key={label} style={[s.factRow, index === facts.length - 1 && s.factRowLast]}>
                <View style={s.factIcon}>
                  <AppIcon name={icon} size={18} color={colors.market} strokeWidth={2} />
                </View>
                <View style={s.factCopy}>
                  <Text style={s.factLabel}>{label}</Text>
                  <Text style={s.factValue}>{value}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Posted by</Text>
          {rfq.buyer ? (
            <Touchable
              onPress={() => profileKey && router.push(`/profile/${encodeURIComponent(profileKey)}` as never)}
              disabled={!profileKey}
              style={s.buyerCard}
              accessibilityRole="link"
            >
              <Avatar name={rfq.buyer.name} uri={rfq.buyer.avatarUrl} size={52} />
              <View style={s.buyerCopy}>
                <View style={s.buyerNameRow}>
                  <Text style={s.buyerName} numberOfLines={1}>{rfq.buyer.name}</Text>
                  {rfq.buyer.verified ? (
                    <CheckCircle2 size={16} color={colors.blue} strokeWidth={2.2} />
                  ) : null}
                </View>
                <Text style={s.buyerCompany} numberOfLines={1}>
                  {rfq.buyer.company || (rfq.buyer.handle ? `@${rfq.buyer.handle}` : "Unikbiz member")}
                </Text>
                <Text style={s.postedRelative}>
                  {rfq.postedAt ? `Posted ${postedDetailLabel(rfq.postedAt)}` : "Post time unavailable"}
                </Text>
                {rfq.postedAt ? <Text style={s.postedAbsolute}>{absoluteDate(rfq.postedAt, true)}</Text> : null}
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          ) : (
            <View style={s.buyerCard}>
              <Text style={s.emptyCopy}>Buyer profile unavailable</Text>
            </View>
          )}
        </View>

        <View style={[s.section, s.actionSection]}>
          {isOwner ? (
            <>
              <Text style={s.actionTitle}>Manage your requirement</Text>
              {statusOpen ? (
                <Touchable onPress={() => setEditOpen(true)} style={s.secondaryButton}>
                  <Edit3 size={18} color={colors.text} strokeWidth={2} />
                  <Text style={s.secondaryButtonText}>Edit requirement</Text>
                </Touchable>
              ) : null}
              <Touchable onPress={() => void withdraw()} disabled={withdrawing} style={s.dangerButton}>
                <Trash2 size={18} color={colors.danger} strokeWidth={2} />
                <Text style={s.dangerButtonText}>{withdrawing ? "Withdrawing…" : "Withdraw requirement"}</Text>
              </Touchable>
            </>
          ) : !statusOpen ? (
            <Text style={s.closedCopy}>
              {expired && rfq.status === "open"
                ? `This requirement closed on ${absoluteDate(rfq.closesAt)} and no longer accepts quotes.`
                : `This requirement is ${rfq.status.replace(/_/g, " ")} and no longer accepts quotes.`}
            </Text>
          ) : !myId && !sessionLoading ? (
            <>
              <Touchable onPress={() => router.push("/(auth)/login" as never)} style={[s.primaryButton, { backgroundColor: colors.market }]}>
                <Send size={18} color="#fff" strokeWidth={2} />
                <Text style={s.primaryButtonText}>Sign in to send quote</Text>
              </Touchable>
              <Text style={s.signInNote}>Details are public; sign in is only required to submit a quotation.</Text>
            </>
          ) : (
            <Touchable onPress={() => setQuoteOpen(true)} disabled={sessionLoading} style={[s.primaryButton, { backgroundColor: colors.market }, sessionLoading && s.buttonDisabled]}>
              <Send size={18} color="#fff" strokeWidth={2} />
              <Text style={s.primaryButtonText}>{sessionLoading ? "Checking account…" : "Send quote"}</Text>
            </Touchable>
          )}
        </View>
      </Animated.ScrollView>

      <GlassHeader title="Requirement" subtitle={rfq.category} tint="amber" scrollY={scrollY} />

      <QuoteSheet
        visible={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        rfqId={rfq.id}
        rfqTitle={rfq.title}
        defaultItem={rfq.quantity !== "—" ? rfq.quantity : ""}
        onSent={() => {
          patchRfq({ quotes: rfq.quotes + 1 });
          update<MarketBundle>(key("marketplace"), (current) => ({
            ...current,
            rfqs: current.rfqs.map((item) =>
              item.id === rfq.id ? { ...item, quotes: item.quotes + 1 } : item,
            ),
          }));
          setQuoteOpen(false);
        }}
      />

      <RfqEditSheet
        rfq={editOpen ? editable : null}
        onClose={() => setEditOpen(false)}
        onSaved={(patch) => {
          patchRfq({
            title: patch.title,
            category: patch.category,
            city: patch.city,
            budget: patch.budget,
            quantity: patch.quantity,
          });
          setEditOpen(false);
        }}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, paddingHorizontal: 28 },
  loadingText: { marginTop: 10, color: c.muted, fontSize: 13, fontWeight: "600" as const },
  emptyTitle: { marginTop: 14, color: c.text, fontSize: 19, fontWeight: "900" as const },
  emptyCopy: { marginTop: 6, color: c.muted, fontSize: 13, lineHeight: 18, textAlign: "center" as const },
  hero: { marginHorizontal: 14, padding: 18, borderRadius: 24, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, boxShadow: shadow(0, 8, 22, "#000", 0.08) },
  heroMeta: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  statusOpen: { backgroundColor: c.softMint },
  statusOther: { backgroundColor: c.card2 },
  statusText: { fontSize: 10, fontWeight: "900" as const, textTransform: "capitalize" as const },
  statusTextOpen: { color: c.green },
  statusTextOther: { color: c.muted },
  heroCategory: { flex: 1, color: c.muted, fontSize: 12, fontWeight: "700" as const },
  title: { marginTop: 12, color: c.text, fontSize: 25, lineHeight: 32, fontWeight: "900" as const, letterSpacing: -0.65 },
  description: { marginTop: 14, color: c.text, fontSize: 14, lineHeight: 22, fontWeight: "500" as const },
  descriptionMuted: { color: c.muted, fontStyle: "italic" as const },
  section: { marginTop: 18, marginHorizontal: 14 },
  sectionTitle: { marginHorizontal: 2, marginBottom: 10, color: c.text, fontSize: 16, fontWeight: "900" as const },
  factList: { borderRadius: 22, overflow: "hidden" as const, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  factRow: { minHeight: 66, paddingHorizontal: 13, paddingVertical: 10, flexDirection: "row" as const, alignItems: "center" as const, gap: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  factRowLast: { borderBottomWidth: 0 },
  factIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center" as const, justifyContent: "center" as const, backgroundColor: c.softOrange },
  factCopy: { flex: 1, minWidth: 0 },
  factLabel: { color: c.muted, fontSize: 9.5, fontWeight: "900" as const, letterSpacing: 0.4, textTransform: "uppercase" as const },
  factValue: { marginTop: 3, color: c.text, fontSize: 13, lineHeight: 18, fontWeight: "700" as const },
  buyerCard: { minHeight: 104, padding: 14, borderRadius: 22, flexDirection: "row" as const, alignItems: "center" as const, gap: 12, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  buyerCopy: { flex: 1, minWidth: 0 },
  buyerNameRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 5 },
  buyerName: { flexShrink: 1, color: c.text, fontSize: 15, fontWeight: "900" as const },
  buyerCompany: { marginTop: 2, color: c.muted, fontSize: 12, fontWeight: "700" as const },
  postedRelative: { marginTop: 7, color: c.text, fontSize: 11, fontWeight: "800" as const },
  postedAbsolute: { marginTop: 1, color: c.muted, fontSize: 10.5, fontWeight: "600" as const },
  actionSection: { padding: 14, gap: 9, borderRadius: 22, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  actionTitle: { color: c.text, fontSize: 14, fontWeight: "900" as const, marginBottom: 2 },
  primaryButton: { minHeight: 46, paddingHorizontal: 16, borderRadius: 15, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 7 },
  primaryButtonText: { color: "#fff", fontSize: 14, fontWeight: "900" as const },
  secondaryButton: { minHeight: 46, borderRadius: 15, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 7, backgroundColor: c.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  secondaryButtonText: { color: c.text, fontSize: 14, fontWeight: "800" as const },
  dangerButton: { minHeight: 46, borderRadius: 15, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "center" as const, gap: 7, backgroundColor: c.softRed, borderWidth: StyleSheet.hairlineWidth, borderColor: c.danger + "33" },
  dangerButtonText: { color: c.danger, fontSize: 14, fontWeight: "800" as const },
  closedCopy: { color: c.muted, fontSize: 13, lineHeight: 19, fontWeight: "600" as const, textAlign: "center" as const },
  signInNote: { color: c.muted, fontSize: 11, lineHeight: 16, textAlign: "center" as const },
  buttonDisabled: { opacity: 0.55 },
}));
