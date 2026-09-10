/**
 * Rich link embed for post bodies — Instagram/X-style.
 *  - YouTube: 16∶9 thumbnail with a play button; tap plays in-app (WebView).
 *  - Any other link: favicon + domain card; tap opens the browser.
 * Renders nothing when the text has no URL.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import { WebView } from "react-native-webview";
import { LinearGradient } from "expo-linear-gradient";
import { Play, ExternalLink, X, Youtube, Instagram, Video } from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { detectEmbed } from "@/lib/link-embed";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";

export function LinkEmbed({ text }: { text?: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [playing, setPlaying] = useState(false);
  const [vimeoThumb, setVimeoThumb] = useState<string | null>(null);
  const embed = useMemo(() => detectEmbed(text || ""), [text]);

  // Vimeo is the one provider with no thumbnail at a guessable URL. Its oEmbed
  // endpoint is public and keyless, so one small fetch buys a real cover; if it
  // fails the card still works, just without artwork.
  const oembedUrl = embed?.kind === "vimeo" ? embed.oembedUrl : null;
  useEffect(() => {
    if (!oembedUrl) return;
    let live = true;
    fetch(oembedUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { thumbnail_url?: string } | null) => {
        if (live && d?.thumbnail_url) setVimeoThumb(d.thumbnail_url);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [oembedUrl]);

  if (!embed) return null;

  if (embed.kind === "youtube") {
    return (
      <>
        <Touchable
          style={s.ytCard}
          onPress={() => setPlaying(true)}
          haptics="selection"
          scaleTo={0.98}
          accessibilityLabel="Play video"
        >
          <Image source={{ uri: embed.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={s.ytScrim} />
          <View style={s.ytPlay}>
            <Play size={26} color="#fff" fill="#fff" style={{ marginLeft: 3 }} />
          </View>
          <View style={s.ytBadge}>
            <Youtube size={13} color="#FF0000" />
            <Text style={s.ytBadgeText}>YouTube</Text>
          </View>
        </Touchable>

        <Modal visible={playing} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => setPlaying(false)}>
          <YouTubePlayer id={embed.id} onClose={() => setPlaying(false)} />
        </Modal>
      </>
    );
  }

  if (embed.kind === "instagram") {
    const label = embed.variant === "reel" ? "Reel" : embed.variant === "tv" ? "IGTV" : "Post";
    return (
      <>
        <Touchable
          style={[s.ytCard, embed.portrait ? s.igCardPortrait : s.igCardSquare]}
          onPress={() => setPlaying(true)}
          haptics="selection"
          scaleTo={0.98}
          accessibilityLabel={`Play Instagram ${label}`}
        >
          {/* Instagram's cover comes from its own redirect and can fail for a
              private or deleted post — the brand gradient sits underneath so a
              failed load never leaves an empty grey box in the feed. */}
          <LinearGradient
            colors={["#FDF497", "#FD5949", "#D6249F", "#285AEB"]}
            start={{ x: 0.1, y: 1 }}
            end={{ x: 0.9, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <Image source={{ uri: embed.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={s.ytScrim} />
          <View style={s.ytPlay}>
            <Play size={26} color="#fff" fill="#fff" style={{ marginLeft: 3 }} />
          </View>
          <View style={s.ytBadge}>
            <Instagram size={13} color="#fff" />
            <Text style={s.ytBadgeText}>Instagram {label}</Text>
          </View>
        </Touchable>

        <Modal visible={playing} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => setPlaying(false)}>
          <EmbedPlayer uri={embed.embedUrl} portrait={embed.portrait} onClose={() => setPlaying(false)} />
        </Modal>
      </>
    );
  }

  if (embed.kind === "vimeo") {
    return (
      <>
        <Touchable
          style={s.ytCard}
          onPress={() => setPlaying(true)}
          haptics="selection"
          scaleTo={0.98}
          accessibilityLabel="Play video"
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#0b2b36" }]} />
          {vimeoThumb ? (
            <Image source={{ uri: vimeoThumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : null}
          <View style={s.ytScrim} />
          <View style={s.ytPlay}>
            <Play size={26} color="#fff" fill="#fff" style={{ marginLeft: 3 }} />
          </View>
          <View style={s.ytBadge}>
            <Text style={s.ytBadgeText}>Vimeo</Text>
          </View>
        </Touchable>

        <Modal visible={playing} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => setPlaying(false)}>
          <EmbedPlayer uri={embed.embedUrl} onClose={() => setPlaying(false)} />
        </Modal>
      </>
    );
  }

  return (
    <Touchable style={s.linkCard} onPress={() => void Linking.openURL(embed.url)}>
      <View style={s.favWrap}>
        <Image source={{ uri: embed.favicon }} style={s.favicon} contentFit="contain" />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.linkDomain} numberOfLines={1}>
          {embed.domain}
        </Text>
        <Text style={s.linkLabel} numberOfLines={1}>
          {embed.label}
        </Text>
      </View>
      <ExternalLink size={16} color={colors.muted} strokeWidth={2} />
    </Touchable>
  );
}

/**
 * One full-screen WebView player for every provider.
 *
 * `portrait` widens the frame for Instagram, whose embed ships its own header
 * and caption — a 16:9 box would crop a reel's caption clean off.
 */
function EmbedPlayer({
  uri,
  portrait = false,
  onClose,
}: {
  uri: string;
  portrait?: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const s = useStyles();
  return (
    <View style={s.playerBackdrop}>
      <Touchable style={[s.playerClose, { top: insets.top + 8 }]} onPress={onClose} hitSlop={10}>
        <X size={26} color="#fff" strokeWidth={2.4} />
      </Touchable>
      <View style={portrait ? s.playerFramePortrait : s.playerFrame}>
        <WebView
          source={{ uri }}
          style={{ flex: 1, backgroundColor: "#000" }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
        />
      </View>
    </View>
  );
}

function YouTubePlayer({ id, onClose }: { id: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const s = useStyles();
  const uri = `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`;
  return (
    <View style={s.playerBackdrop}>
      <Touchable style={[s.playerClose, { top: insets.top + 8 }]} onPress={onClose} hitSlop={10}>
        <X size={26} color="#fff" strokeWidth={2.4} />
      </Touchable>
      <View style={s.playerFrame}>
        <WebView
          source={{ uri }}
          style={{ flex: 1, backgroundColor: "#000" }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
        />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  ytCard: {
    marginTop: 10,
    aspectRatio: 16 / 9,
    borderRadius: 16,
    overflow: "hidden" as const,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  ytScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  ytPlay: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.35)",
  },
  ytBadge: {
    position: "absolute" as const,
    left: 10,
    bottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  ytBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" as const },

  linkCard: {
    marginTop: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  favWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: c.card,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  },
  favicon: { width: 24, height: 24 },
  linkDomain: { fontSize: 14, fontWeight: "800" as const, color: c.text, letterSpacing: -0.2 },
  linkLabel: { marginTop: 2, fontSize: 12, fontWeight: "500" as const, color: c.muted },

  playerBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.96)", justifyContent: "center" as const },
  playerClose: {
    position: "absolute" as const,
    right: 14,
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  playerFrame: {
    marginHorizontal: 10,
    aspectRatio: 16 / 9,
    borderRadius: 14,
    overflow: "hidden" as const,
    backgroundColor: "#000",
  },
  // Instagram's embed carries its own header and caption, so it needs height
  // rather than a video aspect ratio.
  playerFramePortrait: {
    marginHorizontal: 10,
    height: "78%" as const,
    borderRadius: 14,
    overflow: "hidden" as const,
    backgroundColor: "#000",
  },
  igCardPortrait: { aspectRatio: 4 / 5 },
  igCardSquare: { aspectRatio: 1 },
  igIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
