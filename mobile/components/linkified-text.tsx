/**
 * Post body text with every URL turned into a tappable link.
 *
 * Expo counterpart of `frontend/src/components/ui/linkified-text.tsx`, walking the same
 * `linkifyParts` split so both clients agree on exactly which runs of a body are
 * links.
 *
 * Returns bare <Text> children rather than a wrapper, so the caller keeps
 * control of numberOfLines and clamping — nesting <Text> inside <Text> is how
 * React Native does rich text, and introducing a <View> here would break the
 * "… more" truncation the feed relies on.
 */

import { Fragment } from "react";
import { Linking, Text, type StyleProp, type TextStyle } from "react-native";
import { linkifyParts } from "@/lib/link-embed";

export function LinkifiedText({
  text,
  linkStyle,
}: {
  text: string;
  linkStyle?: StyleProp<TextStyle>;
}) {
  const parts = linkifyParts(text);
  if (parts.length === 1 && parts[0].type === "text") return <>{text}</>;

  return (
    <>
      {parts.map((part, i) =>
        part.type === "url" ? (
          <Text
            key={i}
            style={linkStyle}
            suppressHighlighting
            onPress={() => {
              // A link that cannot be opened must not crash the feed.
              void Linking.openURL(part.href).catch(() => {});
            }}
          >
            {part.value}
          </Text>
        ) : (
          <Fragment key={i}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}
