"use client";

/**
 * Global search, reachable from any screen.
 *
 * WHAT WAS MISSING
 *
 * Search coverage on mobile was already a superset of web's — profiles, businesses,
 * products, RFQs, communities, events and courses — but you could only reach it by
 * navigating TO it (Explore, or /search). Web mounts a CommandPalette on ⌘K that opens
 * over whatever you are looking at. That difference in REACH is what made mobile search
 * feel worse despite searching more.
 *
 * Mobile has no keyboard shortcut, so reach comes from the search controls already in
 * the chrome: they now open this overlay in place instead of pushing a route. Opening
 * over the current screen rather than navigating matters — search is usually a detour,
 * and a detour should not cost you your place in the feed.
 *
 * The /search route stays. It is a deep-linkable destination and the overlay is not;
 * both call the same liveSearch(), so there is one search implementation, not two.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { AppIcon, Search, XCircle, ChevronRight } from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSession } from "@/providers/session-provider";
import { haptic } from "@/lib/haptics";
import { liveSearch, type SearchHit, type SearchKind, type SearchResults } from "@/lib/search";
import { useSurfaces } from "@/lib/surfaces";

type Ctx = { openSearch: (seed?: string) => void };
const SearchCtx = createContext<Ctx | null>(null);

/** Grouping order — what a business owner is most often looking for, first. */
const ORDER: SearchKind[] = [
  "business",
  "person",
  "community",
  "event",
  "course",
];

const LABEL: Record<SearchKind, string> = {
  business: "Businesses",
  person: "People",
  community: "Communities",
  event: "Events",
  course: "Courses",
};

const ICON: Record<SearchKind, string> = {
  business: "business-outline",
  person: "person-outline",
  community: "people-outline",
  event: "calendar-outline",
  course: "school-outline",
};

/** Section header or hit, flattened so one FlatList renders the whole grouped list. */
type Row = { type: "header"; kind: SearchKind } | { type: "hit"; hit: SearchHit };

export function SearchProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const { session } = useSession();
  const selfId = session?.user?.id ?? null;

  const openSearch = useCallback((seed?: string) => {
    setQ(seed ?? "");
    setResults(null);
    setOpen(true);
    // Autofocus after the modal has actually mounted; focusing during the same frame
    // is dropped on Android and leaves the user staring at a keyboardless field.
    setTimeout(() => inputRef.current?.focus(), 120);
  }, []);

  const close = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
  }, []);

  /**
   * Debounced query.
   *
   * 220ms rather than firing per keystroke: liveSearch fans out to seven tables, so
   * an un-debounced field would issue a dozen multi-table round trips for one word.
   * The generation ref discards a slow early response that lands after a later one —
   * otherwise typing "steel" could end up showing results for "ste".
   */
  const surfaces = useSurfaces();
  const gen = useRef(0);
  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    if (query.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    const mine = ++gen.current;
    setLoading(true);
    const timer = setTimeout(() => {
      void liveSearch(query, { selfId, limitPerKind: 4, communities: surfaces.communities }).then((r) => {
        if (mine !== gen.current) return;
        setResults(r);
        setLoading(false);
      });
    }, 220);
    return () => clearTimeout(timer);
  }, [q, open, selfId, surfaces.communities]);

  const rows = useMemo<Row[]>(() => {
    if (!results) return [];
    const out: Row[] = [];
    for (const kind of ORDER) {
      const hits = results.byKind[kind] ?? [];
      if (hits.length === 0) continue;
      out.push({ type: "header", kind });
      for (const hit of hits) out.push({ type: "hit", hit });
    }
    return out;
  }, [results]);

  const go = useCallback(
    (hit: SearchHit) => {
      haptic("selection");
      close();
      // After the modal is gone, so the push does not animate behind a dismissing
      // overlay.
      setTimeout(() => router.push(hit.href as never), 80);
    },
    [close],
  );

  const value = useMemo<Ctx>(() => ({ openSearch }), [openSearch]);

  return (
    <SearchCtx.Provider value={value}>
      {children}
      <SearchOverlay
        open={open}
        q={q}
        setQ={setQ}
        rows={rows}
        loading={loading}
        error={results?.error}
        onClose={close}
        onPick={go}
        inputRef={inputRef}
      />
    </SearchCtx.Provider>
  );
}

export function useSearchOverlay(): Ctx {
  const ctx = useContext(SearchCtx);
  // A no-op rather than a throw: a screen rendered outside the provider (a test, a
  // detached preview) should still render, just without global search.
  return ctx ?? { openSearch: () => {} };
}

