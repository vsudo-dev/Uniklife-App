/**
 * "· Edited" beside the post time (LinkedIn) — tap or long-press shows when it
 * was last edited and the edit history (Facebook / X). Anyone who can see the
 * post can open it. Web parity: frontend/src/components/feed/edited-label.tsx.
 *
 * Drawn in RootOverlay so the sheet covers the floating tab bar. Without the
 * 0269 post_edits table it still opens, shows the current version and says
 * earlier versions were not recorded — never an error.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RootOverlay } from "@/components/ui/root-overlay";
import { fetchPostHistory, type PostVersion } from "@/lib/post-edit";
import type { PostMedia } from "@/lib/types";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";

function when(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function EditedTag({
  postId,
  text,
  media,
  editedAt,
  createdAt,
  dotStyle,
  textStyle,
}: {
  postId: string;
  text: string;
  media: PostMedia[];
  editedAt: string;
  createdAt: string;
  dotStyle?: object;
  textStyle?: object;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<PostVersion[]>([]);
  const [available, setAvailable] = useState(true);

  async function show() {
    haptic("selection");
    setOpen(true);
    setLoading(true);
    const res = await fetchPostHistory(postId, { text, media, editedAt, createdAt });
    setVersions(res.versions);
    setAvailable(res.available);
    setLoading(false);
  }
  const close = () => setOpen(false);

  return (
    <>
      <Text style={dotStyle}>·</Text>
      <Text
        style={textStyle}
        onPress={() => void show()}
        onLongPress={() => void show()}
        suppressHighlighting
        accessibilityRole="button"
        accessibilityLabel={`Edited ${when(editedAt)}. View edit history`}
      >
        Edited
      </Text>

      <RootOverlay visible={open} onRequestClose={close}>
        <View style={styles.root}>
          <Animated.View entering={FadeIn.duration(160)} style={StyleSheet.absoluteFill}>
            <Pressable style={styles.backdrop} onPress={close} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.springify().damping(18).stiffness(220).mass(0.8)}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <View style={styles.handle} />
            <View style={styles.head}>
              <Text style={styles.title}>Edit history</Text>
              <Text style={styles.sub}>Last edited {when(editedAt)}</Text>
            </View>
            {loading ? (
              <ActivityIndicator style={{ marginVertical: 28 }} />
            ) : (
              <ScrollView contentContainerStyle={styles.list}>
                {versions.map((v, i) => (
                  <View key={v.id} style={[styles.card, v.current && styles.cardCurrent]}>
                    <Text style={[styles.meta, v.current && styles.metaCurrent]}>
                      {v.current ? "Current version" : i === versions.length - 1 ? "Original" : "Earlier version"}
                      {v.at ? ` · ${when(v.at)}` : ""}
                    </Text>
                    {v.text.trim() ? (
                      <Text style={styles.body}>{v.text}</Text>
                    ) : (
                      <Text style={styles.empty}>No text</Text>
                    )}
                    {v.media.length > 0 ? (
                      <View style={styles.thumbs}>
                        {v.media.map((m, j) => (
                          <Image
                            key={`${m.url}-${j}`}
                            source={{ uri: m.url }}
                            style={styles.thumb}
                            contentFit="cover"
                          />
                        ))}
                      </View>
                    ) : null}
                  </View>
                ))}
                {!available ? (
                  <Text style={styles.note}>Earlier versions of this post weren’t recorded.</Text>
                ) : null}
              </ScrollView>
            )}
          </Animated.View>
        </View>
      </RootOverlay>
    </>
  );
}

const useStyles = createThemedStyles((c) => ({
  root: { flex: 1, justifyContent: "flex-end" as const },
  backdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "80%",
    paddingTop: 8,
    overflow: "hidden" as const,
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.hairline,
    marginBottom: 10,
  },
  head: { paddingHorizontal: 16, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: "800" as const, color: c.text, letterSpacing: -0.3 },
  sub: { marginTop: 2, fontSize: 12, fontWeight: "600" as const, color: c.muted },
  list: { paddingHorizontal: 16, paddingBottom: 8, gap: 10 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderRadius: 14,
    padding: 12,
    backgroundColor: c.card,
  },
  cardCurrent: { borderColor: c.blue, backgroundColor: c.blueSoft },
  meta: { fontSize: 11, fontWeight: "700" as const, color: c.muted, marginBottom: 6 },
  metaCurrent: { color: c.blue },
  body: { fontSize: 14, lineHeight: 21, color: c.text },
  empty: { fontSize: 13, fontStyle: "italic" as const, color: c.muted },
  thumbs: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginTop: 8 },
  thumb: { width: 60, height: 60, borderRadius: 10, backgroundColor: c.border },
  note: { fontSize: 12, color: c.muted, paddingHorizontal: 4, paddingTop: 2 },
}));
