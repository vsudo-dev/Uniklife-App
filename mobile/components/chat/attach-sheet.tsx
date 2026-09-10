/**
 * The "+" sheet — what can still be attached to a message.
 *
 * WHAT LEFT, AND WHY
 *
 * Quotation, invoice and meeting went first: each fabricated its own contents
 * (a quote totalling "TBD", a meeting "Tomorrow · 4:00 PM" nobody had agreed),
 * and sending an invented commitment under the user's name is worse than not
 * offering the button. Product followed with the rest of business chat — the
 * catalogue is not what messaging is for any more.
 *
 * All four kinds still RENDER in the thread. Retiring a composer does not
 * entitle anyone to make old messages unreadable.
 */
import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { useChatStyles } from "@/components/chat/styles";
import { sendChatAttachment, sendChatKind, type ChatKind } from "@/lib/chat";
import { toastError } from "@/lib/feedback";
import { fetchMyProfile } from "@/lib/profiles";
import { useTheme } from "@/providers/theme-provider";

/** 25 MB: R2 costs money and a chat is not a file server. */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function AttachSheet({
  conversationId,
  myId,
  onClose,
  onScrollEnd,
}: {
  conversationId: string;
  myId: string | null;
  onClose: () => void;
  onScrollEnd: () => void;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<{
    name: string;
    company: string;
    city: string;
    role: string;
  } | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (!myId) {
        setMe({ name: "You", company: "", city: "", role: "" });
        return;
      }
      const profile = await fetchMyProfile(myId);
      if (!live) return;
      setMe({
        name: profile?.name || "You",
        company: profile?.company || "",
        city: profile?.city || "",
        role: profile?.role || "",
      });
    })();
    return () => {
      live = false;
    };
  }, [myId]);

  /**
   * Pick a photo and post it.
   *
   * Closes the sheet before uploading so the thread is visible while it happens —
   * a modal sitting over a progress state reads as a hang.
   */
  async function pickPhoto() {
    if (busy) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    onClose();
    setBusy(true);
    const out = await sendChatAttachment(conversationId, {
      uri: a.uri,
      mime: a.mimeType || "image/jpeg",
      name: a.fileName || "Photo.jpg",
      size: a.fileSize,
      width: a.width,
      height: a.height,
    });
    setBusy(false);
    if (out.error) toastError("Could not send photo", out.error);
    else onScrollEnd();
  }

  /** Any document. copyToCacheDirectory so the uri survives the picker closing. */
  async function pickFile() {
    if (busy) return;
    const res = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      multiple: false,
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    // Checked before the upload starts, so the user is told immediately rather
    // than after a long wait that ends in a refusal.
    if (a.size && a.size > MAX_FILE_BYTES) {
      toastError("File too large", "Attachments are capped at 25 MB.");
      return;
    }
    onClose();
    setBusy(true);
    const out = await sendChatAttachment(conversationId, {
      uri: a.uri,
      mime: a.mimeType || "application/octet-stream",
      name: a.name || "File",
      size: a.size ?? undefined,
    });
    setBusy(false);
    if (out.error) toastError("Could not send file", out.error);
    else onScrollEnd();
  }

  async function run(kind: ChatKind, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    const res = await sendChatKind(conversationId, kind, body);
    setBusy(false);
    if (res.error) {
      toastError("Could not share", res.error);
      return;
    }
    onClose();
    onScrollEnd();
  }

  const items: {
    label: string;
    hint: string;
    icon: string;
    tint: string;
    onPress: () => void;
  }[] = [
    {
      label: "Photo",
      hint: "From your gallery",
      icon: "image-outline",
      tint: colors.blue as string,
      onPress: pickPhoto,
    },
    {
      label: "File",
      hint: "PDF, doc, sheet, zip…",
      icon: "document-attach-outline",
      tint: colors.events as string,
      onPress: pickFile,
    },
    {
      label: "Contact card",
      hint: "Share your details",
      icon: "person-outline",
      tint: colors.learn as string,
      onPress: () =>
        run("card", { name: me?.name, company: me?.company, role: me?.role }),
    },
    {
      label: "Location",
      hint: me?.city ? `Share ${me.city}` : "Share your location",
      icon: "location-outline",
      tint: colors.danger as string,
      onPress: () =>
        run("location", {
          place: me?.company || me?.name || "My location",
          city: me?.city || "India",
        }),
    },
  ];

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.attachScrim} onPress={onClose} />
      <View style={[s.attachSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.attachHandle} />
        <Text style={s.attachTitle}>Share into this chat</Text>
        <Text style={s.attachSub}>A photo, a file, or how to reach you</Text>
        <View style={s.attachGrid}>
          {items.map((it) => (
            <Touchable
              key={it.label}
              style={s.attachItem}
              scaleTo={0.94}
              accessibilityLabel={it.label}
              onPress={it.onPress}
              disabled={busy}
            >
              <View style={[s.attachIcon, { backgroundColor: it.tint + "1A" }]}>
                <AppIcon name={it.icon} size={20} color={it.tint} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.attachLabel}>{it.label}</Text>
                <Text style={s.attachHint} numberOfLines={1}>
                  {it.hint}
                </Text>
              </View>
            </Touchable>
          ))}
        </View>
      </View>
    </Modal>
  );
}
