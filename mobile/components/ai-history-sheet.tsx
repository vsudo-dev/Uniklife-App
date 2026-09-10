/**
 * Unik AI history — native.
 *
 * The web keeps history in a rail beside the conversation; a phone has no room
 * for a second column, so it becomes a sheet you pull up. Same content and the
 * same rules: grouped by day, rename and delete per row, and the 30-day
 * retention stated where somebody can see it.
 *
 * Nothing is fetched until this opens. That is the point of it being a sheet.
 */
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Plus, MessageSquare, Pencil, Trash2 } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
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

  useEffect(() => {
    if (!visible) return;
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
    for (const t of threads ?? []) {
      const k = historyBucket(t.createdAt);
      const arr = map.get(k);
      if (arr) arr.push(t);
      else map.set(k, [t]);
    }
    const order = ["Today", "Yesterday", "Previous 7 days", "Previous 30 days"];
    return order.filter((k) => map.has(k)).map((k) => ({ label: k, items: map.get(k)! }));
  }, [threads]);

  function confirmDelete(t: AiThread) {
    Alert.alert("Delete this conversation?", "It is removed straight away and can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deleteAiThread(t.id).then((ok) => {
            if (!ok) return toastError("Could not delete that conversation");
            setThreads((rows) => (rows ? rows.filter((r) => r.id !== t.id) : rows));
            toastSuccess("Conversation deleted");
          });
        },
      },
    ]);
  }

  function promptRename(t: AiThread) {
    Alert.prompt?.(
      "Rename conversation",
      undefined,
      (next?: string) => {
        if (next === undefined) return;
        void renameAiThread(t.id, next).then((ok) => {
          if (!ok) return toastError("Could not rename that conversation");
          setThreads((rows) =>
            rows ? rows.map((r) => (r.id === t.id ? { ...r, title: next.trim() } : r)) : rows,
          );
        });
      },
      "plain-text",
      t.title,
    );
  }

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom + 10, 18) }]}>
        <View style={s.handle} />

        <View style={s.head}>
          <Text style={s.title}>Your chats</Text>
          <Touchable
            style={[s.newBtn, { backgroundColor: colors.softPurple }]}
            onPress={() => {
              onNewChat();
              onClose();
            }}
            accessibilityRole="button"
          >
            <Plus size={15} color={colors.ai} strokeWidth={2.4} />
            <Text style={[s.newText, { color: colors.ai }]}>New chat</Text>
          </Touchable>
        </View>

        <ScrollView style={s.list} contentContainerStyle={s.listInner}>
          {threads === null ? (
            <View style={s.loading}>
              <ActivityIndicator color={colors.ai} />
            </View>
          ) : threads.length === 0 ? (
            <Text style={s.empty}>
              No conversations yet. Ask something and it will be saved here.
            </Text>
          ) : (
            groups.map((g) => (
              <View key={g.label} style={s.group}>
                <Text style={s.groupLabel}>{g.label.toUpperCase()}</Text>
                {g.items.map((t) => {
                  const active = t.id === activeThreadId;
                  return (
                    <View
                      key={t.id}
                      style={[
                        s.row,
                        active && { backgroundColor: colors.softPurple, borderColor: colors.ai + "33" },
                      ]}
                    >
                      <Touchable
                        style={s.rowMain}
                        onPress={() => {
                          onOpenThread(t.id, t.agent);
                          onClose();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${t.title}`}
                      >
                        <MessageSquare
                          size={15}
                          color={active ? colors.ai : colors.muted3}
                          strokeWidth={2}
                        />
                        <Text style={[s.rowTitle, active && { color: colors.text }]} numberOfLines={1}>
                          {t.title}
                        </Text>
                      </Touchable>
                      <Touchable
                        style={s.iconBtn}
                        hitSlop={8}
                        onPress={() => promptRename(t)}
                        accessibilityLabel="Rename conversation"
                      >
                        <Pencil size={13} color={colors.muted3} strokeWidth={2} />
                      </Touchable>
                      <Touchable
                        style={s.iconBtn}
                        hitSlop={8}
                        onPress={() => confirmDelete(t)}
                        accessibilityLabel="Delete conversation"
                      >
                        <Trash2 size={13} color={colors.danger} strokeWidth={2} />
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
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: "78%",
  },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: 12,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 17, fontWeight: "900", letterSpacing: -0.3 },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  newText: { fontSize: 12.5, fontWeight: "800" },
  list: { marginTop: 12 },
  listInner: { paddingBottom: 6 },
  loading: { paddingVertical: 28, alignItems: "center" },
  empty: { color: colors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 18 },
  group: { marginBottom: 12 },
  groupLabel: {
    color: colors.muted3,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
    marginBottom: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: colors.card,
    paddingRight: 6,
    marginBottom: 6,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 11,
    paddingLeft: 11,
    minWidth: 0,
  },
  rowTitle: { color: colors.muted, fontSize: 13, fontWeight: "700", flex: 1 },
  iconBtn: { padding: 7, borderRadius: 9 },
  retention: {
    color: colors.muted3,
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
    marginTop: 8,
  },
}));
