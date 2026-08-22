/**
 * X-style compose: search people, pick one, open (or create) the DM.
 * Recent inbox peers sit above results so starting a chat does not dump
 * the member on Directory.
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, XCircle } from "@/components/ui/app-icon";
import { router } from "expo-router";

import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { ensureDmConversation } from "@/lib/chat";
import { toastError } from "@/lib/feedback";
import { liveSearch, type SearchHit } from "@/lib/search";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export type SuggestedPeer = {
  id: string;
  name: string;
  avatarUrl?: string | null;
  subtitle?: string;
};

export function NewMessageSheet({
  visible,
  onClose,
  selfId,
  suggested,
}: {
  visible: boolean;
  onClose: () => void;
  selfId: string | null;
  suggested: SuggestedPeer[];
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setQuery("");
      setHits([]);
      setOpeningId(null);
    }
  }, [visible]);

  useEffect(() => {
    const q = query.trim();
    if (!visible || q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void liveSearch(q, { selfId, limitPerKind: 10 }).then((res) => {
        if (!alive) return;
        setSearching(false);
        setHits(res.byKind.person.filter((hit) => hit.id !== selfId));
      });
    }, 220);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, selfId, visible]);

  async function openPeer(peerId: string) {
    if (!peerId || openingId) return;
    setOpeningId(peerId);
    const res = await ensureDmConversation(peerId);
    setOpeningId(null);
    if (res.error || !res.conversationId) {
      toastError("Could not start chat", res.error);
      return;
    }
    onClose();
    router.push(`/chat/${encodeURIComponent(res.conversationId)}` as never);
  }

  const q = query.trim();
  const showSuggested = q.length < 2 && suggested.length > 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[s.page, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={s.top}>
          <Touchable onPress={onClose} hitSlop={10} haptics="selection" accessibilityLabel="Close">
            <Text style={s.cancel}>Cancel</Text>
          </Touchable>
          <Text style={s.title}>New message</Text>
          <View style={{ width: 58 }} />
        </View>

        <View style={s.search}>
          <Search size={16} color={colors.muted as string} strokeWidth={2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search people"
            placeholderTextColor={colors.muted3 as string}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            style={s.input}
          />
          {query.length > 0 ? (
            <Touchable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
              <XCircle size={18} color={colors.muted as string} strokeWidth={2} />
            </Touchable>
          ) : null}
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          {showSuggested ? (
            <>
              <Text style={s.section}>Suggested</Text>
              {suggested.map((peer) => (
                <PersonRow
                  key={peer.id}
                  name={peer.name}
                  subtitle={peer.subtitle}
                  avatarUrl={peer.avatarUrl}
                  busy={openingId === peer.id}
                  onPress={() => void openPeer(peer.id)}
                />
              ))}
            </>
          ) : null}

          {q.length >= 2 ? (
            <>
              <Text style={s.section}>People</Text>
              {searching ? (
                <ActivityIndicator style={{ marginTop: 18 }} color={colors.blue as string} />
              ) : hits.length === 0 ? (
                <Text style={s.empty}>No people match “{q}”.</Text>
              ) : (
                hits.map((hit) => (
                  <PersonRow
                    key={hit.id}
                    name={hit.title}
                    subtitle={hit.subtitle}
                    avatarUrl={hit.imageUrl}
                    busy={openingId === hit.id}
                    onPress={() => void openPeer(hit.id)}
                  />
                ))
              )}
            </>
          ) : null}

          {q.length < 2 && suggested.length === 0 ? (
            <Text style={s.empty}>Search a name to start a conversation.</Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function PersonRow({
  name,
  subtitle,
  avatarUrl,
  busy,
  onPress,
}: {
  name: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  busy: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Touchable
      onPress={onPress}
      disabled={busy}
      scaleTo={0.99}
      dimTo={0.7}
      style={s.row}
      accessibilityLabel={`Message ${name}`}
    >
      <Avatar name={name} uri={avatarUrl} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.name} numberOfLines={1}>
          {name}
        </Text>
        {subtitle ? (
          <Text style={s.sub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {busy ? <ActivityIndicator size="small" /> : null}
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.bg,
  },
  top: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  cancel: {
    color: c.blue,
    fontSize: 16,
    fontWeight: "600" as const,
    width: 58,
  },
  title: {
    color: c.text,
    fontSize: 17,
    fontWeight: "800" as const,
    letterSpacing: -0.3,
  },
  search: {
    marginHorizontal: 16,
    marginBottom: 8,
    minHeight: 42,
    paddingHorizontal: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  input: {
    flex: 1,
    color: c.text,
    fontSize: 16,
    paddingVertical: 10,
  },
  section: {
    marginTop: 16,
    marginBottom: 4,
    paddingHorizontal: 16,
    color: c.muted,
    fontSize: 13,
    fontWeight: "800" as const,
  },
  empty: {
    marginTop: 24,
    paddingHorizontal: 16,
    color: c.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  row: {
    minHeight: 64,
    paddingHorizontal: 16,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  name: {
    color: c.text,
    fontSize: 16,
    fontWeight: "700" as const,
  },
  sub: {
    marginTop: 2,
    color: c.muted,
    fontSize: 13,
  },
}));
