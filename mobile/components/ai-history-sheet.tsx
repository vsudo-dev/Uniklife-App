/**
 * Unik AI history — native, as a left drawer (ChatGPT/Claude-style) with search.
 *
 * The web keeps history in a rail beside the conversation; a phone has no room
 * for a second column, so it becomes a sheet you pull up. Same content and the
 * same rules: grouped by day, rename and delete per row, and the 30-day
 * retention stated where somebody can see it.
 *
 * Nothing is fetched until this opens. That is the point of it being a sheet.
 */
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Dimensions, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { SlideInLeft } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MoreHorizontal, Plus, Search, X } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { chooseDialog, confirmDialog, promptDialog } from "@/components/ui/confirm-dialog";
import {
  AI_HISTORY_DAYS,
  deleteAiThread,
  historyBucket,
  listAiThreads,
  renameAiThread,
  type AiThread,
} from "@/lib/ai-history";
import { toastError, toastSuccess } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function AiHistorySheet({
  visible,
  activeThreadId,
  onClose,
  onOpenThread,
  onNewChat,
}: {
  visible: boolean;
  activeThreadId: string | null;
  onClose: () => void;
  /** Second argument is the persona the chat was held with, if any. */
  onOpenThread: (id: string, agent: string | null) => void;
  onNewChat: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [threads, setThreads] = useState<AiThread[] | null>(null);
  const [q, setQ] = useState("");
  /* Android draws the Modal edge-to-edge (status + nav bar translucent), so
     the frame is the whole screen; iOS windows already are. */
  const frameH = Dimensions.get(Platform.OS === "android" ? "screen" : "window").height;

  useEffect(() => {
    if (!visible) return;
    setQ("");
    let alive = true;
    void listAiThreads().then((rows) => {
      if (alive) setThreads(rows);
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const groups = useMemo(() => {
    const map = new Map<string, AiThread[]>();
    const needle = q.trim().toLowerCase();
    for (const t of threads ?? []) {
      if (needle && !t.title.toLowerCase().includes(needle)) continue;
      const k = historyBucket(t.createdAt);
      const arr = map.get(k);
      if (arr) arr.push(t);
      else map.set(k, [t]);
    }
    const order = ["Today", "Yesterday", "Previous 7 days", "Previous 30 days"];
    return order.filter((k) => map.has(k)).map((k) => ({ label: k, items: map.get(k)! }));
  }, [threads, q]);

  function confirmDelete(t: AiThread) {
    void confirmDialog({
      title: "Delete this conversation?",
      message: "It is removed straight away and can't be undone.",
      confirmLabel: "Delete",
      tone: "destructive",
      icon: "trash-outline",
    }).then((yes) => {
      if (!yes) return;
      void deleteAiThread(t.id).then((ok) => {
        if (!ok) return toastError("Could not delete that conversation");
        setThreads((rows) => (rows ? rows.filter((r) => r.id !== t.id) : rows));
        toastSuccess("Conversation deleted");
      });
    });
  }

  /** Long-press or the ⋯ button: one compact menu instead of icons on every row. */
  function openActions(t: AiThread) {
    void chooseDialog<"rename" | "delete" | null>({
      title: t.title,
      actions: [
        { label: "Rename", value: "rename" },
        { label: "Delete", value: "delete", tone: "destructive" },
        { label: "Cancel", value: null, tone: "cancel" },
      ],
    }).then((choice) => {
      if (choice === "rename") promptRename(t);
      else if (choice === "delete") confirmDelete(t);
    });
  }

  function promptRename(t: AiThread) {
    void promptDialog({
      title: "Rename conversation",
      defaultValue: t.title,
      placeholder: "Conversation name",
      confirmLabel: "Rename",
      maxLength: 120,
    }).then((next) => {
      if (next === null || !next.trim() || next.trim() === t.title) return;
      void renameAiThread(t.id, next).then((ok) => {
        if (!ok) return toastError("Could not rename that conversation");
        setThreads((rows) =>
          rows ? rows.map((r) => (r.id === t.id ? { ...r, title: next.trim() } : r)) : rows,
        );
      });
    });
  }

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      {/* Explicit screen-sized frame: inside an edge-to-edge Modal a flex/absolute
          layout measured during the slide-in could settle short of the bottom
          on Android, leaving the page (and its composer) showing underneath. */}
      <View style={[s.root, { height: frameH }]}>
        <Pressable
          style={[StyleSheet.absoluteFill, s.backdrop]}
          onPress={onClose}
          accessibilityLabel="Close chats"
        />
        <Animated.View
          entering={SlideInLeft.duration(240)}
          style={[
            s.drawer,
            {
              height: frameH,
              paddingTop: insets.top + 8,
              paddingBottom: Math.max(insets.bottom, 12) + 8,
            },
          ]}
        >
          <View style={s.head}>
            <Text style={s.title}>Chats</Text>
            <Touchable onPress={onClose} hitSlop={8} style={s.iconBtn} accessibilityLabel="Close">
              <X size={18} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          </View>

          <View style={s.search}>
            <Search size={15} color={colors.muted3} strokeWidth={2.2} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search chats"
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
              returnKeyType="search"
            />
          </View>

          <Touchable
            style={s.newBtn}
            onPress={() => {
              onNewChat();
              onClose();
            }}
            accessibilityRole="button"
          >
            <Plus size={16} color={colors.text} strokeWidth={2.3} />
            <Text style={s.newText}>New chat</Text>
          </Touchable>

          <ScrollView style={s.list} contentContainerStyle={s.listInner} keyboardShouldPersistTaps="handled">
            {threads === null ? (
              <View style={s.loading}>
                <ActivityIndicator color={colors.muted} />
              </View>
            ) : threads.length === 0 ? (
              <Text style={s.empty}>
                No conversations yet. Ask something and it will be saved here.
              </Text>
            ) : groups.length === 0 ? (
              <Text style={s.empty}>No chats match “{q.trim()}”.</Text>
            ) : (
              groups.map((g) => (
                <View key={g.label} style={s.group}>
                  <Text style={s.groupLabel}>{g.label}</Text>
                  {g.items.map((t) => {
                    const active = t.id === activeThreadId;
                    return (
                      <View key={t.id} style={[s.row, active && { backgroundColor: colors.blueSoft }]}>
                        <Touchable
                          style={s.rowMain}
                          onPress={() => {
                            onOpenThread(t.id, t.agent);
                            onClose();
                          }}
                          onLongPress={() => openActions(t)}
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${t.title}`}
                        >
                          <Text
                            style={[s.rowTitle, active && { color: colors.text, fontWeight: "700" }]}
                            numberOfLines={1}
                          >
                            {t.title}
                          </Text>
                        </Touchable>
                        <Touchable
                          style={s.iconBtn}
                          hitSlop={6}
                          onPress={() => openActions(t)}
                          accessibilityLabel="Chat options"
                        >
                          <MoreHorizontal size={16} color={colors.muted3} strokeWidth={2} />
                        </Touchable>
                      </View>
                    );
                  })}
                </View>
              ))
            )}
          </ScrollView>

          <Text style={s.retention}>
            Chats are kept for {AI_HISTORY_DAYS} days, then deleted automatically.
          </Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { width: "100%" },
  backdrop: { backgroundColor: colors.overlay },
  drawer: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "86%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    paddingHorizontal: 12,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.4 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card2,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 12,
    marginTop: 6,
    borderRadius: 12,
  },
  newText: { fontSize: 14.5, fontWeight: "700", color: colors.text },
  list: { flex: 1 },
  listInner: { paddingBottom: 6 },
  loading: { paddingVertical: 28, alignItems: "center" },
  empty: { color: colors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 18, paddingHorizontal: 8 },
  group: { marginTop: 10 },
  groupLabel: {
    color: colors.muted3,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
    paddingHorizontal: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingRight: 2,
  },
  rowMain: { flex: 1, paddingVertical: 11, paddingHorizontal: 10, minWidth: 0 },
  rowTitle: { color: colors.muted, fontSize: 14, fontWeight: "500" },
  iconBtn: { padding: 7, borderRadius: 9 },
  retention: {
    color: colors.muted3,
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
    marginTop: 8,
  },
}));
