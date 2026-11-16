/**
 * The partner's progress tracker — what they are earning and how it is moving.
 *
 * Every number here is derived from data the portal already reads:
 *
 *   balances     affiliate_balances (approved / pending / paid / available)
 *   conversions  affiliate_conversions, newest 100 rows (sale, commission,
 *                status, mature_at, created_at, offer)
 *   clicks       affiliate_my_stats (total, last 30 days, per offer)
 *   offers       affiliate_offers (price, title, kind)
 *
 * Nothing is estimated or invented. Where a figure would need data we do not
 * have (signups from a link, clicks per day) it is simply not drawn.
 */
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient as SvgGradient, Rect, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "react-native-reanimated";

import { AppIcon } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { GradientHero, GradientIcon, useVivid, type Vivid } from "@/components/ui/premium";
import { Card, SectionHead } from "@/components/affiliate/kit";
import { dayLabel } from "@/components/affiliate/ledger";
import {
  AFFILIATE_MIN_PAYOUT_INR,
  formatInr,
  type AffiliateBalances,
  type AffiliateConversion,
  type AffiliateStats,
  type OfferWithStanding,
} from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

/** The ledger read is capped at this many rows (loadAffiliateHome). */
const LEDGER_CAP = 100;

/** Round-number goals. Labelled as milestones, not tiers — the programme has none. */
const MILESTONES = [1_000, 5_000, 10_000, 25_000, 50_000, 1_00_000, 2_50_000, 5_00_000, 10_00_000];

/* ------------------------------------------------------------- count-up -- */

function useCountUp(target: number, duration = 900): number {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? target : 0);
  useEffect(() => {
    if (reduce) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = Date.now();
    const from = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reduce]);
  return value;
}

function CountInr({ value, style }: { value: number; style: object }) {
  const v = useCountUp(value);
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit>
      {formatInr(Math.round(v))}
    </Text>
  );
}

/* --------------------------------------------------------------- derive -- */

const earns = (c: AffiliateConversion) => c.status !== "reversed";

function monthKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}`;
}

function pct(a: number, b: number): number | null {
  if (b <= 0) return null;
  return (a / b) * 100;
}

function fmtPct(p: number | null): string {
  if (p == null) return "—";
  if (p >= 10) return `${Math.round(p)}%`;
  return `${p.toFixed(1)}%`;
}

/* ---------------------------------------------------------------- hero ---- */

export function EarningsHero({
  balances,
  conversions,
  offers,
}: {
  balances: AffiliateBalances;
  conversions: AffiliateConversion[];
  offers: OfferWithStanding[];
}) {
  const lifetime = balances.approvedInr + balances.pendingInr + balances.paidInr;

  const { thisMonth, lastMonth } = useMemo(() => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    let a = 0;
    let b = 0;
    for (const c of conversions) {
      if (!earns(c)) continue;
      const k = monthKey(new Date(c.createdAt));
      if (k === monthKey(now)) a += c.commissionInr;
      else if (k === monthKey(prev)) b += c.commissionInr;
    }
    return { thisMonth: a, lastMonth: b };
  }, [conversions]);

  const change = lastMonth > 0 ? ((thisMonth - lastMonth) / lastMonth) * 100 : null;

  /* "That's N × <offer>" — only against a real, priced offer in the catalogue,
     the cheapest course first (the most relatable), else the cheapest offer. */
  const benefit = useMemo(() => {
    const priced = offers.filter((o) => o.priceInr > 0);
    if (!priced.length || lifetime <= 0) return null;
    const courses = priced.filter((o) => o.kind === "course");
    const pool = courses.length ? courses : priced;
    const ref = pool.reduce((m, o) => (o.priceInr < m.priceInr ? o : m), pool[0]);
    const n = lifetime / ref.priceInr;
    if (n < 1) return null;
    return { n: Math.floor(n), ref };
  }, [offers, lifetime]);

  return (
    <GradientHero tone="mint" radius={26}>
      <Text style={h.label}>Total earned</Text>
      <CountInr value={lifetime} style={h.value} />
      <Text style={h.sub}>
        {formatInr(balances.approvedInr)} cleared · {formatInr(balances.pendingInr)} holding ·{" "}
        {formatInr(balances.paidInr)} paid
      </Text>

      <View style={h.monthRow}>
        <View style={h.monthCell}>
          <Text style={h.monthLabel}>This month</Text>
          <CountInr value={thisMonth} style={h.monthValue} />
        </View>
        <View style={h.monthDivider} />
        <View style={h.monthCell}>
          <Text style={h.monthLabel}>Last month</Text>
          <Text style={h.monthValue} numberOfLines={1} adjustsFontSizeToFit>
            {formatInr(lastMonth)}
          </Text>
        </View>
        {change != null ? (
          <View style={h.delta}>
            <AppIcon
              name={change >= 0 ? "trending-up" : "trending-down"}
              size={14}
              color="#FFFFFF"
            />
            <Text style={h.deltaText}>
              {change >= 0 ? "+" : ""}
              {Math.round(change)}%
            </Text>
          </View>
        ) : null}
      </View>

      {benefit ? (
        <View style={h.benefit}>
          <AppIcon name="gift-outline" size={14} color="#FFFFFF" />
          <Text style={h.benefitText}>
            That&apos;s {benefit.n}× {benefit.ref.title} ({formatInr(benefit.ref.priceInr)}) worth
            of earnings.
          </Text>
        </View>
      ) : null}
    </GradientHero>
  );
}

const h = StyleSheet.create({
  label: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  value: { color: "#FFFFFF", fontSize: 40, fontWeight: "800", letterSpacing: -1, marginTop: 4 },
  sub: { color: "rgba(255,255,255,0.88)", fontSize: 12.5, marginTop: 2 },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  monthCell: { flex: 1 },
  monthDivider: { width: 1, alignSelf: "stretch", backgroundColor: "rgba(255,255,255,0.25)", marginHorizontal: 12 },
  monthLabel: { color: "rgba(255,255,255,0.8)", fontSize: 10.5, fontWeight: "700" },
  monthValue: { color: "#FFFFFF", fontSize: 18, fontWeight: "800", marginTop: 2 },
  delta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  deltaText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  benefit: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12 },
  benefitText: { flex: 1, color: "rgba(255,255,255,0.92)", fontSize: 12.5, fontWeight: "600" },
});

/* -------------------------------------------------------------- funnel ---- */

export function ProgressFunnel({
  stats,
  conversions,
}: {
  stats: AffiliateStats | null | undefined;
  conversions: AffiliateConversion[];
}) {
  const { colors } = useTheme();
  const clicks = stats?.clicksTotal ?? 0;
  const live = conversions.filter(earns);
  const sales = live.length;
  const holding = live.filter((c) => c.status === "pending").length;
  const cleared = live.filter((c) => c.status === "approved" || c.status === "paid").length;
  const paid = live.filter((c) => c.status === "paid").length;
  const reversed = conversions.length - sales;

  const steps: { label: string; value: number; tone: Vivid; icon: string; rate?: string }[] = [
    { label: "Link clicks", value: clicks, tone: "blue", icon: "finger-print-outline" },
    {
      label: "Sales",
      value: sales,
      tone: "violet",
      icon: "cart-outline",
      rate: `${fmtPct(pct(sales, clicks))} of clicks bought`,
    },
    {
      label: "Holding",
      value: holding,
      tone: "amber",
      icon: "time-outline",
      rate: "inside the refund window",
    },
    {
      label: "Cleared",
      value: cleared,
      tone: "mint",
      icon: "checkmark-done-outline",
      rate: `${fmtPct(pct(cleared, sales))} of sales`,
    },
    {
      label: "Paid out",
      value: paid,
      tone: "coral",
      icon: "wallet-outline",
      rate: `${fmtPct(pct(paid, cleared))} of cleared`,
    },
  ];
  const max = Math.max(1, ...steps.map((x) => x.value));

  return (
    <Card>
      {steps.map((st) => (
        <FunnelRow key={st.label} {...st} max={max} />
      ))}
      <Text style={[f.foot, { color: colors.muted3 }]}>
        Counts are sales, not rupees.
        {reversed > 0 ? ` ${reversed} refunded sale${reversed === 1 ? "" : "s"} not counted.` : ""}
        {conversions.length >= LEDGER_CAP ? ` Based on your latest ${LEDGER_CAP} sales.` : ""}
      </Text>
    </Card>
  );
}

function FunnelRow({
  label,
  value,
  tone,
  icon,
  rate,
  max,
}: {
  label: string;
  value: number;
  tone: Vivid;
  icon: string;
  rate?: string;
  max: number;
}) {
  const { colors } = useTheme();
  const stops = useVivid(tone);
  const shown = useCountUp(value, 700);
  const w = Math.max(4, (value / max) * 100);
  return (
    <View style={f.row}>
      <GradientIcon name={icon as never} tone={tone} size={34} />
      <View style={{ flex: 1 }}>
        <View style={f.top}>
          <Text style={[f.label, { color: colors.text }]}>{label}</Text>
          <Text style={[f.value, { color: stops[0] }]}>{Math.round(shown).toLocaleString("en-IN")}</Text>
        </View>
        <View style={[f.track, { backgroundColor: colors.hairline }]}>
          <LinearGradient
            colors={stops}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[f.fill, { width: `${w}%` }]}
          />
        </View>
        {rate ? <Text style={[f.rate, { color: colors.muted }]}>{rate}</Text> : null}
      </View>
    </View>
  );
}

const f = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, alignItems: "center", marginBottom: 14 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  label: { fontSize: 13.5, fontWeight: "700" },
  value: { fontSize: 16, fontWeight: "800" },
  track: { height: 7, borderRadius: 4, marginTop: 6, overflow: "hidden" },
  fill: { height: 7, borderRadius: 4 },
  rate: { fontSize: 11.5, marginTop: 4 },
  foot: { fontSize: 11.5, lineHeight: 16 },
});

/* --------------------------------------------------------------- chart ---- */

type Range = "30d" | "6m";

export function EarningsChart({ conversions }: { conversions: AffiliateConversion[] }) {
  const { colors } = useTheme();
  const [range, setRange] = useState<Range>("30d");
  const [width, setWidth] = useState(0);
  const [c0, c1] = useVivid("mint");

  const buckets = useMemo(() => {
    const now = new Date();
    if (range === "30d") {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
      const out = Array.from({ length: 30 }, (_, i) => ({
        label: new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
        v: 0,
      }));
      for (const c of conversions) {
        if (!earns(c)) continue;
        const d = new Date(c.createdAt);
        const idx = Math.floor(
          (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / 86_400_000,
        );
        if (idx >= 0 && idx < 30) out[idx].v += c.commissionInr;
      }
      return out;
    }
    const out = Array.from({ length: 6 }, (_, i) => ({
      label: new Date(now.getFullYear(), now.getMonth() - 5 + i, 1),
      v: 0,
    }));
    for (const c of conversions) {
      if (!earns(c)) continue;
      const d = new Date(c.createdAt);
      const idx = (d.getFullYear() - out[0].label.getFullYear()) * 12 + d.getMonth() - out[0].label.getMonth();
      if (idx >= 0 && idx < 6) out[idx].v += c.commissionInr;
    }
    return out;
  }, [conversions, range]);

  const total = buckets.reduce((a, b) => a + b.v, 0);
  const max = Math.max(1, ...buckets.map((b) => b.v));
  const H = 120;
  const gap = range === "30d" ? 3 : 10;
  const bw = width > 0 ? (width - gap * (buckets.length - 1)) / buckets.length : 0;
  const best = buckets.reduce((m, b) => (b.v > m.v ? b : m), buckets[0]);

  const fmtLabel = (d: Date) =>
    range === "30d"
      ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
      : d.toLocaleDateString("en-IN", { month: "short" });

  return (
    <Card>
      <View style={c.head}>
        <View style={{ flex: 1 }}>
          <Text style={[c.k, { color: colors.muted }]}>
            {range === "30d" ? "Last 30 days" : "Last 6 months"}
          </Text>
          <Text style={[c.total, { color: colors.text }]}>{formatInr(total)}</Text>
        </View>
        <View style={[c.seg, { backgroundColor: colors.hairline }]}>
          {(["30d", "6m"] as Range[]).map((r) => (
            <Touchable
              key={r}
              haptics="selection"
              onPress={() => setRange(r)}
              accessibilityLabel={r === "30d" ? "Show last 30 days" : "Show last 6 months"}
              style={[c.segBtn, range === r ? { backgroundColor: colors.card } : null]}
            >
              <Text style={[c.segText, { color: range === r ? colors.text : colors.muted }]}>
                {r === "30d" ? "30D" : "6M"}
              </Text>
            </Touchable>
          ))}
        </View>
      </View>

      <View style={{ height: H, marginTop: 14 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <Svg width={width} height={H}>
            <Defs>
              <SvgGradient id="bar" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c1} />
                <Stop offset="1" stopColor={c0} />
              </SvgGradient>
            </Defs>
            {buckets.map((b, i) => {
              const bh = b.v > 0 ? Math.max(4, (b.v / max) * (H - 4)) : 3;
              return (
                <Rect
                  key={i}
                  x={i * (bw + gap)}
                  y={H - bh}
                  width={Math.max(1, bw)}
                  height={bh}
                  rx={Math.min(4, bw / 2)}
                  fill={b.v > 0 ? "url(#bar)" : alpha(colors.muted, 0.18)}
                />
              );
            })}
          </Svg>
        ) : null}
      </View>
      <View style={c.axis}>
        <Text style={[c.axisText, { color: colors.muted3 }]}>{fmtLabel(buckets[0].label)}</Text>
        <Text style={[c.axisText, { color: colors.muted3 }]}>
          {fmtLabel(buckets[buckets.length - 1].label)}
        </Text>
      </View>
      <Text style={[c.foot, { color: colors.muted }]}>
        {total > 0
          ? `Best ${range === "30d" ? "day" : "month"}: ${fmtLabel(best.label)} · ${formatInr(best.v)}. Credit is dated by sale; refunds excluded.`
          : "No credit in this window yet. Each sale through your links lands here on the day it happens."}
      </Text>
    </Card>
  );
}

const c = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  k: { fontSize: 11, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  total: { fontSize: 22, fontWeight: "800", marginTop: 2 },
  seg: { flexDirection: "row", borderRadius: 999, padding: 3 },
  segBtn: { minWidth: 48, minHeight: 34, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segText: { fontSize: 12.5, fontWeight: "800" },
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  axisText: { fontSize: 10.5, fontWeight: "600" },
  foot: { fontSize: 12, lineHeight: 17, marginTop: 10 },
});

/* ------------------------------------------------- payout + milestones ---- */

export function NextPayoutCard({
  balances,
  conversions,
}: {
  balances: AffiliateBalances;
  conversions: AffiliateConversion[];
}) {
  const { colors } = useTheme();
  const [m0] = useVivid("mint");
  const [a0] = useVivid("amber");

  /* Pending credits grouped by the day their hold ends. */
  const upcoming = useMemo(() => {
    const map = new Map<string, { at: string; amount: number; n: number }>();
    for (const cv of conversions) {
      if (cv.status !== "pending" || !cv.matureAt) continue;
      const day = cv.matureAt.slice(0, 10);
      const cur = map.get(day) ?? { at: cv.matureAt, amount: 0, n: 0 };
      cur.amount += cv.commissionInr;
      cur.n += 1;
      map.set(day, cur);
    }
    return [...map.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 4);
  }, [conversions]);

  const available = balances.availableInr;
  const toMin = Math.max(0, AFFILIATE_MIN_PAYOUT_INR - available);
  const progress = Math.min(1, available / AFFILIATE_MIN_PAYOUT_INR);

  return (
    <Card>
      <View style={p.head}>
        <GradientIcon name="calendar-outline" tone="amber" size={34} />
        <View style={{ flex: 1 }}>
          <Text style={[p.title, { color: colors.text }]}>Next payout</Text>
          <Text style={[p.sub, { color: colors.muted }]}>
            {toMin === 0
              ? `${formatInr(available)} is ready to draw now.`
              : `${formatInr(toMin)} more cleared credit unlocks a payout (minimum ${formatInr(AFFILIATE_MIN_PAYOUT_INR)}).`}
          </Text>
        </View>
      </View>
      <Bar progress={progress} color={toMin === 0 ? m0 : a0} />
      {upcoming.length ? (
        <View style={{ marginTop: 12 }}>
          <Text style={[p.k, { color: colors.muted }]}>Clearing soon</Text>
          {upcoming.map((u) => (
            <View key={u.at} style={[p.row, { borderTopColor: colors.hairline }]}>
              <AppIcon name="time-outline" size={14} color={colors.muted} />
              <Text style={[p.rowDay, { color: colors.text }]}>{dayLabel(u.at)}</Text>
              <Text style={[p.rowN, { color: colors.muted }]}>
                {u.n} sale{u.n === 1 ? "" : "s"}
              </Text>
              <Text style={[p.rowAmt, { color: m0 }]}>+{formatInr(u.amount)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

export function MilestoneCard({ balances }: { balances: AffiliateBalances }) {
  const { colors } = useTheme();
  const [v0] = useVivid("violet");
  const lifetime = balances.approvedInr + balances.pendingInr + balances.paidInr;
  const next = MILESTONES.find((m) => m > lifetime) ?? null;
  const prevIdx = next ? MILESTONES.indexOf(next) - 1 : MILESTONES.length - 1;
  const prev = prevIdx >= 0 ? MILESTONES[prevIdx] : 0;
  const progress = next ? (lifetime - prev) / (next - prev) : 1;
  const passed = MILESTONES.filter((m) => m <= lifetime).length;

  return (
    <Card>
      <View style={p.head}>
        <GradientIcon name="flag-outline" tone="violet" size={34} />
        <View style={{ flex: 1 }}>
          <Text style={[p.title, { color: colors.text }]}>
            {next ? `Next milestone: ${formatInr(next)}` : "Every milestone passed"}
          </Text>
          <Text style={[p.sub, { color: colors.muted }]}>
            {next
              ? `${formatInr(next - lifetime)} to go · ${passed} of ${MILESTONES.length} reached`
              : `${formatInr(lifetime)} earned in total.`}
          </Text>
        </View>
      </View>
      <Bar progress={progress} color={v0} />
      <Text style={[p.note, { color: colors.muted3 }]}>
        Milestones are round-number goals for your total earnings — they are not reward tiers.
      </Text>
    </Card>
  );
}

function Bar({ progress, color }: { progress: number; color: string }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const target = Math.max(0, Math.min(1, progress));
  const [w, setW] = useState(reduce ? target : 0);
  useEffect(() => {
    if (reduce) {
      setW(target);
      return;
    }
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / 800);
      setW(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce]);
  return (
    <View style={[p.track, { backgroundColor: colors.hairline }]}>
      <View style={[p.fill, { width: `${w * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

const p = StyleSheet.create({
  head: { flexDirection: "row", gap: 12, alignItems: "center" },
  title: { fontSize: 15, fontWeight: "800" },
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  track: { height: 9, borderRadius: 5, marginTop: 14, overflow: "hidden" },
  fill: { height: 9, borderRadius: 5 },
  k: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowDay: { flex: 1, fontSize: 13, fontWeight: "700" },
  rowN: { fontSize: 12 },
  rowAmt: { fontSize: 13.5, fontWeight: "800", minWidth: 70, textAlign: "right" },
  note: { fontSize: 11, marginTop: 10 },
});

/* -------------------------------------------------- per-offer ------------ */

export function OfferPerformance({
  offers,
  conversions,
  clicksByOffer,
}: {
  offers: OfferWithStanding[];
  conversions: AffiliateConversion[];
  clicksByOffer?: Record<string, number>;
}) {
  const { colors } = useTheme();
  const [m0] = useVivid("mint");

  const rows = useMemo(() => {
    const map = new Map<string, { id: string; title: string; sales: number; earned: number; clicks: number }>();
    const titleOf = (id: string) => offers.find((o) => o.id === id)?.title;
    for (const cv of conversions) {
      if (!earns(cv) || !cv.offerId) continue;
      const r = map.get(cv.offerId) ?? {
        id: cv.offerId,
        title: titleOf(cv.offerId) ?? cv.offerTitle ?? "Offer",
        sales: 0,
        earned: 0,
        clicks: clicksByOffer?.[cv.offerId] ?? 0,
      };
      r.sales += 1;
      r.earned += cv.commissionInr;
      map.set(cv.offerId, r);
    }
    /* Offers with clicks but no sale yet still belong on the board. */
    for (const [id, n] of Object.entries(clicksByOffer ?? {})) {
      if (map.has(id) || !n) continue;
      const t = titleOf(id);
      if (t) map.set(id, { id, title: t, sales: 0, earned: 0, clicks: n });
    }
    return [...map.values()].sort((a, b) => b.earned - a.earned || b.clicks - a.clicks);
  }, [offers, conversions, clicksByOffer]);

  if (!rows.length) return null;
  const top = Math.max(1, rows[0].earned);

  return (
    <Card>
      {rows.map((r, i) => (
        <View
          key={r.id}
          style={[o.row, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline } : null]}
        >
          <View style={o.top}>
            <Text style={[o.rank, { color: colors.muted3 }]}>{i + 1}</Text>
            <Text style={[o.title, { color: colors.text }]} numberOfLines={1}>
              {r.title}
            </Text>
            <Text style={[o.earned, { color: m0 }]}>{formatInr(r.earned)}</Text>
          </View>
          <View style={[o.track, { backgroundColor: colors.hairline }]}>
            <View style={[o.fill, { width: `${Math.max(2, (r.earned / top) * 100)}%`, backgroundColor: m0 }]} />
          </View>
          <Text style={[o.meta, { color: colors.muted }]}>
            {r.clicks.toLocaleString("en-IN")} clicks · {r.sales} sale{r.sales === 1 ? "" : "s"}
            {r.clicks > 0 ? ` · ${fmtPct(pct(r.sales, r.clicks))} converted` : ""}
            {r.sales > 0 ? ` · ${formatInr(Math.round(r.earned / r.sales))} per sale` : ""}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const o = StyleSheet.create({
  row: { paddingVertical: 11 },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  rank: { width: 16, fontSize: 13, fontWeight: "800" },
  title: { flex: 1, fontSize: 14, fontWeight: "700" },
  earned: { fontSize: 14.5, fontWeight: "800" },
  track: { height: 5, borderRadius: 3, marginTop: 8, marginLeft: 26, overflow: "hidden" },
  fill: { height: 5, borderRadius: 3 },
  meta: { fontSize: 11.5, marginTop: 5, marginLeft: 26 },
});

/* ------------------------------------------------------------ the tab ---- */

/** Everything above the ledger on the Earnings tab, in reading order. */
export function ProgressTracker(props: {
  balances: AffiliateBalances;
  conversions: AffiliateConversion[];
  offers: OfferWithStanding[];
  stats: AffiliateStats | null | undefined;
}) {
  const { balances, conversions, offers, stats } = props;
  return (
    <>
      <EarningsHero balances={balances} conversions={conversions} offers={offers} />
      <View style={{ height: 12 }} />
      <NextPayoutCard balances={balances} conversions={conversions} />
      <View style={{ height: 12 }} />
      <MilestoneCard balances={balances} />
      <View style={{ height: 20 }} />
      <SectionHead title="Earnings over time" />
      <EarningsChart conversions={conversions} />
      <View style={{ height: 20 }} />
      <SectionHead title="Your funnel" hint="From a click on your link to money in your bank." />
      <ProgressFunnel stats={stats} conversions={conversions} />
      {conversions.length || Object.keys(stats?.byOffer ?? {}).length ? (
        <>
          <View style={{ height: 20 }} />
          <SectionHead title="What earns most" hint="Your offers ranked by what they have paid you." />
          <OfferPerformance offers={offers} conversions={conversions} clicksByOffer={stats?.byOffer} />
        </>
      ) : null}
    </>
  );
}
