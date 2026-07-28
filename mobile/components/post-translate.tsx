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
import { Touchable } from "@/components/ui/press";
import { Ionicons } from "@expo/vector-icons";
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
}: {
  text: string;
  textStyle?: StyleProp<TextStyle>;
  onLongPress?: () => void;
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

  return (
    <View>
      <Touchable onLongPress={onLongPress}>
        <Text style={textStyle}>{display}</Text>
      </Touchable>

      {showTranslated && translated ? (
        <View style={styles.byRow}>
          <Ionicons name="sparkles" size={11} color={colors.ai} />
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
              <Ionicons name="globe-outline" size={14} color={colors.blue} />
              <Text style={[styles.btnText, { color: colors.blue }]}>
                {t("See original")}
              </Text>
            </>
          ) : (
            <>
              <Ionicons name="globe-outline" size={14} color={colors.blue} />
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
