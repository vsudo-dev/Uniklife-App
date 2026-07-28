import type { ComponentType } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { ReiconProps } from "@/components/ui/tint-icon";
import { shareIconFor } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import { key, update } from "@/lib/query-cache";
import { purgeAfterDelete } from "@/lib/purge";
import { useCached } from "@/lib/use-cached";
import { sharePayload, shareUrls } from "@/lib/share-links";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Users from "reicon-react-native/icons/Users";
import { Avatar } from "@/components/avatar";
import { PhotoField } from "@/components/photo-field";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import {
  communityPathSlug,
  deleteCommunityRemote,
  fetchCommunityBySlug,
  fetchCommunityMembers,
  toggleJoinCommunity,
  updateCommunityRemote,
  type Community,
  type CommunityMember,
} from "@/lib/communities";
import {
  addCommunityMember,
  communityRelTime,
  createDiscussion,
  ensureGeneralChannel,
  listChannelMessages,
  listDiscussions,
  removeCommunityMember,
  searchProfiles,
  sendChannelMessage,
  type CommunityChatMessage,
  type CommunityDiscussion,
} from "@/lib/community-ops";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastInfo } from "@/lib/feedback";

type TabId = "feed" | "chat" | "discussions" | "members" | "about";

const TABS: { id: TabId; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "chat", label: "Group chat" },
  { id: "discussions", label: "Discussions" },
  { id: "members", label: "Members" },
  { id: "about", label: "About" },
];

