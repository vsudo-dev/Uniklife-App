/**
 * The emoji tray — quick reactions plus scrollable packs.
 *
 * Split out of the chat screen unchanged. `QUICK_EMOJIS` is exported because
 * the empty-thread state offers the same row as a way to say hello.
 */
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOut } from "react-native-reanimated";
import { Touchable } from "@/components/ui/press";
import { useChatStyles } from "@/components/chat/styles";

export const QUICK_EMOJIS = ["👍", "❤️", "😂", "🔥", "👏", "🙏", "💯", "🎉"];

const EMOJI_CATS: { id: string; label: string; emojis: string[] }[] = [
  {
    id: "smile",
    label: "Smileys",
    emojis: [
      "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤩",
      "🤔", "😅", "🥲", "😇", "🙃", "😉", "😋", "🤗", "🫡", "😴",
    ],
  },
  {
    id: "hands",
    label: "Gestures",
    emojis: [
      "👍", "👎", "👏", "🙌", "🤝", "💪", "✌️", "🤞", "🤟", "👋",
      "🙏", "👌", "🤙", "👊", "✊", "🖐️", "✋", "💅", "🧠", "👀",
    ],
  },
  {
    id: "biz",
    label: "Biz",
    emojis: [
      "💼", "📈", "💰", "🧾", "📦", "🏭", "🚚", "🏢", "💡", "📊",
      "🗓️", "⏰", "📞", "📍", "✉️", "🔗", "📝", "🛒", "💳", "🚀",
    ],
  },
  {
    id: "react",
    label: "React",
    emojis: [
      "❤️", "💙", "💚", "💜", "🧡", "✨", "🔥", "💯", "⭐", "🌟",
      "🎉", "🎊", "✅", "❌", "⚡", "🎯", "🏆", "☕", "🌈", "💎",
    ],
  },
];

/**
 * WhatsApp-style delivery ticks for outbound messages.
 * single ✓ = sent · double ✓✓ = delivered · double blue = read
 * `onBubble` = light ticks for blue bubbles; false for emoji-only / light bg.

/** Categorized emoji tray — quick reactions + scrollable packs. */
export function EmojiPanel({
  onPick,
  onSendSolo,
}: {
  onPick: (em: string) => void;
  onSendSolo: (em: string) => void;
}) {
  const s = useChatStyles();
  const [cat, setCat] = useState(EMOJI_CATS[0].id);
  const active = EMOJI_CATS.find((c) => c.id === cat) ?? EMOJI_CATS[0];

  return (
    <Animated.View entering={FadeInUp.duration(180)} exiting={FadeOut.duration(120)} style={s.emojiPanel}>
      <View style={s.quickReactRow}>
        {QUICK_EMOJIS.map((em) => (
          <Touchable
            key={`q-${em}`}
            onPress={() => onSendSolo(em)}
            onLongPress={() => onPick(em)}
            style={s.quickReactChip}
            scaleTo={0.86}
            haptics="selection"
            accessibilityLabel={`Send ${em}`}
          >
            <Text style={s.quickReactText}>{em}</Text>
          </Touchable>
        ))}
      </View>
      <Text style={s.emojiHint}>Tap to send · hold to insert</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.emojiCats}>
        {EMOJI_CATS.map((c) => {
          const on = c.id === cat;
          return (
            <Touchable
              key={c.id}
              haptics={on ? null : "selection"}
              scaleTo={0.94}
              dimTo={on ? 1 : 0.65}
              selected={on}
              accessibilityRole="tab"
              accessibilityLabel={c.label}
              onPress={() => {
                setCat(c.id);
              }}
              style={[s.emojiCat, on && s.emojiCatOn]}
            >
              <Text style={[s.emojiCatText, on && s.emojiCatTextOn]}>{c.label}</Text>
            </Touchable>
          );
        })}
      </ScrollView>
      <View style={s.emojiGrid}>
        {active.emojis.map((em) => (
          <Touchable
            key={`${cat}-${em}`}
            onPress={() => onPick(em)}
            style={s.emojiBtn}
            scaleTo={0.86}
            haptics="selection"
            accessibilityLabel={em}
          >
            <Text style={s.emojiText}>{em}</Text>
          </Touchable>
        ))}
      </View>
    </Animated.View>
  );
}
