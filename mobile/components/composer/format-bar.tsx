/**
 * Bold / Italic / lists / # above the post body — the native side of the web
 * composer's FormatToolbar. The edit itself is lib/text-format.ts, shared with
 * the web, so a post formatted here renders the same through lib/markdown.ts.
 *
 * The icon set has no bold or italic glyph, so the buttons are typographic
 * labels (B, I, •, 1., #), which read as what they do.
 *
 * The caller tracks the selection with `onSelectionChange` and hands it in;
 * after an edit the new selection goes back through `inputRef.setSelection`.
 */
import type { RefObject } from "react";
import { Text, View, type TextInput } from "react-native";
import { Touchable } from "@/components/ui/press";
import { haptic } from "@/lib/haptics";
import { applyFormat, type FormatAction } from "@/lib/text-format";
import { createThemedStyles } from "@/lib/themed-styles";

const ACTIONS: { action: FormatAction; label: string; a11y: string }[] = [
  { action: "bold", label: "B", a11y: "Bold" },
  { action: "italic", label: "I", a11y: "Italic" },
  { action: "bullet", label: "•", a11y: "Bulleted list" },
  { action: "numbered", label: "1.", a11y: "Numbered list" },
  { action: "hashtag", label: "#", a11y: "Hashtag" },
];

export function FormatBar({
  inputRef,
  value,
  setValue,
  selection,
}: {
  inputRef: RefObject<TextInput | null>;
  value: string;
  setValue: (v: string) => void;
  selection: { start: number; end: number };
}) {
  const s = useStyles();
  return (
    <View style={s.row} accessibilityRole="toolbar">
      {ACTIONS.map(({ action, label, a11y }) => (
        <Touchable
          key={action}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={a11y}
          style={s.btn}
          onPress={() => {
            const r = applyFormat(value, selection.start, selection.end, action);
            haptic("light");
            setValue(r.value);
            // After the new value has reached the native input.
            requestAnimationFrame(() => {
              inputRef.current?.focus();
              inputRef.current?.setSelection(r.start, r.end);
            });
          }}
        >
          <Text
            style={[
              s.label,
              action === "bold" && s.bold,
              action === "italic" && s.italic,
            ]}
          >
            {label}
          </Text>
        </Touchable>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 2, marginBottom: 4 },
  btn: {
    minWidth: 34,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  label: { color: c.muted, fontSize: 15, fontWeight: "700" as const },
  bold: { fontWeight: "900" as const },
  italic: { fontStyle: "italic" as const },
}));