export default function CommunityDetail() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const myName =
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "You";

  /**
   * Community + its members, cached per slug.
   *
   * The old loader also called setLoading(true) at the top, so even a pull to
   * refresh blanked the whole screen. Members genuinely depend on the community
   * id, so this stays two waves — but a revisit now paints from cache instead of
   * re-running both.
   */
  const COMMUNITY_KEY = slug ? key("community", String(slug)) : null;
  const {
    data: detail,
    loading,
    refresh: load,
  } = useCached(
    COMMUNITY_KEY,
    async () => {
      const c = await fetchCommunityBySlug(String(slug));
      const m = c ? await fetchCommunityMembers(c.id) : [];
      return { community: c, members: m };
    },
    { ttl: 45_000 },
  );
  const community = detail?.community ?? null;
  const members = detail?.members ?? [];

  /** Community-record edits (join toggle, edit modal) write through the cache. */
  const setCommunity = useCallback(
    (next: Community) => {
      if (!COMMUNITY_KEY) return;
      update<{ community: Community | null; members: CommunityMember[] }>(
        COMMUNITY_KEY,
        (cur) => ({ ...cur, community: next }),
      );
    },
    [COMMUNITY_KEY],
  );

  /** Member-list edits write through the cache so they survive a re-read. */
  const setMembers = useCallback(
    (next: CommunityMember[]) => {
      if (!COMMUNITY_KEY) return;
      update<{ community: Community | null; members: CommunityMember[] }>(
        COMMUNITY_KEY,
        (cur) => ({ ...cur, members: next }),
      );
    },
    [COMMUNITY_KEY],
  );
  const [tab, setTab] = useState<TabId>("feed");
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [joining, setJoining] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  // The old sticky tab row carried a member-count badge; the glass tab row has
  // no badge slot, so the count rides in the label.
  const headerTabs = useMemo(
    () =>
      TABS.map((t) =>
        t.id === "members" && members.length
          ? { ...t, label: `Members ${members.length}` }
          : t,
      ),
    [members.length],
  );

  const isUuid = !!community && /^[0-9a-f-]{36}$/i.test(community.id);
  const isOwner =
    !!myId &&
    !!community &&
    (community.ownerId === myId ||
      members.some((m) => m.userId === myId && (m.role === "owner" || m.role === "admin")));
  const isMember =
    !!community?.joined ||
    isOwner ||
    members.some((m) => m.userId === myId);
  const canManage =
    isOwner ||
    members.some((m) => m.userId === myId && ["owner", "admin", "moderator"].includes(m.role));


  async function onJoinToggle() {
    if (!community) return;
    setJoining(true);
    const res = await toggleJoinCommunity(community.id, !!community.joined);
    setJoining(false);
    if (res.error) return toastError("Could not update", res.error);
    setCommunity({ ...community, joined: res.joined });
    const m = await fetchCommunityMembers(community.id);
    setMembers(m);
  }

  async function onShare() {
    if (!community) return;
    try {
      await Share.share(
        sharePayload({
          title: community.name,
          lines: [
            `Join ${community.name} on Unikbiz`,
            community.category || community.location || null,
          ],
          url: shareUrls.community(communityPathSlug(community)),
        }),
      );
    } catch {
      /* ignore */
    }
  }

  async function onDelete() {
    if (!community) return;
    const ok = await confirm({
      title: "Delete community?",
      message: "This cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (!ok) return;
    const res = await deleteCommunityRemote(community.id);
    if (res.error) {
      toastError("Could not delete", res.error);
      return;
    }
    // Otherwise /communities repaints the community we just deleted.
    purgeAfterDelete("community");
    router.replace("/communities");
  }

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.center, { flex: 1, paddingTop: H }]}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
        <GlassHeader title="Community" icon={Users} tint="emerald" />
      </View>
    );
  }

  if (!community) {
    return (
      <View style={s.page}>
        <View style={[s.center, { flex: 1, padding: 24, paddingTop: H }]}>
          <Text style={s.missingTitle}>Community not found</Text>
          <Touchable onPress={() => router.replace("/communities")} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Back to communities</Text>
          </Touchable>
        </View>
        <GlassHeader title="Community" icon={Users} tint="emerald" />
      </View>
    );
  }

  const membership = community.membership ?? "Public";
  const memberCount = members.length || community.memberCount || 0;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        /**
         * No header offset here on purpose — the cover absorbs it below.
         *
         * Offsetting the scroller pushed the cover down as well, leaving page
         * background behind the translucent header and a visible band above the
         * photo. Content passing under the header is the point of a glass header.
         */
        contentContainerStyle={{ paddingBottom: 28 + insets.bottom }}
      >
        {/* Hero */}
        <View style={s.heroCard}>
          {/* Both branches grow by the header height, so a community with no cover
              does not show the gap the image hides. */}
          {community.coverUrl ? (
            <Image
              source={{ uri: community.coverUrl }}
              style={[s.cover, { height: 120 + H }]}
              contentFit="cover"
            />
          ) : (
            <View
              style={[s.cover, { height: 120 + H, backgroundColor: community.accent + "44" }]}
            />
          )}
          <View style={s.heroBody}>
            <View style={s.avatarRow}>
              <View style={s.avatarRing}>
                <Avatar name={community.name} uri={community.avatarUrl} size={72} />
              </View>
              <View style={s.actions}>
                {!isOwner ? (
                  <Touchable
                    onPress={onJoinToggle}
                    haptics={community.joined ? "warning" : "success"}
                    scaleTo={0.95}
                    accessibilityLabel={community.joined ? "Leave community" : "Join community"}
                    disabled={joining}
                    style={[s.actionBtn, community.joined ? s.actionSoft : s.actionPrimary]}
                  >
                    <Ionicons
                      name={community.joined ? "exit-outline" : "person-add-outline"}
                      size={15}
                      color={community.joined ? colors.text : "#fff"}
                    />
                    <Text style={[s.actionText, community.joined ? { color: colors.text } : { color: "#fff" }]}>
                      {joining ? "…" : community.joined ? "Leave" : "Join"}
                    </Text>
                  </Touchable>
                ) : null}
                {canManage ? (
                  <Touchable onPress={() => setAddOpen(true)} style={[s.actionBtn, s.actionSoft]}>
                    <Ionicons name="person-add-outline" size={15} color={colors.text} />
                    <Text style={[s.actionText, { color: colors.text }]}>Add</Text>
                  </Touchable>
                ) : null}
                <Touchable
                  onPress={() => router.push("/(tabs)/create")}
                  style={[s.actionBtn, s.actionPrimary]}
                >
                  <Ionicons name="create-outline" size={15} color="#fff" />
                  <Text style={[s.actionText, { color: "#fff" }]}>Post</Text>
                </Touchable>
              </View>
            </View>

            <View style={s.nameRow}>
              <Text style={s.name}>{community.name}</Text>
              {/* Before the owner chip: platform-run matters more to a visitor than
                  their own role does. */}
              {community.verified ? (
                <View style={s.officialChip}>
                  <Ionicons name="checkmark-circle" size={12} color={colors.blue} />
                  <Text style={s.officialChipText}>Official</Text>
                </View>
              ) : null}
              {isOwner ? (
                <View style={s.ownerChip}>
                  <Text style={s.ownerChipText}>Owner</Text>
                </View>
              ) : null}
            </View>
            <View style={s.metaRow}>
              <Meta icon="people-outline" text={`${memberCount} members`} highlight />
              <Meta
                icon={membership === "Public" ? "globe-outline" : "lock-closed-outline"}
                text={`${community.type ?? "Community"} · ${membership}`}
              />
              {community.location ? <Meta icon="location-outline" text={community.location} /> : null}
            </View>
            {community.blurb ? <Text style={s.blurb}>{community.blurb}</Text> : null}

            <View style={s.stats}>
              <Stat label="Members" value={String(memberCount || community.members || "0")} />
              <Stat label="Category" value={community.category || "—"} />
              <Stat label="Type" value={community.type || "—"} />
              <Stat label="Access" value={membership} />
            </View>
          </View>
        </View>

        <View style={s.tabBody}>
          {tab === "feed" && (
            <FeedTab communityName={community.name} isMember={isMember} />
          )}
          {tab === "chat" && (
            <ChatTab
              communityId={community.id}
              isUuid={isUuid}
              canChat={isMember}
              myId={myId}
              myName={myName}
              onNeedJoin={() => void onJoinToggle()}
            />
          )}
          {tab === "discussions" && (
            <DiscussionsTab
              communityId={community.id}
              isUuid={isUuid}
              myId={myId}
              canPost={isMember}
            />
          )}
          {tab === "members" && (
            <MembersTab
              members={members}
              canManage={canManage}
              myId={myId}
              communityId={community.id}
              onAdd={() => setAddOpen(true)}
              onChanged={async () => setMembers(await fetchCommunityMembers(community.id))}
            />
          )}
          {tab === "about" && (
            <AboutTab
              community={community}
              membership={membership}
              isOwner={isOwner}
              isMember={isMember}
              memberCount={memberCount}
              onEdit={() => setEditOpen(true)}
              onDelete={() => void onDelete()}
              onLeave={() => void onJoinToggle()}
            />
          )}
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title="Community"
        subtitle={community.name}
        icon={Users}
        tint="emerald"
        scrollY={scrollY}
        tabs={headerTabs}
        activeTab={tab}
        onTabChange={setTab}
        actions={
          <GlassHeaderAction
            name="ellipsis-horizontal"
            label="More"
            onPress={() => setMenuOpen(true)}
          />
        }
      />

      {/* More menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={s.menuBackdrop}>
          {/*
            Backdrop is a sibling of the card, not its parent. While it wrapped
            the card, taps on the card's padding and the gaps between rows
            bubbled up and dismissed the menu.
          */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
            accessibilityLabel="Dismiss menu"
          />
          <View style={s.menuCard}>
            {isOwner ? (
              <MenuItem
                icon="pencil-outline"
                label="Edit community"
                onPress={() => {
                  setMenuOpen(false);
                  setEditOpen(true);
                }}
              />
            ) : null}
            <MenuItem
              icon="link-outline"
              label="Copy invite link"
              onPress={() => {
                setMenuOpen(false);
                // Was hardcoded to unikbiz.app — the wrong domain, so the
                // "invite link" was dead. Canonical builder now owns the origin.
                void Share.share(
                  sharePayload({
                    title: community.name,
                    lines: [`Join ${community.name} on Unikbiz`],
                    url: shareUrls.community(communityPathSlug(community)),
                  }),
                );
              }}
            />
            <MenuItem
              glyph={shareIconFor("entity")}
              label="Share"
              onPress={() => {
                setMenuOpen(false);
                void onShare();
              }}
            />
            {isOwner ? (
              <MenuItem
                icon="trash-outline"
                label="Delete community"
                danger
                onPress={() => {
                  setMenuOpen(false);
                  void onDelete();
                }}
              />
            ) : null}
            <MenuItem icon="close" label="Cancel" onPress={() => setMenuOpen(false)} muted />
          </View>
        </View>
      </Modal>

      <EditModal
        open={editOpen}
        community={community}
        onClose={() => setEditOpen(false)}
        onSaved={(patch) => {
          setCommunity({ ...community, ...patch });
          setEditOpen(false);
        }}
      />

      <AddMembersModal
        open={addOpen}
        communityId={community.id}
        existingIds={new Set(members.map((m) => m.userId))}
        onClose={() => setAddOpen(false)}
        onAdded={async () => {
          setMembers(await fetchCommunityMembers(community.id));
          setAddOpen(false);
        }}
      />
    </View>
  );
}

