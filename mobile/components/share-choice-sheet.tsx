/**
 * Share sheet — send a post inside Uniklife (DM to a recent chat) or share it
 * externally via the OS share sheet. Instagram-style.
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ShareIcon } from "@/components/ui/share-icon";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { ChevronRight } from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { loadMyConversations, sendTextMessage, type LiveConv } from "@/lib/chat";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";
import { toastError, toastSuccess } from "@/lib/feedback";

export function ShareChoiceSheet({
  visible,
  onClose,
  shareText,
  shareUrl,
  title = "Share",
}: {
  visible: boolean;
  onClose: () => void;
  shareText: string;
  /**
   * Public link to the shared item.
   *
   * Both paths out of this sheet previously carried text only, so an external
   * share produced no tappable link (and therefore no preview card), and an
   * in-app DM gave the recipient nothing to open.
   */
  shareUrl?: string;
  title?: string;
}) {
  // Text sent to a DM or an external app — link on its own final line so every
  // messenger auto-links it.
  const body = shareUrl ? `${shareText}
${shareUrl}` : shareText;
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [convs, setConvs] = useState<LiveConv[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    setLoading(true);
    void loadMyConversations().then((res) => {
      if (live) {
        /* A broadcast channel a member cannot post in has no business being
           offered as a share target: the row would look like every other one
           and then refuse the share. */
        setConvs(res.convs.filter((conv) => conv.canPost));
        setLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [visible]);

  async function sendTo(conv: LiveConv) {
    if (sendingId) return;
    setSendingId(conv.id);
    const res = await sendTextMessage(conv.id, body);
    setSendingId(null);
    if (res.error) {
      toastError("Couldn’t send", res.error);
      return;
    }
    haptic("success");
    toastSuccess("Sent", `Shared with ${conv.peer.name}.`);
    onClose();
  }

  async function external() {
    onClose();
    try {
      await Share.share(
        shareUrl ? { message: body, url: shareUrl } : { message: body },
      );
    } catch {
      /* cancelled */
    }
  }

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.handle} />
        <Text style={s.title}>{title}</Text>

        <Text style={s.section}>Send in a message</Text>
        {loading ? (
          <ActivityIndicator color={colors.blue} style={{ marginVertical: 18 }} />
        ) : convs.length === 0 ? (
          <Text style={s.empty}>No conversations yet — start one from Messages.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
            {convs.slice(0, 24).map((c) => (
              <Touchable
                key={c.id}
                style={s.person}
                onPress={() => void sendTo(c)}
                disabled={!!sendingId}
              >
                <View style={s.avatarWrap}>
                  <Avatar name={c.peer.name} uri={c.peer.avatarUrl} size={56} />
                  {sendingId === c.id ? (
                    <View style={s.sendingOverlay}>
                      <ActivityIndicator color="#fff" size="small" />
                    </View>
                  ) : null}
                </View>
                <Text style={s.personName} numberOfLines={1}>
                  {c.peer.name}
                </Text>
              </Touchable>
            ))}
          </ScrollView>
        )}

        <Touchable style={s.externalRow} onPress={() => void external()}>
          <View style={s.externalIcon}>
            <ShareIcon kind="entity" size={18} color={colors.text as string} />
          </View>
          <Text style={s.externalText}>Share externally…</Text>
          <ChevronRight size={16} color={colors.muted} strokeWidth={2} />
        </Touchable>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: c.overlay },
  sheet: {
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 16,
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginTop: 10,
    marginBottom: 8,
  },
  title: { fontSize: 16, fontWeight: "900" as const, color: c.text, letterSpacing: -0.3 },
  section: {
    marginTop: 14,
    marginBottom: 8,
    fontSize: 12,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    color: c.muted,
    textTransform: "uppercase" as const,
  },
  empty: { fontSize: 14, fontWeight: "500" as const, color: c.muted, paddingVertical: 12 },
  row: { gap: 14, paddingVertical: 4, paddingRight: 8 },
  person: { width: 64, alignItems: "center" as const, gap: 6 },
  avatarWrap: { width: 56, height: 56 },
  sendingOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  personName: { fontSize: 12, fontWeight: "600" as const, color: c.text, maxWidth: 64, textAlign: "center" as const },
  externalRow: {
    marginTop: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  externalIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  externalText: { flex: 1, fontSize: 14, fontWeight: "700" as const, color: c.text },
}));
