/**
 * Tap-to-change photo control for avatars, logos and covers.
 * Shows the current image (or an avatar/placeholder), a camera badge, and runs
 * the pick → crop → resize → upload flow, returning the hosted URL via onChange.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import { ImageIcon, Camera } from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { pickCropUpload, slotAspect, slotSizeHint, type ImageSlot } from "@/lib/image-upload";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";
import { toastError, toastSuccess } from "@/lib/feedback";

type Kind = "avatar-circle" | "avatar-rounded" | "cover";

export function PhotoField({
  slot,
  kind,
  label,
  url,
  name,
  onChange,
}: {
  slot: ImageSlot;
  kind: Kind;
  label: string;
  url?: string | null;
  /** Fallback initials for empty avatars. */
  name?: string;
  onChange: (url: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [busy, setBusy] = useState(false);

  async function pick() {
    if (busy) return;
    haptic("selection");
    setBusy(true);
    const res = await pickCropUpload(slot);
    setBusy(false);
    if (res.canceled) return;
    if (res.error || !res.url) {
      toastError("Couldn’t upload", res.error);
      return;
    }
    haptic("success");
    onChange(res.url);
    toastSuccess("Photo updated");
  }

  const wide = kind === "cover";
  const radius = kind === "avatar-circle" ? 999 : wide ? 16 : 18;

  return (
    <View style={wide ? s.coverWrap : s.tileWrap}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <Touchable
        onPress={pick}
        disabled={busy}
        style={[
          wide ? s.cover : s.tile,
          wide ? { aspectRatio: slotAspect(slot) } : null,
          { borderRadius: radius },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Change ${label || "photo"}`}
      >
        {url ? (
          <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : wide ? (
          <View style={s.coverEmpty}>
            <ImageIcon size={22} color={colors.muted} strokeWidth={2} />
            <Text style={s.coverEmptyText}>Add cover</Text>
          </View>
        ) : (
          <Avatar name={name || "?"} size={80} />
        )}

      </Touchable>
      {/* Camera badge / spinner — a sibling of the clipped tile, not a child,
          so overflow:hidden and the round radius can never cut it off. */}
      <View pointerEvents="none" style={[s.badge, wide ? s.badgeWide : s.badgeCorner]}>
        {busy ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Camera size={wide ? 16 : 14} color="#fff" strokeWidth={2.4} />
        )}
      </View>
      {wide ? <Text style={s.hint}>{`Recommended ${slotSizeHint(slot)} · saved as WebP`}</Text> : null}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  tileWrap: { alignItems: "flex-start" as const, gap: 6, alignSelf: "flex-start" as const },
  coverWrap: { position: "relative" as const },
  label: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  tile: {
    width: 84,
    height: 84,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  cover: {
    width: "100%" as const,
    aspectRatio: 3,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  hint: { marginTop: 6, fontSize: 11, fontWeight: "600" as const, color: c.muted },
  coverEmpty: { alignItems: "center" as const, gap: 4 },
  coverEmptyText: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  badge: {
    position: "absolute" as const,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 2,
    borderColor: c.card,
  },
  badgeCorner: {
    right: -4,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  badgeWide: {
    right: 10,
    bottom: 32,
    width: 34,
    height: 34,
    borderRadius: 17,
  },
}));
