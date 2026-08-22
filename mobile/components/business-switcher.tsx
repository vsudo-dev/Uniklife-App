/**
 * Switch active business — web BusinessSwitcher (mobile sheet).
 */
import { useCallback, useEffect, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import {
  ChevronDown,
  Building2,
  X,
  CheckCircle2,
  ChevronRight,
  Plus,
} from "@/components/ui/app-icon";
import Settings2 from "reicon-react-native/icons/Settings2";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import {
  getActiveBusinessId,
  listMyBusinesses,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useMyPlanLabel } from "@/lib/tier-tag";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Props = {
  /** Stay on current screen after switch (don't open workspace). */
  stayOnManage?: boolean;
  /** Compact trigger (icon-only). */
  compact?: boolean;
  /** Called after a successful switch. */
  onSwitched?: (b: MyBusiness) => void;
};

export function BusinessSwitcher({
  stayOnManage = false,
  compact = false,
  onSwitched,
}: Props) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();

  const [open, setOpen] = useState(false);
  const [list, setList] = useState<MyBusiness[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!myId) {
      setList([]);
      setLoading(false);
      return;
    }
    const [biz, stored] = await Promise.all([
      listMyBusinesses(myId),
      getActiveBusinessId(myId),
    ]);
    setList(biz);
    const pick =
      stored && biz.some((b) => b.id === stored) ? stored : biz[0]?.id ?? null;
    setActiveId(pick);
    setLoading(false);
  }, [myId]);

  useEffect(() => {
    void load();
  }, [load]);

  const current = list.find((b) => b.id === activeId) ?? list[0] ?? null;

  async function switchTo(b: MyBusiness) {
    setBusyId(b.id);
    setActiveId(b.id);
    await setActiveBusinessId(b.id, myId);
    setBusyId(null);
    setOpen(false);
    onSwitched?.(b);
    if (!stayOnManage) {
      router.push(`/businesses/${encodeURIComponent(b.slug || b.id)}/workspace` as never);
    }
  }

  if (!myId) return null;

  return (
    <>
      <Touchable
        onPress={() => setOpen(true)}
        style={[s.trigger, compact && s.triggerCompact]}
        accessibilityRole="button"
        accessibilityLabel="Switch business"
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors.blue} />
        ) : current ? (
          <>
            <Avatar
              name={current.name}
              uri={current.logoUrl || undefined}
              size={compact ? 28 : 32}
            />
            {!compact ? (
              <View style={s.triggerMeta}>
                <Text style={s.triggerName} numberOfLines={1}>
                  {current.name}
                </Text>
                <Text style={s.triggerSub} numberOfLines={1}>
                  {roleLabel(current.role)}
                  {planText ? ` · ${planText}` : ""}
                </Text>
              </View>
            ) : null}
            <ChevronDown size={16} color={colors.muted} strokeWidth={2.4} />
          </>
        ) : (
          <>
            <View style={s.emptyIcon}>
              <Building2 size={16} color={colors.muted} strokeWidth={2} />
            </View>
            {!compact ? (
              <Text style={s.triggerEmpty}>
                {list.length ? "Select business" : "No businesses yet"}
              </Text>
            ) : null}
            <ChevronDown size={16} color={colors.muted} strokeWidth={2.4} />
          </>
        )}
      </Touchable>

      <Modal visible={open} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <Pressable style={s.scrim} onPress={() => setOpen(false)} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Your businesses</Text>
            <Touchable onPress={() => setOpen(false)} hitSlop={10} style={s.closeBtn}>
              <X size={20} color={colors.muted} strokeWidth={2.4} />
            </Touchable>
          </View>

          <ScrollView contentInsetAdjustmentBehavior="automatic"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.list}
          >
            {list.length === 0 ? (
              <View style={s.empty}>
                <Building2 size={28} color={colors.muted3} strokeWidth={1.8} />
                <Text style={s.emptyTitle}>No businesses yet</Text>
                <Text style={s.emptyCopy}>
                  Create a business profile to open your workspace and catalogue.
                </Text>
              </View>
            ) : (
              list.map((b) => {
                const on = b.id === activeId;
                return (
                  <Touchable
                    key={b.id}
                    onPress={() => void switchTo(b)}
                    style={[s.row, on && s.rowOn]}
                  >
                    <Avatar name={b.name} uri={b.logoUrl || undefined} size={44} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.rowNameLine}>
                        <Text style={s.rowName} numberOfLines={1}>
                          {b.name}
                        </Text>
                        {b.verified || b.gst ? (
                          <VerifiedBadge size={13} />
                        ) : null}
                      </View>
                      <Text style={s.rowMeta} numberOfLines={1}>
                        {roleLabel(b.role)}
                        {b.city ? ` · ${b.city}` : ""}
                        {planText ? ` · ${planText}` : ""}
                      </Text>
                    </View>
                    {busyId === b.id ? (
                      <ActivityIndicator size="small" color={colors.blue} />
                    ) : on ? (
                      <CheckCircle2 size={22} color={colors.blue} strokeWidth={2.2} />
                    ) : (
                      <ChevronRight size={18} color={colors.muted3} strokeWidth={2.2} />
                    )}
                  </Touchable>
                );
              })
            )}
          </ScrollView>

          <View style={s.sheetActions}>
            <Touchable
              style={s.manageBtn}
              onPress={() => {
                setOpen(false);
                router.push("/businesses" as never);
              }}
            >
              <Settings2 size={16} color={colors.blue as string} weight="Outline" />
              <Text style={s.manageBtnText}>Manage businesses</Text>
            </Touchable>
            <Touchable
              style={s.createBtn}
              onPress={() => {
                setOpen(false);
                router.push("/businesses/new" as never);
              }}
            >
              <Plus size={18} color="#fff" strokeWidth={2.4} />
              <Text style={s.createBtnText}>New business</Text>
            </Touchable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = createThemedStyles((c) => ({
  trigger: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    boxShadow: shadow(0, 2, 8, "#000", 0.04),
  },
  triggerCompact: {
    paddingHorizontal: 8,
    minWidth: 52,
    justifyContent: "center" as const,
  },
  triggerMeta: { flex: 1, minWidth: 0 },
  triggerName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.25,
  },
  triggerSub: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },
  triggerEmpty: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.muted,
  },
  emptyIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
  },
  sheet: {
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "78%",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, -6, 20, "#000", 0.15),
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginTop: 10,
    marginBottom: 4,
  },
  sheetHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  list: { paddingHorizontal: 12, paddingBottom: 8, gap: 6 },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rowOn: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue + "55",
    boxShadow: shadow(0, 3, 10, c.blue, 0.12),
  },
  rowNameLine: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  rowName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  rowMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  empty: {
    alignItems: "center" as const,
    paddingVertical: 32,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    maxWidth: 260,
    lineHeight: 18,
  },
  sheetActions: {
    flexDirection: "row" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  manageBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: c.blueSoft,
  },
  manageBtnText: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.blue,
  },
  createBtn: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: c.blue,
  },
  createBtnText: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: "#fff",
  },
}));