/* ----------------------------- Sub-views -------------------------------- */

function Meta({ icon, text, highlight }: { icon: keyof typeof Ionicons.glyphMap; text: string; highlight?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.metaItem}>
      <Ionicons name={icon} size={13} color={highlight ? "#0E9F6E" : colors.muted} />
      <Text style={[s.metaText, highlight && { color: "#0E9F6E", fontWeight: "800" }]}>{text}</Text>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.stat}>
      <Text style={s.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

/** Accepts an Ionicons name or a reicon component (see components/ui/share-icon). */
function MenuItem({
  icon,
  glyph: Glyph,
  label,
  onPress,
  danger,
  muted,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  glyph?: ComponentType<ReiconProps>;
  label: string;
  onPress: () => void;
  danger?: boolean;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const tint = danger ? colors.danger : muted ? colors.muted : colors.text;

  return (
    <Touchable onPress={onPress} style={s.menuItem} accessibilityLabel={label}>
      {Glyph ? (
        <Glyph size={18} color={tint as string} weight="Outline" />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={tint} />
      ) : null}
      <Text style={[s.menuItemText, danger && { color: colors.danger }, muted && { color: colors.muted }]}>
        {label}
      </Text>
    </Touchable>
  );
}

function FeedTab({ communityName, isMember }: { communityName: string; isMember: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { me } = useSession();

  return (
    <View style={s.panel}>
      <Touchable
        onPress={() => router.push("/(tabs)/create")}
        style={s.composer}
      >
        <Avatar name={me?.name || "You"} uri={me?.avatarUrl} size={36} />
        <Text style={s.composerText}>Share an update with {communityName}…</Text>
        <Ionicons name="image-outline" size={20} color={colors.green} />
      </Touchable>
      <View style={s.emptyPanel}>
        <Ionicons name="newspaper-outline" size={28} color={colors.muted} />
        <Text style={s.emptyPanelTitle}>Community feed</Text>
        <Text style={s.emptyPanelCopy}>
          {isMember
            ? "Posts that mention this community appear here. Share an update from Create."
            : "Join this community to post and see member updates."}
        </Text>
      </View>
    </View>
  );
}

function ChatTab({
  communityId,
  isUuid,
  canChat,
  myId,
  myName,
  onNeedJoin,
}: {
  communityId: string;
  isUuid: boolean;
  canChat: boolean;
  myId: string | null;
  myName: string;
  onNeedJoin: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  // Cached per community so switching away from the Chat tab and back does not
  // re-resolve the channel and re-list every message.
  const CHAT_KEY = isUuid ? key("community-chat", communityId, myId) : null;
  const {
    data: chat,
    loading,
    refresh: load,
  } = useCached(
    CHAT_KEY,
    async () => {
      const ch = await ensureGeneralChannel(communityId);
      const msgs = ch ? await listChannelMessages(ch.id, myId) : [];
      return { channelId: ch?.id ?? null, messages: msgs };
    },
    { ttl: 15_000 },
  );
  const messages = chat?.messages ?? [];
  const channelId = chat?.channelId ?? null;

  /**
   * Optimistic send/rollback against the cached message list.
   *
   * No-ops before the first load lands, which is fine: send() is unreachable
   * until channelId resolves from that same payload.
   */
  const setMessages = useCallback(
    (fn: (prev: CommunityChatMessage[]) => CommunityChatMessage[]) => {
      if (!CHAT_KEY) return;
      update<{ channelId: string | null; messages: CommunityChatMessage[] }>(
        CHAT_KEY,
        (cur) => ({ ...cur, messages: fn(cur.messages) }),
      );
    },
    [CHAT_KEY],
  );

  async function send() {
    if (!channelId || !myId || !text.trim()) return;
    if (!canChat) return onNeedJoin();
    setSending(true);
    const body = text.trim();
    setText("");
    const optimistic: CommunityChatMessage = {
      id: `tmp_${Date.now()}`,
      channelId,
      authorId: myId,
      authorName: myName,
      text: body,
      createdAt: new Date().toISOString(),
      mine: true,
    };
    setMessages((m) => [...m, optimistic]);
    const res = await sendChannelMessage(channelId, myId, body);
    setSending(false);
    if (res.error) {
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
      toastError("Could not send", res.error);
      return;
    }
    if (res.id) {
      setMessages((m) => m.map((x) => (x.id === optimistic.id ? { ...x, id: res.id! } : x)));
    }
  }

  if (!canChat) {
    return (
      <View style={s.emptyPanel}>
        <Ionicons name="chatbubbles-outline" size={28} color={colors.muted} />
        <Text style={s.emptyPanelTitle}>Members only</Text>
        <Text style={s.emptyPanelCopy}>Join this community to use group chat.</Text>
        <Touchable onPress={onNeedJoin} style={s.primaryBtn} scaleTo={0.95} haptics="medium" accessibilityLabel="Join community">
          <Text style={s.primaryBtnText}>Join community</Text>
        </Touchable>
      </View>
    );
  }

  if (loading) return <ActivityIndicator color={colors.blue} style={{ marginTop: 24 }} />;

  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined} style={{ minHeight: 360 }}>
      <View style={s.chatBox}>
        <FlatList contentInsetAdjustmentBehavior="automatic"
          data={messages}
          keyExtractor={(m) => m.id}
          style={{ maxHeight: 320 }}
          contentContainerStyle={{ padding: 12, gap: 8 }}
          ListEmptyComponent={
            <Text style={s.chatEmpty}>No messages yet — say hello to the group.</Text>
          }
          renderItem={({ item }) => (
            <View style={[s.bubble, item.mine ? s.bubbleMine : s.bubbleOther]}>
              {!item.mine ? <Text style={s.bubbleAuthor}>{item.authorName}</Text> : null}
              <Text style={[s.bubbleText, item.mine && { color: "#fff" }]}>{item.text}</Text>
              <Text style={[s.bubbleTime, item.mine && { color: "rgba(255,255,255,0.7)" }]}>
                {communityRelTime(item.createdAt)}
              </Text>
            </View>
          )}
        />
        <View style={s.chatComposer}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message the group…"
            placeholderTextColor={colors.muted}
            style={s.chatInput}
            onSubmitEditing={() => void send()}
          />
          <Touchable onPress={() => void send()} disabled={sending || !text.trim()} style={s.sendBtn}>
            <Ionicons name="send" size={18} color="#fff" />
          </Touchable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function DiscussionsTab({
  communityId,
  isUuid,
  myId,
  canPost,
}: {
  communityId: string;
  isUuid: boolean;
  myId: string | null;
  canPost: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [compose, setCompose] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const {
    data: items = [],
    loading,
    refresh: load,
  } = useCached(
    isUuid ? key("community-discussions", communityId) : null,
    () => listDiscussions(communityId),
    { ttl: 30_000 },
  );

  async function post() {
    if (!myId) return toastInfo("Sign in required");
    setSaving(true);
    const res = await createDiscussion({ communityId, authorId: myId, title, body });
    setSaving(false);
    if (res.error) return toastError("Could not post", res.error);
    setCompose(false);
    setTitle("");
    setBody("");
    await load();
  }

  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Text style={s.panelTitle}>Discussions</Text>
        {canPost ? (
          <Touchable onPress={() => setCompose(true)} style={s.smallPrimary}>
            <Ionicons name="add" size={16} color="#fff" />
            <Text style={s.smallPrimaryText}>Start thread</Text>
          </Touchable>
        ) : null}
      </View>
      {loading ? (
        <ActivityIndicator color={colors.blue} />
      ) : items.length === 0 ? (
        <View style={s.emptyPanel}>
          <Text style={s.emptyPanelTitle}>No threads yet</Text>
          <Text style={s.emptyPanelCopy}>Start a discussion for the group.</Text>
        </View>
      ) : (
        items.map((d) => (
          <View key={d.id} style={s.discRow}>
            <View style={s.discTag}>
              <Text style={s.discTagText}>{d.tag || "Open"}</Text>
            </View>
            <Text style={s.discTitle}>{d.title}</Text>
            {d.body ? (
              <Text style={s.discBody} numberOfLines={2}>
                {d.body}
              </Text>
            ) : null}
            <Text style={s.discMeta}>
              {d.authorName} · {d.replyCount} replies · {communityRelTime(d.createdAt)}
            </Text>
          </View>
        ))
      )}

      <Modal visible={compose} transparent animationType="slide" onRequestClose={() => setCompose(false)}>
        <View style={s.modalBackdrop}>
          <View style={s.modalSheet}>
            <Text style={s.modalTitle}>Start a thread</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              placeholderTextColor={colors.muted}
              style={s.field}
            />
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder="What do you want to discuss?"
              placeholderTextColor={colors.muted}
              multiline
              style={[s.field, { minHeight: 100, textAlignVertical: "top" }]}
            />
            <View style={s.modalRow}>
              <Touchable onPress={() => setCompose(false)} style={s.modalCancel}>
                <Text style={s.modalCancelText}>Cancel</Text>
              </Touchable>
              <Touchable
                onPress={() => void post()}
                disabled={saving || !title.trim()}
                style={[s.modalSave, (!title.trim() || saving) && { opacity: 0.5 }]}
              >
                <Text style={s.modalSaveText}>{saving ? "Posting…" : "Post"}</Text>
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MembersTab({
  members,
  canManage,
  myId,
  communityId,
  onAdd,
  onChanged,
}: {
  members: CommunityMember[];
  canManage: boolean;
  myId: string | null;
  communityId: string;
  onAdd: () => void;
  onChanged: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const leadership = members.filter((m) => m.role !== "member");
  const rest = members.filter((m) => m.role === "member");

  async function remove(userId: string) {
    const ok = await confirm({
      title: "Remove member?",
      message: "They will lose access to this community.",
      confirmLabel: "Remove",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (!ok) return;
    const res = await removeCommunityMember(communityId, userId);
    if (res.error) toastError("Could not remove", res.error);
    else onChanged();
  }

  function list(title: string, rows: CommunityMember[]) {
    if (!rows.length) return null;
    return (
      <View style={{ marginBottom: 16 }}>
        <Text style={s.groupLabel}>{title}</Text>
        {rows.map((m) => (
          <View key={m.userId} style={s.memberRow}>
            <Avatar name={m.name} uri={m.avatarUrl} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.memberName}>{m.name}</Text>
              <Text style={s.memberMeta} numberOfLines={1}>
                {[m.role, m.company].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <View style={s.roleChip}>
              <Text style={s.roleChipText}>{m.role}</Text>
            </View>
            {canManage && m.userId !== myId && m.role !== "owner" ? (
              <Touchable onPress={() => remove(m.userId)} hitSlop={12} scaleTo={0.85} haptics="warning" accessibilityLabel="Remove member">
                <Ionicons name="close-circle" size={20} color={colors.muted} />
              </Touchable>
            ) : null}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Text style={s.panelTitle}>{members.length} members</Text>
        {canManage ? (
          <Touchable onPress={onAdd} style={s.smallPrimary}>
            <Ionicons name="person-add-outline" size={15} color="#fff" />
            <Text style={s.smallPrimaryText}>Add</Text>
          </Touchable>
        ) : null}
      </View>
      {members.length === 0 ? (
        <View style={s.emptyPanel}>
          <Text style={s.emptyPanelTitle}>No members yet</Text>
        </View>
      ) : (
        <>
          {list("Leadership", leadership)}
          {list("Members", rest)}
        </>
      )}
    </View>
  );
}

function AboutTab({
  community,
  membership,
  isOwner,
  isMember,
  memberCount,
  onEdit,
  onDelete,
  onLeave,
}: {
  community: Community;
  membership: string;
  isOwner: boolean;
  isMember: boolean;
  memberCount: number;
  onEdit: () => void;
  onDelete: () => void;
  onLeave: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const rules = [
    "Be respectful — no personal attacks or spam.",
    "Share real business value: leads, knowledge, intros.",
    "No unsolicited DMs or hard selling without consent.",
    "Verify claims when posting RFQs or offers.",
    "Report scams — moderators act quickly.",
  ];

  return (
    <View style={s.panel}>
      <Text style={s.panelTitle}>About this community</Text>
      <Text style={s.aboutBody}>{community.blurb || "No description yet."}</Text>
      <View style={s.aboutGrid}>
        <AboutCell k="Type" v={community.type || "Industry"} />
        <AboutCell k="Membership" v={membership} />
        <AboutCell k="Location" v={community.location || "Pan-India"} />
        <AboutCell k="Members" v={String(memberCount)} />
      </View>

      <Text style={[s.panelTitle, { marginTop: 18 }]}>Community rules</Text>
      {rules.map((r, i) => (
        <Text key={i} style={s.rule}>
          {i + 1}. {r}
        </Text>
      ))}

      <Text style={[s.panelTitle, { marginTop: 18 }]}>Moderation</Text>
      <View style={s.chipRow}>
        {["AI spam detection", "Approval on join", "Keyword filters", "Verified-first", "Audit logs"].map(
          (t) => (
            <View key={t} style={s.softChip}>
              <Text style={s.softChipText}>{t}</Text>
            </View>
          ),
        )}
      </View>

      {isOwner ? (
        <View style={s.aboutActions}>
          <Touchable onPress={onEdit} style={s.secondaryBtn}>
            <Text style={s.secondaryBtnText}>Edit community</Text>
          </Touchable>
          <Touchable onPress={onDelete} style={[s.secondaryBtn, { borderColor: colors.danger }]}>
            <Text style={[s.secondaryBtnText, { color: colors.danger }]}>Delete</Text>
          </Touchable>
        </View>
      ) : isMember ? (
        <Touchable onPress={onLeave} style={[s.secondaryBtn, { marginTop: 16 }]} scaleTo={0.96} haptics="warning" accessibilityLabel="Leave community">
          <Text style={s.secondaryBtnText}>Leave community</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

function AboutCell({ k, v }: { k: string; v: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.aboutCell}>
      <Text style={s.aboutKey}>{k}</Text>
      <Text style={s.aboutVal}>{v}</Text>
    </View>
  );
}

function EditModal({
  open,
  community,
  onClose,
  onSaved,
}: {
  open: boolean;
  community: Community;
  onClose: () => void;
  onSaved: (p: Partial<Community>) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [name, setName] = useState(community.name);
  const [blurb, setBlurb] = useState(community.blurb || "");
  const [category, setCategory] = useState(community.category || "");
  const [location, setLocation] = useState(community.location || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(community.name);
      setBlurb(community.blurb || "");
      setCategory(community.category || "");
      setLocation(community.location || "");
    }
  }, [open, community]);

  async function save() {
    // Never save an empty name — it would blank the community's title in the DB.
    if (!name.trim()) return toastError("Name required", "Give the community a name.");
    setSaving(true);
    const patch = { name: name.trim(), blurb, category, location };
    const res = await updateCommunityRemote(community.id, patch);
    setSaving(false);
    if (res.error) return toastError("Could not save", res.error);
    onSaved(patch);
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalBackdrop}>
        <View style={s.modalSheet}>
          <Text style={s.modalTitle}>Edit community</Text>
          {/* Photos — crop + upload, exact web sizes (avatar 512², cover 1500×500) */}
          <View style={{ gap: 12, marginBottom: 12 }}>
            <PhotoField
              slot="community_cover"
              kind="cover"
              label="Cover"
              url={community.coverUrl}
              onChange={(url) => {
                onSaved({ coverUrl: url });
                void updateCommunityRemote(community.id, { coverUrl: url });
              }}
            />
            <PhotoField
              slot="community_avatar"
              kind="avatar-rounded"
              label="Community photo"
              url={community.avatarUrl}
              name={community.name}
              onChange={(url) => {
                onSaved({ avatarUrl: url });
                void updateCommunityRemote(community.id, { avatarUrl: url });
              }}
            />
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={colors.muted} style={s.field} />
          <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={colors.muted} style={s.field} />
          <TextInput value={location} onChangeText={setLocation} placeholder="Location" placeholderTextColor={colors.muted} style={s.field} />
          <TextInput
            value={blurb}
            onChangeText={setBlurb}
            placeholder="Description"
            placeholderTextColor={colors.muted}
            multiline
            style={[s.field, { minHeight: 90, textAlignVertical: "top" }]}
          />
          <View style={s.modalRow}>
            <Touchable onPress={onClose} style={s.modalCancel}>
              <Text style={s.modalCancelText}>Cancel</Text>
            </Touchable>
            <Touchable
              onPress={() => void save()}
              disabled={saving || !name.trim()}
              style={[s.modalSave, (saving || !name.trim()) && { opacity: 0.5 }]}
            >
              <Text style={s.modalSaveText}>{saving ? "Saving…" : "Save"}</Text>
            </Touchable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AddMembersModal({
  open,
  communityId,
  existingIds,
  onClose,
  onAdded,
}: {
  open: boolean;
  communityId: string;
  existingIds: Set<string>;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: string; name: string; company?: string; avatarUrl?: string }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void searchProfiles(q).then(setHits);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  async function add(userId: string) {
    setBusy(true);
    const res = await addCommunityMember(communityId, userId, "member");
    setBusy(false);
    if (res.error) toastError("Could not add", res.error);
    else onAdded();
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalBackdrop}>
        <View style={[s.modalSheet, { maxHeight: "75%" }]}>
          <Text style={s.modalTitle}>Add members</Text>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search people by name…"
            placeholderTextColor={colors.muted}
            style={s.field}
            autoFocus
          />
          <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ maxHeight: 280 }}>
            {hits
              .filter((h) => !existingIds.has(h.id))
              .map((h) => (
                <Touchable
                  key={h.id}
                  disabled={busy}
                  onPress={() => void add(h.id)}
                  style={s.memberRow}
                >
                  <Avatar name={h.name} uri={h.avatarUrl} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.memberName}>{h.name}</Text>
                    {h.company ? <Text style={s.memberMeta}>{h.company}</Text> : null}
                  </View>
                  <Ionicons name="add-circle" size={24} color={colors.blue} />
                </Touchable>
              ))}
            {q.trim().length >= 2 && hits.filter((h) => !existingIds.has(h.id)).length === 0 ? (
              <Text style={s.chatEmpty}>No matches</Text>
            ) : null}
          </ScrollView>
          <Touchable onPress={onClose} style={[s.modalCancel, { marginTop: 12 }]}>
            <Text style={s.modalCancelText}>Close</Text>
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------------------- Styles -------------------------------- */

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center" },
  missingTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 16 },
  heroCard: {
    marginHorizontal: 12,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cover: { height: 120, width: "100%", backgroundColor: colors.softBlue },
  heroBody: { padding: 14 },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: -40,
    marginBottom: 10,
  },
  avatarRing: {
    borderRadius: 22,
    borderWidth: 3,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "flex-end", maxWidth: "62%" },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
  },
  actionPrimary: { backgroundColor: colors.blue },
  actionSoft: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  actionText: { fontWeight: "800", fontSize: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  name: { color: colors.text, fontSize: 22, fontWeight: "800" },
  ownerChip: {
    backgroundColor: colors.softGold,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  ownerChipText: { color: "#B45309", fontWeight: "800", fontSize: 11 },
  officialChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  officialChipText: { color: colors.blue, fontWeight: "800", fontSize: 11 },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  blurb: { color: colors.text, fontSize: 14, lineHeight: 21, marginTop: 10 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 14,
    paddingTop: 12,
  },
  stat: { width: "25%", paddingVertical: 4 },
  statValue: { color: colors.text, fontWeight: "800", fontSize: 14 },
  statLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 2 },
  tabBody: { paddingTop: 14 },
  panel: { paddingHorizontal: 14, paddingTop: 8 },
  panelHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  panelTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 12,
  },
  composerText: { flex: 1, color: colors.muted, fontSize: 14 },
  emptyPanel: {
    alignItems: "center",
    padding: 28,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyPanelTitle: { color: colors.text, fontWeight: "800", marginTop: 10, fontSize: 14 },
  emptyPanelCopy: {
    color: colors.muted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 18,
    fontSize: 14,
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800" },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    flex: 1,
  },
  secondaryBtnText: { color: colors.text, fontWeight: "800" },
  smallPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blue,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  smallPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  chatBox: {
    marginHorizontal: 14,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  chatEmpty: { color: colors.muted, textAlign: "center", padding: 20, fontSize: 14 },
  bubble: { maxWidth: "82%", borderRadius: 14, padding: 10 },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: colors.blue },
  bubbleOther: { alignSelf: "flex-start", backgroundColor: colors.bg },
  bubbleAuthor: { color: colors.blue, fontSize: 11, fontWeight: "800", marginBottom: 2 },
  bubbleText: { color: colors.text, fontSize: 14, lineHeight: 19 },
  bubbleTime: { color: colors.muted, fontSize: 11, marginTop: 4, fontWeight: "600" },
  chatComposer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: 10,
  },
  chatInput: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
    color: colors.text,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  discRow: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 10,
  },
  discTag: {
    alignSelf: "flex-start",
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  discTagText: { color: colors.blue, fontSize: 11, fontWeight: "800" },
  discTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  discBody: { color: colors.muted, marginTop: 4, fontSize: 14, lineHeight: 18 },
  discMeta: { color: colors.muted, fontSize: 11, marginTop: 8, fontWeight: "600" },
  groupLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
    textTransform: "uppercase",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  memberName: { color: colors.text, fontWeight: "800", fontSize: 14 },
  memberMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  roleChip: {
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleChipText: { color: colors.muted, fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  aboutBody: { color: colors.text, fontSize: 14, lineHeight: 21, marginTop: 8 },
  aboutGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 14, gap: 10 },
  aboutCell: {
    width: "47%",
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  aboutKey: { color: colors.muted, fontSize: 11, fontWeight: "800" },
  aboutVal: { color: colors.text, fontWeight: "800", marginTop: 4, fontSize: 14 },
  rule: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  softChip: {
    backgroundColor: colors.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  softChipText: { color: colors.blue, fontSize: 11, fontWeight: "800" },
  aboutActions: { flexDirection: "row", gap: 10, marginTop: 18 },
  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.4)",
    justifyContent: "flex-end",
    padding: 16,
  },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  menuItemText: { color: colors.text, fontWeight: "700", fontSize: 14 },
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
  modalTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 12 },
  field: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: colors.text,
    backgroundColor: colors.bg,
    marginBottom: 10,
    fontSize: 14,
  },
  modalRow: { flexDirection: "row", gap: 10, marginTop: 4 },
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
