/**
 * Post body + Translate control — Instagram / X style (native mirror of the
 * web PostTranslate).
 * - Always shows the original first (never auto-translates).
 * - Tap "See translation" → converts into the viewer's chosen language.
 * - "See original" restores the author's text.
 */
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { LinearGradient } from "expo-linear-gradient";

/** Same colour at zero alpha (gradients through "transparent" go grey on Android). */
function fadeFrom(c: string): string {
  return /^#[0-9a-f]{6}$/i.test(c) ? `${c}00` : "transparent";
}
import { Touchable } from "@/components/ui/press";
import { LinkifiedText } from "@/components/linkified-text";
import { RichText } from "@/components/rich-text";
import { hasMarkdown, markdownToPlain } from "@/lib/markdown";
import { Sparkles, Globe } from "@/components/ui/app-icon";
import {
  detectLang,
  needsTranslation,
  SOURCE_LANG_LABEL,
  translatePost,
  type DetectedLang,
} from "@/lib/translate";
import { nativeLangNative, type NativeLangId } from "@/lib/i18n";
import { useLocale, useT } from "@/providers/locale-provider";
import { useTheme } from "@/providers/theme-provider";

export function PostTranslate({
  text,
  textStyle,
  onLongPress,
  collapsible = false,
  insetX = 0,
  surface,
}: {
  text: string;
  textStyle?: StyleProp<TextStyle>;
  onLongPress?: () => void;
  /** Feed behaviour: two lines, then an inline "…more" (mirrors web). */
  collapsible?: boolean;
  /**
   * Horizontal padding the caller put on `textStyle`. The "…more" label is
   * positioned against the text's own right edge, and only the caller knows
   * where that is.
   */
  insetX?: number;
  /**
   * The colour actually behind the text. The "…more" label masks the tail of
   * line two, so its patch must match the real surface — a feed row sits on
   * the page background, a boxed card on the card colour. Defaults to card.
   */
  surface?: string;
}) {
  const { nativeLang } = useLocale();
  const t = useT();
  const { colors } = useTheme();

  const source = detectLang(text);
  const canTranslate = needsTranslation(text, nativeLang);

  const [showTranslated, setShowTranslated] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [translatedFor, setTranslatedFor] = useState<NativeLangId | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [lineCount, setLineCount] = useState(0);

  // Reset when the post text or the target language changes.
  useEffect(() => {
    setTranslated(null);
    setTranslatedFor(null);
    setShowTranslated(false);
    setError(null);
    setLoading(false);
    abortRef.current?.abort();
  }, [text, nativeLang]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function runTranslate() {
    if (!canTranslate || loading) return;
    if (translated && translatedFor === nativeLang) {
      setShowTranslated(true);
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    try {
      const res = await translatePost(text, nativeLang, {
        source: source === "unknown" ? undefined : source,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      setTranslated(res.text);
      setTranslatedFor(nativeLang);
      setShowTranslated(true);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setError(t("Couldn't translate — try again"));
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  const display = showTranslated && translated ? translated : text;
  const fromLabel =
    source === "unknown"
      ? t("another language")
      : SOURCE_LANG_LABEL[source as DetectedLang];
  const toLabel = SOURCE_LANG_LABEL[nativeLang as DetectedLang] ?? nativeLang;

  const clamped = collapsible && !expanded;
  /* Expanding was a one-way door: "…more" set expanded and nothing ever set it
     back, so a long post ate the feed until you scrolled past it.
     `lineCount` is measured by the off-screen probe while the text is still
     clamped and survives the expand, so it still knows the text was long
     enough to be worth collapsing again. */
  const canCollapse = collapsible && expanded && lineCount > 2;
  /* Whether this body carries formatting, and the flattened version the clamped
     preview shows — a heading and a list do not clamp to two lines the way a
     paragraph does, and showing the raw source would put literal ** and ## in
     the feed. Expanding swaps in the real rendering. */
  const formatted = hasMarkdown(display);
  const preview = formatted ? markdownToPlain(display) : display;

  return (
    <View>
      {/* Measured off-screen at full length. A Text that already carries
          numberOfLines reports only the lines it kept, so it can never tell us
          whether anything was cut — this copy has no limit and answers that. */}
      {clamped ? (
        <View
          style={styles.probe}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text
            style={textStyle}
            onTextLayout={(e) => setLineCount(e.nativeEvent.lines.length)}
          >
            {/* The same string the clamped view shows, or the count is taken
                against text the reader never sees — a body whose markdown
                collapses to one short line would otherwise still offer
                "…more". */}
            {formatted ? preview : display}
          </Text>
        </View>
      ) : null}

      <View>
        {!clamped && formatted ? (
          <View style={{ paddingHorizontal: insetX }}>
            <RichText text={display} hashtags />
          </View>
        ) : (
          <Touchable onLongPress={onLongPress} onPress={clamped ? () => setExpanded(true) : undefined}>
            <Text style={textStyle} numberOfLines={clamped ? 2 : undefined}>
              <LinkifiedText text={formatted ? preview : display} linkStyle={{ color: colors.blue }} />
            </Text>
          </Touchable>
        )}
        {clamped && lineCount > 2 ? (
          <Touchable
            onPress={() => setExpanded(true)}
            hitSlop={8}
            style={[styles.more, { right: insetX }]}
            accessibilityRole="button"
            accessibilityLabel={t("See more")}
          >
            {/* Soft fade from the text into the surface, then a solid patch
                under the label — no hard-edged box on any background. */}
            <LinearGradient
              colors={[fadeFrom(surface ?? colors.card), surface ?? colors.card]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.moreFade}
              pointerEvents="none"
            />
            <View style={[StyleSheet.absoluteFill, { left: 18, backgroundColor: surface ?? colors.card }]} pointerEvents="none" />
            <Text style={[textStyle, styles.moreText, { color: colors.muted }]}>… </Text>
            <Text style={[textStyle, styles.moreLabel, { color: colors.muted }]}>more</Text>
          </Touchable>
        ) : null}
        {canCollapse ? (
          /* On its own line rather than tucked against the last word: the end
             of an expanded post lands anywhere, and a control that moves around
             is one you have to hunt for. */
          <Touchable
            onPress={() => setExpanded(false)}
            hitSlop={8}
            style={[styles.less, { paddingHorizontal: insetX }]}
            accessibilityRole="button"
            accessibilityLabel={t("Show less")}
          >
            <Text style={[styles.lessLabel, { color: colors.muted }]}>{t("Show less")}</Text>
          </Touchable>
        ) : null}
      </View>

      {showTranslated && translated ? (
        <View style={styles.byRow}>
          <Sparkles size={11} color={colors.ai} strokeWidth={2.4} />
          <Text style={[styles.byText, { color: colors.ai }]}>
            {t("Translated by Unik AI")}
          </Text>
          {source !== "unknown" && source !== nativeLang ? (
            <Text style={[styles.bySub, { color: colors.muted3 }]}>
              · {fromLabel} → {toLabel}
            </Text>
          ) : null}
        </View>
      ) : null}

      {error ? (
        <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
      ) : null}

      {canTranslate ? (
        <Touchable
          onPress={() => {
            if (showTranslated) {
              setShowTranslated(false);
              return;
            }
            void runTranslate();
          }}
          disabled={loading}
          hitSlop={6}
          style={styles.btn}
          accessibilityRole="button"
        >
          {loading ? (
            <>
              <ActivityIndicator size="small" color={colors.blue} />
              <Text style={[styles.btnText, { color: colors.blue }]}>
                {t("Translating…")}
              </Text>
            </>
          ) : showTranslated ? (
            <>
              <Globe size={14} color={colors.blue} strokeWidth={2} />
              <Text style={[styles.btnText, { color: colors.blue }]}>
                {t("See original")}
              </Text>
            </>
          ) : (
            <>
              <Globe size={14} color={colors.blue} strokeWidth={2} />
              <Text style={[styles.btnText, { color: colors.blue }]}>
                {t("See translation")}
              </Text>
              <Text style={[styles.btnSub, { color: colors.muted3 }]}>
                · {nativeLangNative(nativeLang)}
              </Text>
            </>
          )}
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = sheet({
  probe: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    opacity: 0,
    zIndex: -1,
  },
  less: {
    alignSelf: "flex-start",
    paddingTop: 4,
  },
  lessLabel: {
    fontSize: 13,
    fontWeight: "700",
  },
  more: {
    position: "absolute",
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "baseline",
    // Covers the tail of the second line, so "more" always has room to sit on
    // the end of it instead of colliding with the text underneath.
    paddingLeft: 22,
  },
  moreFade: { position: "absolute", left: 0, top: 0, bottom: 0, width: 18 },
  moreText: { marginTop: 0, paddingHorizontal: 0 },
  moreLabel: { marginTop: 0, paddingHorizontal: 0, fontWeight: "700" },
  byRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 5,
    paddingHorizontal: 11,
  },
  byText: { fontSize: 11, fontWeight: "700" },
  bySub: { fontSize: 11, fontWeight: "500" },
  error: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
    paddingHorizontal: 11,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 6,
    paddingHorizontal: 11,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  btnText: { fontSize: 12, fontWeight: "700" },
  btnSub: { fontSize: 12, fontWeight: "500" },
});
