/**
 * Renders a parsed assistant answer on native.
 *
 * Same job as the web MarkdownView: answers arrive as Markdown, so headings
 * read as headings and tables as tables. Before this, replies were split on
 * newlines into bullets, which turned a Markdown table into a list of rows
 * reading `|---|---|`.
 *
 * Tables scroll horizontally in their own view — a wide table must never make
 * the whole conversation scroll sideways.
 */
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { hashtagHref, splitHashtags } from "@/lib/hashtags";
import { parseMarkdown, type Inline, type MdBlock } from "@/lib/markdown";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

function Spans({ spans, bold, tags }: { spans: Inline[]; bold?: boolean; tags?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <>
      {spans.map((sp, i) => {
        if (sp.t === "bold") return <Text key={i} style={s.bold}>{sp.v}</Text>;
        if (sp.t === "italic") return <Text key={i} style={s.italic}>{sp.v}</Text>;
        if (sp.t === "code") return <Text key={i} style={s.code}>{sp.v}</Text>;
        if (sp.t === "link") {
          return (
            <Text
              key={i}
              style={[s.link, { color: colors.blue }]}
              onPress={() => void Linking.openURL(sp.href)}
            >
              {sp.v}
            </Text>
          );
        }
        return (
          <Text key={i} style={bold ? s.bold : undefined}>
            {tags
              ? splitHashtags(sp.v).map((p, j) =>
                  p.type === "tag" ? (
                    <Text
                      key={j}
                      style={[s.tag, { color: colors.blue }]}
                      suppressHighlighting
                      onPress={() => router.push(hashtagHref(p.tag) as never)}
                    >
                      {p.value}
                    </Text>
                  ) : (
                    p.value
                  ),
                )
              : sp.v}
          </Text>
        );
      })}
    </>
  );
}

function Block({ b, tags }: { b: MdBlock; tags?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();

  switch (b.kind) {
    case "heading":
      return (
        <Text style={[s.body, b.level === 1 ? s.h1 : b.level === 2 ? s.h2 : s.h3]}>
          <Spans spans={b.spans} tags={tags} />
        </Text>
      );
    case "paragraph":
      return (
        <Text style={s.body}>
          <Spans spans={b.spans} tags={tags} />
        </Text>
      );
    case "list":
      return (
        <View style={s.list}>
          {b.items.map((it, i) => (
            <View key={i} style={s.listRow}>
              <Text style={[s.marker, { color: colors.blue }]}>
                {b.ordered ? `${i + 1}.` : "•"}
              </Text>
              <Text style={[s.body, s.listText]}>
                <Spans spans={it} tags={tags} />
              </Text>
            </View>
          ))}
        </View>
      );
    case "table":
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tableWrap}>
          <View>
            <View style={[s.tr, s.thead, { borderColor: colors.border }]}>
              {b.head.map((c, i) => (
                <Text key={i} style={[s.td, s.th]} numberOfLines={2}>
                  <Spans spans={c} bold tags={tags} />
                </Text>
              ))}
            </View>
            {b.rows.map((row, r) => (
              <View key={r} style={[s.tr, { borderColor: colors.border }]}>
                {row.map((c, i) => (
                  <Text key={i} style={s.td}>
                    <Spans spans={c} tags={tags} />
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    case "code":
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.codeBlock}>
          <Text style={s.codeText}>{b.text}</Text>
        </ScrollView>
      );
    case "quote":
      return (
        <View style={[s.quote, { borderLeftColor: colors.blue }]}>
          <Text style={[s.body, s.quoteText]}>
            <Spans spans={b.spans} tags={tags} />
          </Text>
        </View>
      );
    case "rule":
      return <View style={[s.rule, { backgroundColor: colors.border }]} />;
    default:
      return null;
  }
}

/** `hashtags`: tappable `#tags` that open the tag screen (post bodies only). */
export function AiMarkdown({ text, hashtags = false }: { text: string; hashtags?: boolean }) {
  const s = useStyles();
  const blocks = parseMarkdown(text);
  return (
    <View style={s.wrap}>
      {blocks.map((b, i) => (
        <Block key={i} b={b} tags={hashtags} />
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  wrap: { gap: 8 },
  body: { color: colors.text, fontSize: 15, lineHeight: 23 },
  h1: { fontSize: 19, fontWeight: "900", letterSpacing: -0.3, marginTop: 4 },
  h2: { fontSize: 16.5, fontWeight: "800", letterSpacing: -0.2, marginTop: 4 },
  h3: { fontSize: 15, fontWeight: "800", marginTop: 2 },
  bold: { fontWeight: "800", color: colors.text },
  italic: { fontStyle: "italic" },
  code: {
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
    fontSize: 12.5,
    color: colors.text,
    backgroundColor: colors.card2,
  },
  link: { textDecorationLine: "underline", fontWeight: "600" },
  tag: { fontWeight: "600" },
  list: { gap: 4 },
  listRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  marker: { fontSize: 14, lineHeight: 21, fontWeight: "800", minWidth: 14 },
  listText: { flex: 1 },
  tableWrap: { marginVertical: 2 },
  thead: { borderBottomWidth: StyleSheet.hairlineWidth * 2 },
  tr: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  td: {
    color: colors.text,
    fontSize: 12.5,
    lineHeight: 18,
    paddingVertical: 6,
    paddingHorizontal: 8,
    minWidth: 110,
  },
  th: { fontWeight: "800", color: colors.muted },
  codeBlock: {
    backgroundColor: colors.card2,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  codeText: {
    fontFamily: process.env.EXPO_OS === "ios" ? "Menlo" : "monospace",
    fontSize: 12.5,
    color: colors.text,
  },
  quote: { borderLeftWidth: 2, paddingLeft: 10 },
  quoteText: { color: colors.muted, fontStyle: "italic" },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
}));
