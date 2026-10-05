/* ---------------------------------------------------------------------------
   Feed personalized rails — mobile mirror of the web feed modules:
     • SuppliersRail  → "Businesses to know" (verified businesses near you)
     • PeopleRail     → "People to know"     (suggested profiles + connect)

   Both are self-contained (own data fetch) and gated by admin feature flags
   (features.suppliersRail / features.peopleRail) at the call site in home.tsx.
--------------------------------------------------------------------------- */

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import { AppIcon, Package, UserPlus, Check } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import {
  businessPathSlug,
  fetchDirectoryBusinesses,
  type DirectoryBusiness,
} from "@/lib/businesses";
import {
  fetchSuggestedPeople,
  profilePath,
  requestConnectionRemote,
  type SuggestedPerson,
} from "@/lib/profiles";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

function RailShell({
  icon,
  title,
  sub,
  onSeeAll,
  children,
}: {
  icon: string;
  title: string;
  sub: string;
  onSeeAll: () => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.headLeft}>
          <View style={s.headIcon}>
            <AppIcon name={icon} size={17} color={colors.blue} weight="filled" strokeWidth={2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.sub}>{sub}</Text>
          </View>
        </View>
        <Touchable hitSlop={8} onPress={onSeeAll}>
          <View style={s.seeAllPill}>
            <Text style={s.seeAll}>See all</Text>
          </View>
        </Touchable>
      </View>
      {children}
    </View>
  );
}

/* ─────────────────────── Businesses to know ─────────────────────── */

/**
 * Was "Suppliers for you", a rail of marketplace products.
 *
 * The products are gone, so the rail shows the businesses themselves — the
 * same directory rows the Explore pane ranks, which is what a member can
 * actually act on now: open the page, see the catalogue, get in touch.
 */
export function SuppliersRail() {
  const s = useStyles();
  const [businesses, setBusinesses] = useState<DirectoryBusiness[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchDirectoryBusinesses()
      .then((rows) => {
        if (alive) setBusinesses(rows.filter((b) => !b.isOwn).slice(0, 4));
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  if (!loaded || businesses.length === 0) return null;

  return (
    <RailShell
      icon="business-outline"
      title="Businesses to know"
      sub="On Uniklife near you"
      onSeeAll={() => router.push("/directory" as never)}
    >
      <View style={s.grid}>
        {businesses.map((b) => (
          <Touchable
            key={b.id}
            style={s.productCard}
            onPress={() => router.push(`/business/${businessPathSlug(b)}` as never)}
            accessibilityLabel={b.name}
          >
            <View style={s.productImageWrap}>
              {b.logoUrl ? (
                <Image source={{ uri: b.logoUrl }} style={s.productImage} contentFit="cover" />
              ) : (
                <View style={[s.productImage, s.productImageFallback]}>
                  <Package size={26} color="#94A3B8" strokeWidth={1.8} />
                </View>
              )}
            </View>
            <View style={s.productBody}>
              <Text style={s.productTitle} numberOfLines={2}>
                {b.name}
              </Text>
              <Text style={s.productSeller} numberOfLines={1}>
                {[b.category, b.city].filter(Boolean).join(" · ") || "Business"}
              </Text>
            </View>
          </Touchable>
        ))}
      </View>
    </RailShell>
  );
}

/* ───────────────────────── People to know ───────────────────────── */

export function PeopleRail() {
  const { colors } = useTheme();
  const s = useStyles();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<Record<string, "loading" | "requested">>({});

  useEffect(() => {
    let alive = true;
    void fetchSuggestedPeople(5)
      .then((rows) => {
        if (alive) setPeople(rows.slice(0, 3));
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  async function connect(person: SuggestedPerson) {
    if (!myId) {
      router.push("/(auth)/login" as never);
      return;
    }
    setPending((m) => ({ ...m, [person.id]: "loading" }));
    const res = await requestConnectionRemote(myId, person.id);
    if (res.error) {
      setPending((m) => {
        const next = { ...m };
        delete next[person.id];
        return next;
      });
      toastError("Couldn't connect", res.error);
      return;
    }
    setPending((m) => ({ ...m, [person.id]: "requested" }));
    toastSuccess(res.state === "connected" ? "Connected" : "Request sent", person.name);
  }

  if (!loaded || people.length === 0) return null;

  return (
    <RailShell
      icon="people-outline"
      title="People to know"
      sub="Grow your trusted network"
      /* The directory, not the old Explore tab — "see all people" should open
         the list of people, not the hub you would have to pick it from. */
      onSeeAll={() => router.push("/directory" as never)}
    >
      <View style={{ gap: 12 }}>
        {people.map((p) => {
          const state = pending[p.id];
          const meta = [p.role, p.company, p.city].filter(Boolean).join(" · ");
          return (
            <View key={p.id} style={s.personRow}>
              <Touchable
                style={s.personLeft}
                onPress={() =>
                  router.push(
                    profilePath({ id: p.id, handle: p.handle, selfId: myId }) as never,
                  )
                }
              >
                <Avatar name={p.name} uri={p.avatarUrl} size={44} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={s.personNameRow}>
                    <Text style={s.personName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    {p.verified ? (
                      <VerifiedBadge size={13} />
                    ) : null}
                  </View>
                  {meta ? (
                    <Text style={s.personMeta} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                </View>
              </Touchable>
              <Touchable
                onPress={() => void connect(p)}
                disabled={state === "loading" || state === "requested"}
                style={[
                  s.connectBtn,
                  state === "requested" && s.connectBtnDone,
                  { borderColor: colors.blue },
                ]}
              >
                {state === "requested" ? (
                  <Check size={14} color={colors.muted} strokeWidth={2.4} />
                ) : (
                  <UserPlus size={14} color={colors.blue} strokeWidth={2} />
                )}
                <Text
                  style={[
                    s.connectText,
                    { color: state === "requested" ? colors.muted : colors.blue },
                  ]}
                >
                  {state === "requested" ? "Sent" : state === "loading" ? "…" : "Connect"}
                </Text>
              </Touchable>
            </View>
          );
        })}
      </View>
    </RailShell>
  );
}

const useStyles = createThemedStyles((colors) => ({
  card: {
    padding: 14,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  headLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  headIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.softBlue,
  },
  seeAllPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.softBlue,
  },
  title: { color: colors.text, fontSize: 15, fontWeight: "800", letterSpacing: -0.3 },
  sub: { color: colors.muted, fontSize: 11, marginTop: 2, fontWeight: "500" },
  seeAll: { color: colors.blue, fontSize: 12, fontWeight: "800" },

  /* Suppliers grid */
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  productCard: {
    width: "47.5%",
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  productImageWrap: { width: "100%", aspectRatio: 1.35, backgroundColor: colors.bg },
  productImage: { width: "100%", height: "100%" },
  productImageFallback: { alignItems: "center", justifyContent: "center" },
  productBody: { padding: 9, gap: 3 },
  productTitle: { color: colors.text, fontSize: 12, fontWeight: "700", lineHeight: 16 },
  productPrice: { color: colors.text, fontSize: 14, fontWeight: "800", marginTop: 1 },
  productUnit: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  productSeller: { color: colors.muted, fontSize: 11, fontWeight: "500" },

  /* People rows */
  personRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  personLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  personNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  personName: { color: colors.text, fontSize: 14, fontWeight: "800", flexShrink: 1 },
  personMeta: { color: colors.muted, fontSize: 12, marginTop: 1, fontWeight: "500" },
  connectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  connectBtnDone: { borderColor: colors.border },
  connectText: { fontSize: 12, fontWeight: "800" },
}));