function SearchOverlay({
  open,
  q,
  setQ,
  rows,
  loading,
  error,
  onClose,
  onPick,
  inputRef,
}: {
  open: boolean;
  q: string;
  setQ: (v: string) => void;
  rows: Row[];
  loading: boolean;
  error?: string;
  onClose: () => void;
  onPick: (hit: SearchHit) => void;
  inputRef: React.RefObject<TextInput | null>;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const typed = q.trim().length >= 2;

  return (
    <Modal visible={open} animationType="fade" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={[s.sheet, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={s.bar}>
          <View style={s.field}>
            <Search size={18} color={colors.muted3 as string} strokeWidth={2} />
            <TextInput
              ref={inputRef}
              value={q}
              onChangeText={setQ}
              placeholder="Search businesses, products, people…"
              placeholderTextColor={colors.muted3 as string}
              style={s.input}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {q.length > 0 ? (
              <Touchable onPress={() => setQ("")} hitSlop={8} accessibilityLabel="Clear">
                <XCircle size={18} color={colors.muted3 as string} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>
          <Touchable onPress={onClose} hitSlop={8} accessibilityLabel="Close search">
            <Text style={s.cancel}>Cancel</Text>
          </Touchable>
        </View>

        {error ? <Text style={s.error}>{error}</Text> : null}

        {!typed ? (
          <View style={s.hintWrap}>
            <Text style={s.hint}>
              Search across businesses, products, requirements, people, communities,
              events and courses.
            </Text>
          </View>
        ) : loading && rows.length === 0 ? (
          <ActivityIndicator color={colors.blue as string} style={{ marginTop: 28 }} />
        ) : rows.length === 0 ? (
          <View style={s.hintWrap}>
            {/* Names what was searched, so an empty result is information rather than
                a dead end. */}
            <Text style={s.hint}>No matches for “{q.trim()}”.</Text>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r, i) => (r.type === "header" ? `h-${r.kind}` : `${r.hit.kind}-${r.hit.id}-${i}`)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
            renderItem={({ item }) =>
              item.type === "header" ? (
                <Text style={s.section}>{LABEL[item.kind]}</Text>
              ) : (
                <Touchable
                  style={s.row}
                  onPress={() => onPick(item.hit)}
                  scaleTo={1}
                  dimTo={0.6}
                  accessibilityLabel={item.hit.title}
                >
                  {item.hit.imageUrl || item.hit.kind === "person" || item.hit.kind === "business" ? (
                    <Avatar name={item.hit.title} uri={item.hit.imageUrl} size={36} />
                  ) : (
                    <View style={s.rowIcon}>
                      <AppIcon
                        name={ICON[item.hit.kind]}
                        size={17}
                        color={colors.blue as string}
                        strokeWidth={2}
                      />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.rowTitle} numberOfLines={1}>
                      {item.hit.title}
                    </Text>
                    {item.hit.subtitle ? (
                      <Text style={s.rowSub} numberOfLines={1}>
                        {item.hit.subtitle}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight size={15} color={colors.muted3 as string} strokeWidth={2} />
                </Touchable>
              )
            }
          />
        )}
      </View>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close search" />
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  // Anchored to the top rather than centred: the field must land under the thumb's
  // reach of the keyboard that is about to appear, not behind it.
  sheet: {
    backgroundColor: c.bg,
    paddingHorizontal: 12,
    paddingBottom: 8,
    maxHeight: "82%",
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
  },
  backdrop: { flex: 1, backgroundColor: c.overlay },
  bar: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, paddingVertical: 8 },
  field: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: c.card2,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    paddingHorizontal: 12,
    height: 44,
  },
  input: { flex: 1, fontSize: 15, color: c.text, paddingVertical: 0 },
  cancel: { fontSize: 14, fontWeight: "700" as const, color: c.blue },
  error: { color: c.danger, fontSize: 12, paddingHorizontal: 4, paddingBottom: 6 },
  hintWrap: { paddingHorizontal: 6, paddingVertical: 22 },
  hint: { fontSize: 13, lineHeight: 19, color: c.muted },
  section: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    color: c.muted3,
    paddingHorizontal: 6,
    paddingTop: 14,
    paddingBottom: 6,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 6,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softBlue,
  },
  rowTitle: { fontSize: 14.5, fontWeight: "700" as const, color: c.text },
  rowSub: { fontSize: 12, color: c.muted, marginTop: 1 },
}));
