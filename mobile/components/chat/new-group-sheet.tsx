/**
 * Start a group.
 *
 * Only a group. Channels, programme cohorts and community rooms are staff work
 * — `conversation_create` refuses them for everyone else — and a form that
 * offers a choice the server will reject is a form that teaches the user their
 * own app is broken. So this asks for a name and some people, and nothing more.
 */
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UsersGroup, X } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { MemberPicker, type PickedPerson } from "@/components/chat/member-picker";
import { useChatStyles } from "@/components/chat/styles";
import { addConversationMembers, createConversation } from "@/lib/chat";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useTheme } from "@/providers/theme-provider";

export function NewGroupSheet({
  visible,
  onClose,
  selfId,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  selfId: string | null;
  onCreated: () => void;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<PickedPerson[]>([]);
  const [busy, setBusy] = useState(false);

  function reset() {
    setTitle("");
    setPicked([]);
    setBusy(false);
  }

  async function create() {
    const name = title.trim();
    if (!name || busy) return;
    setBusy(true);
    const made = await createConversation({ kind: "group", title: name });
    if (made.error || !made.id) {
      setBusy(false);
      toastError("Could not create the group", made.error);
      return;
    }
    /* Members are added after creation rather than in the same call: the
       creator owns the group the moment it exists, so a failure here leaves a
       real group with one person in it — recoverable — instead of nothing. */
    if (picked.length) {
      const res = await addConversationMembers(made.id, picked.map((p) => p.id), "admin");
      if (res.error) toastError("Group created, but nobody was added", res.error);
    }
    setBusy(false);
    toastSuccess("Group created", name);
    reset();
    onClose();
    onCreated();
    router.push(`/chat/${encodeURIComponent(made.id)}` as never);
  }

  if (!visible) return null;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.sheetScrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.sheetHandle} />
        <View style={s.sheetSectionRow}>
          <Text style={s.sheetTitle}>New group</Text>
          <Touchable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <X size={19} color={colors.muted3 as string} weight="Outline" />
          </Touchable>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Group name"
            placeholderTextColor={colors.muted3}
            style={[s.sheetField, { marginBottom: 12 }]}
            maxLength={80}
            accessibilityLabel="Group name"
          />

          <MemberPicker
            selfId={selfId}
            excludeIds={[]}
            picked={picked}
            onPickedChange={setPicked}
            placeholder="Who is in it?"
          />

          <Touchable
            style={[s.sheetPrimary, (!title.trim() || busy) && s.sheetPrimaryOff, { marginTop: 14 }]}
            disabled={!title.trim() || busy}
            onPress={() => void create()}
            haptics="success"
            accessibilityLabel="Create the group"
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.white as string} />
            ) : (
              <UsersGroup size={17} color={colors.white as string} weight="Outline" />
            )}
            <Text style={s.sheetPrimaryText}>Create group</Text>
          </Touchable>
        </ScrollView>
      </View>
    </Modal>
  );
}
