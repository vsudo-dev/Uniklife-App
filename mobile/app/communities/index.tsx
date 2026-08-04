import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import Users from "reicon-react-native/icons/Users";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  communityPathSlug,
  createCommunity,
  fetchCommunities,
  toggleJoinCommunity,
  type Community,
} from "@/lib/communities";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError } from "@/lib/feedback";

export default function CommunitiesScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  // Cached so re-entering the hub paints the list instantly instead of spinning
  // through a fresh fetch every mount.
  const COMMUNITIES_KEY = key("communities");
  const {
    data: rows = [],
    loading,
    refresh: load,
  } = useCached(COMMUNITIES_KEY, fetchCommunities, { ttl: 60_000, persist: true });
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);

  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });


  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function onJoin(c: Community) {
    const res = await toggleJoinCommunity(c.id, !!c.joined);
    if (res.error) return toastError("Could not update", res.error);
    update<Community[]>(COMMUNITIES_KEY, (prev) =>
      prev.map((x) =>
        x.id === c.id
          ? {
              ...x,
              joined: res.joined,
              memberCount: Math.max(0, x.memberCount + (res.joined ? 1 : -1)),
              members: String(Math.max(0, x.memberCount + (res.joined ? 1 : -1))),
            }
          : x,
      ),
    );
  }

  async function onCreate() {
    setSaving(true);
    const res = await createCommunity({ name, blurb, category });
    setSaving(false);
    if (res.error || !res.community) {
      return toastError("Could not create", res.error || "Try again");
    }
    setCreateOpen(false);
    setName("");
    setBlurb("");
    setCategory("");
    await load();
    router.push(`/community/${communityPathSlug(res.community)}` as never);
  }

  const joined = rows.filter((c) => c.joined);
  const discover = rows.filter((c) => !c.joined);

  return (
    <View style={s.page}>
      {loading ? (
        <ActivityIndicator color={colors.blue} style={{ marginTop: H + 40 }} />
      ) : (
        <Animated.ScrollView
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.blue}
              progressViewOffset={H}
            />
          }
          contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
          showsVerticalScrollIndicator={false}
        >
          <Section title="Your communities" sub={`${joined.length} joined`} />
          {joined.length === 0 ? (
            <Empty
              title="No communities joined yet"
              copy="Join a community below, or create your own."
              actionLabel="Create community"
              onAction={() => setCreateOpen(true)}
            />
          ) : (
            <View style={s.listCard}>
              {joined.map((c) => (
                <CommunityRow key={c.id} community={c} onPress={() => open(c)} onJoin={() => void onJoin(c)} />
              ))}
            </View>
          )}

          <Section title="Discover" sub="Communities on the platform" />
          {discover.length === 0 ? (
            rows.length === 0 ? (
              <Empty
                title="No communities yet"
                copy="Be the first to create one — it saves live for everyone."
                actionLabel="Create"
                onAction={() => setCreateOpen(true)}
              />
            ) : (
              <Empty title="You're in every community here 🎉" copy="" />
            )
          ) : (
            <View style={s.grid}>
              {discover.map((c) => (
                <CommunityCard key={c.id} community={c} onPress={() => open(c)} onJoin={() => void onJoin(c)} />
              ))}
            </View>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader
        title="Communities"
        subtitle={
          loading
            ? "Loading…"
            : rows.length
              ? `${rows.length} communities · knowledge, networking & trade`
              : "Create or join industry groups"
        }
        icon={Users}
        tint="emerald"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction name="add" onPress={() => setCreateOpen(true)} label="Create community" />
        }
      />

      <Modal visible={createOpen} animationType="slide" transparent statusBarTranslucent onRequestClose={() => setCreateOpen(false)}>
        <KeyboardAvoidingView
          style={s.modalBackdrop}
          behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCreateOpen(false)} />
          <View style={[s.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Text style={s.modalTitle}>Create community</Text>
            <Text style={s.modalSub}>Same fields as web — name, description, category.</Text>
            <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Surat Textile Exporters" />
            <Field label="Category" value={category} onChangeText={setCategory} placeholder="Textiles, Local, Manufacturing…" />
            <Field
              label="Description"
              value={blurb}
              onChangeText={setBlurb}
              placeholder="What is this community about?"
              multiline
            />
            <View style={s.modalActions}>
              <Touchable onPress={() => setCreateOpen(false)} style={s.modalCancel}>
                <Text style={s.modalCancelText}>Cancel</Text>
              </Touchable>
              <Touchable
                onPress={() => void onCreate()}
                disabled={saving || !name.trim()}
                style={[s.modalSave, (!name.trim() || saving) && { opacity: 0.5 }]}
              >
                <Text style={s.modalSaveText}>{saving ? "Creating…" : "Create"}</Text>
              </Touchable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function open(c: Community) {
  router.push(`/community/${communityPathSlug(c)}` as never);
}

function Section({ title, sub }: { title: string; sub: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.sectionHead}>
      <Text style={s.sectionTitle}>{title}</Text>
      <Text style={s.sectionSub}>{sub}</Text>
    </View>
  );
}

function Empty({
  title,
  copy,
  actionLabel,
  onAction,
}: {
  title: string;
  copy: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      {copy ? <Text style={s.emptyCopy}>{copy}</Text> : null}
      {actionLabel && onAction ? (
        <Touchable onPress={onAction} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{actionLabel}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

function CommunityRow({
  community: c,
  onPress,
  onJoin,
}: {
  community: Community;
  onPress: () => void;
  onJoin: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Touchable onPress={onPress} style={s.row}>
      <Avatar name={c.name} uri={c.avatarUrl} size={48} />
      <View style={s.rowBody}>
        <View style={s.nameLine}>
          <Text style={s.rowName} numberOfLines={1}>
            {c.name}
          </Text>
          {/* Whether the platform runs this community, or another member does. */}
          {c.verified ? (
            <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
          ) : null}
        </View>
        <Text style={s.rowMeta} numberOfLines={1}>
          {c.members} members · {c.category}
        </Text>
        {c.activity ? (
          <Text style={s.activity} numberOfLines={1}>
            {c.activity}
          </Text>
        ) : null}
      </View>
      <Touchable onPress={onJoin} style={[s.joinSm, c.joined && s.joinedSm]}>
        <Text style={[s.joinSmText, c.joined && s.joinedSmText]}>{c.joined ? "Joined" : "Join"}</Text>
      </Touchable>
    </Touchable>
  );
}

function CommunityCard({
  community: c,
  onPress,
  onJoin,
}: {
  community: Community;
  onPress: () => void;
  onJoin: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Touchable onPress={onPress} style={s.card}>
      {c.coverUrl ? (
        <Image source={{ uri: c.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        <View style={[s.cardCover, { backgroundColor: c.accent + "33" }]} />
      )}
      <View style={s.cardBody}>
        <Avatar name={c.name} uri={c.avatarUrl} size={44} />
        <View style={s.nameLine}>
          <Text style={s.cardName} numberOfLines={2}>
            {c.name}
          </Text>
          {c.verified ? (
            <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
          ) : null}
        </View>
        <Text style={s.cardMeta} numberOfLines={1}>
          <Ionicons name="people-outline" size={12} color={colors.muted} /> {c.members} · {c.category}
        </Text>
        <Touchable onPress={onJoin} style={[s.joinFull, c.joined && s.joinedFull]}>
          <Text style={[s.joinFullText, c.joined && s.joinedFullText]}>
            {c.joined ? "Joined" : "Join community"}
          </Text>
        </Touchable>
      </View>
    </Touchable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        style={[s.fieldInput, multiline && { minHeight: 88, textAlignVertical: "top" }]}
      />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  sectionHead: { paddingHorizontal: 16, marginTop: 18, marginBottom: 10 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  sectionSub: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  listCard: {
    marginHorizontal: 14,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowName: { color: colors.text, fontWeight: "800", fontSize: 14, flexShrink: 1 },
  // Name and badge sit on one line; the name shrinks so a long name never pushes
  // the badge out of view.
  nameLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  rowMeta: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  activity: { color: colors.blue, fontSize: 11, marginTop: 3, fontWeight: "700" },
  joinSm: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.softBlue,
  },
  joinedSm: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  joinSmText: { color: colors.blue, fontWeight: "800", fontSize: 12 },
  joinedSmText: { color: colors.muted },
  grid: {
    paddingHorizontal: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  card: {
    width: "47%",
    flexGrow: 1,
    maxWidth: "48%",
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardCover: { height: 72, width: "100%", backgroundColor: colors.softBlue },
  cardBody: { padding: 12, gap: 6 },
  cardName: { color: colors.text, fontWeight: "800", fontSize: 14, minHeight: 36 },
  cardMeta: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  joinFull: {
    marginTop: 6,
    backgroundColor: colors.blue,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  joinedFull: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  joinFullText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  joinedFullText: { color: colors.muted },
  empty: {
    marginHorizontal: 14,
    padding: 22,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  emptyTitle: { color: colors.text, fontWeight: "800", fontSize: 14, textAlign: "center" },
  emptyCopy: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: 6, lineHeight: 18 },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
  },
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  modalSub: { color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 16 },
  fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: "800", marginBottom: 6 },
  fieldInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: colors.text,
    backgroundColor: colors.bg,
    fontSize: 14,
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 8 },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: { color: colors.muted, fontWeight: "800" },
  modalSave: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSaveText: { color: "#fff", fontWeight: "800" },
}));
