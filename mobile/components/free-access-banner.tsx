/**
 * "You have free Max until 14 Aug."
 *
 * The Expo half of the platform-wide giveaway banner. Same two decisions as the
 * web one (src/components/billing/free-access-banner.tsx):
 *
 *  · It renders off `access.source === "promo"`, not off the campaign setting.
 *    A member already paying for Max during a Max giveaway is receiving nothing
 *    and must not be told otherwise — the server decides who it applies to.
 *  · Dismissal is permanent and account-wide — see the note above DISMISS_FLAG.
 *
 * Lives in the feed header rather than pinned above the navigator: a strip
 * outside the Stack would push every screen down and eat into the edge-to-edge
 * status bar the app is built around.
 */

import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Touchable } from "@/components/ui/press";
import { Sparkles, X } from "@/components/ui/app-icon";
import { useEntitlements } from "@/lib/entitlements";
import { freeAccessEndsLabel, freeAccessPlanLabel, useFreeAccess } from "@/lib/free-access";
import { alpha } from "@/lib/color";
import { storage } from "@/lib/storage";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { hasUserFlag, setUserFlag } from "@/lib/user-flags";

/**
 * Dismissal is permanent and account-wide — the owner's explicit contract.
 * The old key was campaign-scoped device storage, so a new giveaway (or an
 * extended end date) resurrected the banner and dismissing on this phone did
 * nothing for the member's other devices. One X now writes a `user_flags` row;
 * every device honours it, and no future campaign brings the strip back.
 */
const DISMISS_FLAG = "free_access_banner_dismissed";
const LEGACY_KEY = "ub.free-access.dismissed";

/**
 * Dismissal is shared by every mounted banner, not held per instance.
 *
 * Home keeps both of its panes mounted at once (Explore and the feed), so this
 * strip exists twice over. While `dismissed` was local state, pressing X on the
 * copy in Explore left the copy in the feed untouched — and switching panes
 * brought the banner the member had just dismissed straight back. The flag is
 * already account-wide and permanent on the server; this makes the live UI agree
 * with it without waiting for a relaunch.
 */
let sharedDismissed: boolean | null = null;
const dismissListeners = new Set<(v: boolean) => void>();

function publishDismissed(value: boolean): void {
  sharedDismissed = value;
  for (const notify of dismissListeners) notify(value);
}

export function FreeAccessBanner() {
  const { colors } = useTheme();
  const s = useStyles();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const { config, live } = useFreeAccess();
  const { access, loading } = useEntitlements(userId);
  // Hidden until proven wanted — and a banner mounting later (a pane switch, a
  // re-render) starts from the answer the others already have.
  const [dismissed, setDismissed] = useState(() => sharedDismissed ?? true);

  useEffect(() => {
    dismissListeners.add(setDismissed);
    return () => {
      dismissListeners.delete(setDismissed);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      // Anyone who dismissed under the old per-campaign rules already said
      // "enough" — migrate that up to the account flag, once.
      if (storage.getString(LEGACY_KEY)) {
        storage.remove(LEGACY_KEY);
        await setUserFlag(userId, DISMISS_FLAG);
        if (alive) publishDismissed(true); // stays hidden
        return;
      }
      const has = await hasUserFlag(userId, DISMISS_FLAG);
      if (alive) publishDismissed(has);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  if (loading || !live || access.source !== "promo" || dismissed) return null;

  const plan = freeAccessPlanLabel(config.planKey);
  const ends = freeAccessEndsLabel(config.expiresAt);

  return (
    <View style={s.wrap}>
      <View
        style={s.row}
        accessibilityLabel={`You have ${plan} free${ends ? ` until ${ends}` : ""}.`}
      >
        <View style={s.icon}>
          <Sparkles size={13} color={colors.blue} strokeWidth={2.4} />
        </View>
        <View style={s.text}>
          <Text style={s.title} numberOfLines={1}>
            {plan} is free for everyone{ends ? ` until ${ends}` : ""}
          </Text>
          <Text style={s.sub} numberOfLines={1}>
            {config.note ?? "Enjoy the higher limits — nothing to pay, nothing to cancel."}
          </Text>
        </View>
      </View>
      <Touchable
        onPress={() => {
          publishDismissed(true);
          void setUserFlag(userId, DISMISS_FLAG);
        }}
        hitSlop={10}
        style={s.close}
        accessibilityLabel="Dismiss"
      >
        <X size={15} color={colors.muted3} strokeWidth={2.2} />
      </Touchable>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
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
}));
