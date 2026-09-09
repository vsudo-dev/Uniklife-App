/**
 * Pick people — for a new group, and for adding to an existing one.
 *
 * One component for both, because "who goes in" is the same question in both
 * places and two pickers would drift. `excludeIds` is what keeps the add-people
 * flow from offering the forty members already in the room.
 */
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, View } from "react-native";
import { Search, X } from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { useChatStyles } from "@/components/chat/styles";
import { liveSearch, type SearchHit } from "@/lib/search";
import { useTheme } from "@/providers/theme-provider";

export type PickedPerson = { id: string; name: string; avatarUrl?: string };

export function MemberPicker({
  selfId,
  excludeIds,
  picked,
  onPickedChange,
  placeholder = "Search people",
}: {
  selfId: string | null;
  excludeIds: string[];
  picked: PickedPerson[];
  onPickedChange: (next: PickedPerson[]) => void;
  placeholder?: string;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const excluded = useMemo(
    () => new Set([...excludeIds, ...(selfId ? [selfId] : [])]),
    [excludeIds, selfId],
  );

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void liveSearch(q, { selfId, limitPerKind: 12 }).then((res) => {
        if (!alive) return;
        setSearching(false);
        setHits(res.byKind.person.filter((hit) => !excluded.has(hit.id)));
      });
    }, 220);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, selfId, excluded]);

  function toggle(hit: SearchHit) {
    if (picked.some((p) => p.id === hit.id)) {
      onPickedChange(picked.filter((p) => p.id !== hit.id));
      return;
    }
    onPickedChange([...picked, { id: hit.id, name: hit.title, avatarUrl: hit.imageUrl }]);
  }

  return (
    <View>
      <View style={[s.sheetField, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
        <Search size={16} color={colors.muted as string} strokeWidth={2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
          placeholderTextColor={colors.muted3}
          style={{ flex: 1, color: colors.text as string, fontSize: 14 }}
          autoCorrect={false}
        />
        {searching ? <ActivityIndicator size="small" color={colors.blue} /> : null}
      </View>

      {picked.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pickedRow}>
          {picked.map((p) => (
            <Touchable
              key={p.id}
              style={s.pickedChip}
              onPress={() => onPickedChange(picked.filter((x) => x.id !== p.id))}
              haptics="selection"
              accessibilityLabel={`Remove ${p.name}`}
            >
              <Avatar name={p.name} uri={p.avatarUrl} size={24} />
              <Text style={s.pickedText} numberOfLines={1}>
                {p.name}
              </Text>
              <X size={13} color={colors.muted as string} weight="Outline" />
            </Touchable>
          ))}
        </ScrollView>
      ) : null}

      {query.trim().length >= 2 && !searching && hits.length === 0 ? (
        <Text style={s.sheetEmpty}>Nobody by that name.</Text>
      ) : null}

      {hits.map((hit) => {
        const on = picked.some((p) => p.id === hit.id);
        return (
          <Touchable
            key={hit.id}
            style={s.memberRow}
            onPress={() => toggle(hit)}
            haptics="selection"
            selected={on}
            accessibilityLabel={hit.title}
          >
            <Avatar name={hit.title} uri={hit.imageUrl} size={42} />
            <View style={s.memberBody}>
              <Text style={s.memberName} numberOfLines={1}>
                {hit.title}
              </Text>
              {hit.subtitle ? (
                <Text style={s.memberMeta} numberOfLines={1}>
                  {hit.subtitle}
                </Text>
              ) : null}
            </View>
            <View style={[s.memberBtn, on && { backgroundColor: colors.blue as string }]}>
              <Text
                style={[
                  s.rolePillText,
                  { color: on ? (colors.white as string) : (colors.muted as string) },
                ]}
              >
                {on ? "✓" : "+"}
              </Text>
            </View>
          </Touchable>
        );
      })}
    </View>
  );
}
