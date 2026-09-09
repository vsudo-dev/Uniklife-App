/**
 * The two marks that tell conversations apart at a glance.
 *
 * A cohort group and an announcements channel for the same programme have
 * almost the same name, and both sit in the same inbox as forty direct chats.
 * The kind marker says which of the three a row is; the programme pill says
 * which cohort it belongs to. Neither is decoration — without them the inbox is
 * a list of near-identical titles.
 */
import { Text, View } from "react-native";
import { Bullhorn, UsersGroup } from "@/components/ui/app-icon";
import { useChatStyles } from "@/components/chat/styles";
import { PROGRAMME_LABELS, type ConversationKind, type Programme } from "@/lib/chat";
import { useTheme } from "@/providers/theme-provider";

export function ProgrammeBadge({ programme }: { programme?: Programme | null }) {
  const s = useChatStyles();
  if (!programme) return null;
  return (
    <View
      style={s.programmePill}
      accessibilityLabel={`${PROGRAMME_LABELS[programme]} programme`}
    >
      <Text style={s.programmePillText}>{PROGRAMME_LABELS[programme]}</Text>
    </View>
  );
}

/** Corner mark on the avatar: a group of people, or a megaphone for a channel. */
export function ConversationKindMarker({
  kind,
  size = 21,
}: {
  kind: ConversationKind;
  size?: number;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  if (kind === "direct") return null;
  const channel = kind === "channel";
  return (
    <View
      style={[
        s.kindMarker,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.42),
          backgroundColor: channel ? (colors.learn as string) : (colors.blue as string),
        },
      ]}
    >
      {channel ? (
        <Bullhorn size={Math.round(size * 0.52)} color={colors.white as string} weight="Filled" />
      ) : (
        <UsersGroup size={Math.round(size * 0.55)} color={colors.white as string} weight="Filled" />
      )}
    </View>
  );
}
