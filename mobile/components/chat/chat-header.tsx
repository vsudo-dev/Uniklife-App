/**
 * The thread header, and the selection bar it turns into.
 *
 * One component for three kinds of conversation. A direct thread names a
 * person and opens their profile; a group or channel names itself, carries its
 * kind marker and its programme pill, and opens the members sheet instead —
 * because "who is in here" is the question a room raises and "who is this
 * person" is the one a one-to-one does.
 */
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
  CheckCircle,
  ChevronLeft,
  Copy,
  InfoCircle,
  Sparkles,
  Trash,
  Users,
  VolumeX,
  X,
} from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { GlassSurface } from "@/components/glass-surface";
import { TypingDots } from "@/components/typing-dots";
import { Touchable } from "@/components/ui/press";
import { ConversationKindMarker, ProgrammeBadge } from "@/components/chat/badges";
import { useChatStyles } from "@/components/chat/styles";
import type { ChatMsg, ConversationDetail } from "@/lib/chat";
import { useTheme } from "@/providers/theme-provider";

export function ChatHeader({
  topInset,
  title,
  avatarUrl,
  detail,
  isAgent,
  agentTyping,
  selected,
  onClearSelection,
  onCopy,
  onDelete,
  onBack,
  onOpenIdentity,
}: {
  topInset: number;
  title: string;
  avatarUrl?: string;
  /** Null while the thread is still resolving, and for synthetic agent threads. */
  detail: ConversationDetail | null;
  isAgent: boolean;
  agentTyping: boolean;
  selected: ChatMsg | null;
  onClearSelection: () => void;
  onCopy: (m: ChatMsg) => void;
  onDelete: (m: ChatMsg) => void;
  onBack: () => void;
  /** Profile for a direct thread, members sheet for a group or channel. */
  onOpenIdentity: () => void;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const kind = detail?.kind ?? "direct";
  const room = kind === "group" || kind === "channel";

  const subtitle = (() => {
    if (isAgent) return "Uniklife agent";
    if (room) {
      const people =
        detail && detail.memberCount > 0
          ? detail.memberCount === 1
            ? "1 member"
            : `${detail.memberCount} members`
          : "";
      const mode = kind === "channel" ? "Announcements" : "Group";
      return [mode, people].filter(Boolean).join(" · ");
    }
    return "Tap to view profile";
  })();

  return (
    <GlassSurface>
      {selected ? (
        <Animated.View
          entering={FadeIn.duration(140)}
          style={[s.header, { paddingTop: Math.max(topInset, 8) }]}
        >
          <Touchable
            onPress={onClearSelection}
            style={s.headerBtn}
            hitSlop={12}
            scaleTo={0.85}
            accessibilityLabel="Clear selection"
          >
            <X size={22} color={colors.text as string} weight="Outline" />
          </Touchable>
          <Text style={s.selCount}>1 selected</Text>
          <View style={s.selActions}>
            {selected.kind === "text" && !!selected.text && !selected.audioUrl ? (
              <Touchable
                onPress={() => onCopy(selected)}
                style={s.headerBtn}
                hitSlop={12}
                scaleTo={0.85}
                accessibilityLabel="Copy message"
              >
                <Copy size={20} color={colors.text as string} weight="Outline" />
              </Touchable>
            ) : null}
            {selected.from === "me" && !selected.deleted ? (
              <Touchable
                onPress={() => onDelete(selected)}
                style={[s.headerBtn, s.headerDangerBtn]}
                hitSlop={12}
                scaleTo={0.85}
                haptics="warning"
                accessibilityLabel="Delete for everyone"
              >
                <Trash size={20} color={colors.danger as string} weight="Outline" />
              </Touchable>
            ) : null}
          </View>
        </Animated.View>
      ) : (
        <View style={[s.header, { paddingTop: Math.max(topInset, 8) }]}>
          <Touchable
            onPress={onBack}
            style={s.headerBtn}
            hitSlop={12}
            scaleTo={0.85}
            haptics="selection"
            accessibilityLabel="Back"
          >
            <ChevronLeft size={24} color={colors.text as string} weight="Outline" />
          </Touchable>

          <Touchable
            style={s.identity}
            scaleTo={1}
            dimTo={0.6}
            accessibilityLabel={room ? `${title} — members` : `Open ${title}`}
            onPress={onOpenIdentity}
          >
            <View>
              <Avatar name={title} uri={avatarUrl} size={40} rounded={room} />
              {isAgent ? (
                <View style={s.headerAgentMarker}>
                  <Sparkles size={9} color={colors.white as string} strokeWidth={2} />
                </View>
              ) : (
                <ConversationKindMarker kind={kind} size={18} />
              )}
            </View>
            <View style={s.identityMeta}>
              <View style={s.nameRow}>
                <Text style={s.headerName} numberOfLines={1}>
                  {title}
                </Text>
                <ProgrammeBadge programme={detail?.programme} />
                {!room && detail?.peer?.verified ? (
                  <CheckCircle size={14} color={colors.blue as string} weight="Filled" />
                ) : null}
                {detail?.muted ? (
                  <VolumeX size={13} color={colors.muted3 as string} weight="Outline" />
                ) : null}
              </View>
              {/* Mid-reply the status line says so and nothing else — the same
                  swap every messenger makes. */}
              {agentTyping ? (
                <View style={s.headerTyping}>
                  <TypingDots color={colors.blue as string} size={5} />
                  <Text style={s.headerTypingText}>typing…</Text>
                </View>
              ) : (
                <Text style={s.headerSub} numberOfLines={1}>
                  {!room && !isAgent
                    ? detail?.peer?.company || detail?.peer?.role || subtitle
                    : subtitle}
                </Text>
              )}
            </View>
          </Touchable>

          {isAgent ? (
            <View style={s.headerBtn} />
          ) : (
            <Touchable
              style={s.headerBtn}
              hitSlop={12}
              scaleTo={0.85}
              accessibilityLabel={room ? "Members and settings" : "View profile"}
              onPress={onOpenIdentity}
            >
              {room ? (
                <Users size={22} color={colors.muted as string} weight="Outline" />
              ) : (
                <InfoCircle size={22} color={colors.muted as string} weight="Outline" />
              )}
            </Touchable>
          )}
        </View>
      )}
    </GlassSurface>
  );
}
