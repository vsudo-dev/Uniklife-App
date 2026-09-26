/**
 * A business's catalogue, the way a WhatsApp Business catalogue reads.
 *
 * Deliberately almost nothing: a photograph and a name. No price, no rating,
 * no "Enquire" or "Message" button, no share, no compare. Those all belonged
 * to the marketplace, which is gone (0151) — and a shopfront that ends every
 * tile in a call to action is a storefront trying to sell you something, not
 * a catalogue you browse.
 *
 * Tapping an item opens its photographs, because an item can carry up to four
 * and the tile only shows one. That is the single interaction on this screen.
 * Mirrors web `frontend/src/components/business/business-catalogue.tsx`.
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { Touchable } from "@/components/ui/press";
import { Image as ImageIcon, X } from "@/components/ui/app-icon";
import { fetchCatalogue, groupCatalogue, type CatalogueItem } from "@/lib/catalogue";
import { key } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const GAP = 10;

export function BusinessCatalogue({ businessId }: { businessId: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<CatalogueItem | null>(null);

  const { data, loading } = useCached(
    businessId ? key("catalogue", businessId) : null,
    () => fetchCatalogue(businessId),
    { ttl: 30_000 },
  );

  if (loading && !data) {
    return <ActivityIndicator color={colors.blue} style={{ marginTop: 28 }} />;
  }

  const groups = groupCatalogue(data?.categories ?? [], data?.items ?? []);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  // Two tiles a row on a phone; the panel has 16px side padding.
  const tileW = Math.floor((width - 32 - GAP) / 2);

  if (total === 0) {
    return (
      <View style={s.empty}>
        <ImageIcon size={26} color={colors.muted3} strokeWidth={1.8} />
        <Text style={s.emptyText}>Nothing in the catalogue yet.</Text>
      </View>
    );
  }

  return (
    <View style={s.panel}>
      {groups.map((g) => (
        <View key={g.category?.id ?? "loose"} style={s.section}>
          {/* An unsectioned group gets no heading rather than an invented one. */}
          {g.category ? <Text style={s.heading}>{g.category.name}</Text> : null}
          <View style={s.grid}>
            {g.items.map((it) => (
              <Touchable
                key={it.id}
                onPress={() => setOpen(it)}
                scaleTo={0.97}
                style={[s.tile, { width: tileW }]}
                accessibilityRole="button"
                accessibilityLabel={it.name}
              >
                <View style={[s.photo, { height: tileW }]}>
                  {it.images[0] ? (
                    <Image
                      source={{ uri: it.images[0] }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={120}
                    />
                  ) : (
                    <ImageIcon size={22} color={colors.muted3} strokeWidth={1.8} />
                  )}
                  {it.images.length > 1 ? (
                    <View style={s.countPill}>
                      <Text style={s.countText}>{it.images.length}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={s.name} numberOfLines={1}>
                  {it.name}
                </Text>
              </Touchable>
            ))}
          </View>
        </View>
      ))}

      <ItemViewer item={open} onClose={() => setOpen(null)} />
    </View>
  );
}

/** Full-screen photographs of one item, paged sideways. */
export function ItemViewer({
  item,
  onClose,
}: {
  item: CatalogueItem | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  const [i, setI] = useState(0);
  const images = item?.images.length ? item.images : [];

  return (
    <Modal
      visible={!!item}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close">
        <View style={s.viewer} onStartShouldSetResponder={() => true}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) =>
              setI(Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1)))
            }
          >
            {images.length ? (
              images.map((uri, k) => (
                <View key={k} style={{ width, height: width }}>
                  <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
                </View>
              ))
            ) : (
              <View style={[s.viewerEmpty, { width, height: width }]}>
                <ImageIcon size={30} color={colors.muted3} strokeWidth={1.8} />
              </View>
            )}
          </ScrollView>

          {images.length > 1 ? (
            <View style={s.dots}>
              {images.map((_, k) => (
                <View key={k} style={[s.dot, k === i && s.dotOn]} />
              ))}
            </View>
          ) : null}

          <Text style={s.viewerName} numberOfLines={2}>
            {item?.name}
          </Text>

          <Touchable onPress={onClose} style={s.close} hitSlop={10} accessibilityLabel="Close">
            <X size={18} color="#fff" strokeWidth={2.4} />
          </Touchable>
        </View>
      </Pressable>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  panel: { paddingHorizontal: 16, paddingTop: 12, gap: 18 },
  section: { gap: 10 },
  heading: { fontSize: 14, fontWeight: "800" as const, color: c.text, letterSpacing: -0.2 },
  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: GAP },
  tile: {
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  photo: {
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  countPill: {
    position: "absolute" as const,
    right: 8,
    top: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  countText: { color: "#fff", fontSize: 11, fontWeight: "800" as const },
  name: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.text,
  },
  empty: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 24,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    gap: 8,
  },
  emptyText: { fontSize: 13, fontWeight: "600" as const, color: c.muted },
  scrim: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.9)",
    justifyContent: "center" as const,
  },
  viewer: { width: "100%" as const },
  viewerEmpty: { alignItems: "center" as const, justifyContent: "center" as const },
  dots: {
    flexDirection: "row" as const,
    justifyContent: "center" as const,
    gap: 6,
    marginTop: 12,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.35)" },
  dotOn: { backgroundColor: "#fff" },
  viewerName: {
    marginTop: 14,
    paddingHorizontal: 24,
    textAlign: "center" as const,
    color: "#fff",
    fontSize: 15,
    fontWeight: "800" as const,
  },
  close: {
    position: "absolute" as const,
    top: -56,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
