/**
 * "You have free Max until 14 Aug."
 *
 * The Expo half of the platform-wide giveaway banner. Same two decisions as the
 * web one (src/components/billing/free-access-banner.tsx):
 *
 *  · It renders off `access.source === "promo"`, not off the campaign setting.
 *    A member already paying for Max during a Max giveaway is receiving nothing
 *    and must not be told otherwise — the server decides who it applies to.
 *  · Dismissal is keyed on plan + end date, so it means "read this one" rather
 *    than "never mention a giveaway again".
 *
 * Lives in the feed header rather than pinned above the navigator: a strip
 * outside the Stack would push every screen down and eat into the edge-to-edge
 * status bar the app is built around.
 */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Touchable } from "@/components/ui/press";
import { useEntitlements } from "@/lib/entitlements";
import { freeAccessEndsLabel, freeAccessPlanLabel, useFreeAccess } from "@/lib/free-access";
import { alpha } from "@/lib/color";
import { sheet } from "@/lib/sheet";
import { storage } from "@/lib/storage";
import { colors } from "@/lib/theme";
import { useSession } from "@/providers/session-provider";

const DISMISS_KEY = "ub.free-access.dismissed";

export function FreeAccessBanner() {
  const { session } = useSession();
  const { config, live } = useFreeAccess();
  const { access, loading } = useEntitlements(session?.user?.id ?? null);
  const [dismissed, setDismissed] = useState<string | null>(() =>
    storage.getString(DISMISS_KEY),
  );

  const campaign = `${config.planKey}:${config.expiresAt ?? "open"}`;

  // A new campaign un-dismisses itself; the stored value only ever silences the
  // exact plan + end date it was tapped on.
  useEffect(() => {
    if (dismissed && dismissed !== campaign) setDismissed(null);
  }, [campaign, dismissed]);

  if (loading || !live || access.source !== "promo" || dismissed === campaign) return null;

  const plan = freeAccessPlanLabel(config.planKey);
  const ends = freeAccessEndsLabel(config.expiresAt);

  return (
    <View style={s.wrap}>
      <Touchable
        onPress={() => router.push("/settings?tab=billing" as never)}
        style={s.row}
        scaleTo={0.99}
        accessibilityLabel={`You have ${plan} free${ends ? ` until ${ends}` : ""}. See your plan.`}
      >
        <View style={s.icon}>
          <Ionicons name="sparkles" size={13} color={colors.blue} />
        </View>
        <View style={s.text}>
          <Text style={s.title} numberOfLines={1}>
            {plan} is free for everyone{ends ? ` until ${ends}` : ""}
          </Text>
          <Text style={s.sub} numberOfLines={1}>
            {config.note ?? "Enjoy the higher limits — nothing to pay, nothing to cancel."}
          </Text>
        </View>
      </Touchable>
      <Touchable
        onPress={() => {
          setDismissed(campaign);
          storage.setString(DISMISS_KEY, campaign);
        }}
        hitSlop={10}
        style={s.close}
        accessibilityLabel="Dismiss"
      >
        <Ionicons name="close" size={15} color={colors.muted3} />
      </Touchable>
    </View>
  );
}

const s = sheet({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(colors.blue, 0.12),
  },
  text: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 13, fontWeight: "800", letterSpacing: -0.2 },
  sub: { color: colors.muted, fontSize: 12, fontWeight: "500", marginTop: 1 },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
});
