/**
 * Bold / Italic / lists / # for the post body — the native side of the web
 * composer's FormatToolbar.
 *
 * Rendered as a floating pill docked above the keyboard: stroke icons in
 * three groups (inline · lists · tag), with the formats already applied at the
 * caret lit in the brand accent.
 *
 * The edit itself is done by the caller (components/composer/rich-input.tsx,
 * WYSIWYG): this bar only shows the active formats and reports taps.
 */
import { Fragment } from "react";
import { View } from "react-native";
import { Bold, Hash, Italic, List, ListOrdered, type LucideIcon } from "lucide-react-native";
import { Touchable } from "@/components/ui/press";
import type { FormatAction } from "@/lib/text-format";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const GROUPS: { action: FormatAction; Icon: LucideIcon; a11y: string }[][] = [
  [
    { action: "bold", Icon: Bold, a11y: "Bold" },
    { action: "italic", Icon: Italic, a11y: "Italic" },
  ],
  [
    { action: "bullet", Icon: List, a11y: "Bulleted list" },
    { action: "numbered", Icon: ListOrdered, a11y: "Numbered list" },
  ],
  [{ action: "hashtag", Icon: Hash, a11y: "Hashtag" }],
];

export function FormatBar({
  active,
  onAction,
}: {
  active: Set<FormatAction>;
  onAction: (action: FormatAction) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.pill} accessibilityRole="toolbar">
      {GROUPS.map((group, gi) => (
        <Fragment key={gi}>
          {gi > 0 ? <View style={s.sep} /> : null}
          {group.map(({ action, Icon, a11y }) => {
            const on = active.has(action);
            return (
              <Touchable
                key={action}
                hitSlop={4}
                scaleTo={0.88}
                haptics="selection"
                accessibilityRole="button"
                accessibilityLabel={a11y}
                selected={on}
                style={[s.btn, on && s.btnOn]}
                onPress={() => onAction(action)}
              >
                <Icon size={18} strokeWidth={on ? 2.6 : 2.1} color={on ? colors.blue : colors.muted} />
              </Touchable>
            );
          })}
        </Fragment>
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  pill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    alignSelf: "flex-start" as const,
    gap: 2,
    padding: 4,
    borderRadius: 999,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
  },
  btn: {
    width: 36,
    height: 32,
    borderRadius: 999,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  btnOn: { backgroundColor: c.blueSoft },
  sep: { width: 1, height: 16, marginHorizontal: 4, backgroundColor: c.border },
}));
