/**
 * Post composer — Instagram / X / Reddit density.
 *
 * Layout (Framer-clean):
 *  ┌ Close ························· Post ┐
 *  │  ○  Name                             │
 *  │     Audience · Type chips            │
 *  │  ········· body text ·············  │
 *  │  [ media carousel / poll / fields ]  │
 *  ├ photo cam video gif poll ··· ring ──┤
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown, Layout } from "react-native-reanimated";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { GlassSurface } from "@/components/glass-surface";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { MediaEditor } from "@/components/composer/media-editor";
import {
  CREATE_TYPES,
  ctaLabel,
  EVENT_CATEGORIES,
  FRAME_STYLES,
  GIF_PACK,
  newMediaId,
  placeholderFor,
  RFQ_CATEGORIES,
  typeMeta,
  VIS_OPTIONS,
  type ComposerMedia,
  type CreateKind,
  type Visibility,
} from "@/lib/composer";
import { savePostPoll } from "@/lib/feed";
import { createCatalogueProduct, createRfqRow } from "@/lib/rfq";
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { compressImageAsync } from "@/lib/image-compress";
import { recomposePost } from "@/lib/ai-recompose";
import { uploadViaGateway } from "@/lib/storage-upload";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";

const QUICK_TYPES: CreateKind[] = [
  "update",
  "poll",
  "requirement",
  "event",
  "product",
  "question",
  "achievement",
  "community",
];

const VALID_KINDS = new Set<string>(QUICK_TYPES);

function parseKind(raw: string | string[] | undefined): CreateKind | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v) return null;
  const key = v.toLowerCase().trim();
  // Aliases from feed shortcuts
  if (key === "rfq" || key === "requirement") return "requirement";
  if (key === "win" || key === "wins") return "achievement";
  if (VALID_KINDS.has(key)) return key as CreateKind;
  return null;
}

function parseMediaIntent(
  raw: string | string[] | undefined,
): "image" | "video" | "mixed" | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v) return null;
  const key = v.toLowerCase().trim();
  if (key === "photo" || key === "image" || key === "images") return "image";
  if (key === "video" || key === "videos") return "video";
  if (key === "mixed" || key === "media") return "mixed";
  return null;
}

export default function Create() {
  const { colors, isDark } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  // GlassSurface is an ABSOLUTE floating header, so composer content must start
  // below it — otherwise the avatar/name/tools render underneath it and vanish
  // (which is exactly what looked broken). Offset = safe-area top + bar height.
  const headerH = insets.top + 52;
  // For a plain text post the writing surface fills the screen so it never looks
  // like an empty void. When there's media / a poll / structured fields below,
  // it stays compact so that content sits right under the text (not pushed off
  // the bottom). The content-aware value is derived in the render (needs state).
  const fullBodyHeight = Math.max(160, winH - headerH - insets.bottom - 210);
  const { session, me } = useSession();
  const params = useLocalSearchParams<{ kind?: string; media?: string }>();
  const displayName =
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "You";

  const [kind, setKind] = useState<CreateKind>("update");
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [media, setMedia] = useState<ComposerMedia[]>([]);
  const [saving, setSaving] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [showVis, setShowVis] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  /** Prevent double media picker when focus re-fires with same params */
  const handledIntentKey = useRef<string>("");

  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [achievementLabel, setAchievementLabel] = useState("");
  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [deadline, setDeadline] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [mode, setMode] = useState<"Online" | "In-person">("In-person");
  const [venue, setVenue] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [moq, setMoq] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = media.find((m) => m.id === editingId) ?? null;

  const meta = typeMeta(kind);
  const supportsMedia =
    kind === "update" ||
    kind === "question" ||
    kind === "achievement" ||
    kind === "requirement" ||
    kind === "community" ||
    kind === "product";

  const filledOpts = useMemo(
    () => pollOptions.map((o) => o.trim()).filter(Boolean),
    [pollOptions],
  );

  const canPublish = useMemo(() => {
    if (kind === "poll") return !!(text.trim() && filledOpts.length >= 2);
    if (kind === "requirement") return !!text.trim();
    if (kind === "achievement") return !!(achievementLabel.trim() || text.trim());
    if (kind === "event") return !!(title.trim() && date.trim());
    if (kind === "product") return !!(title.trim() && price.trim());
    return !!(text.trim() || media.length);
  }, [kind, text, filledOpts, achievementLabel, title, date, price, media.length]);

  const charLen = text.length;
  const charLimit = kind === "poll" ? 280 : 2000;
  const charWarn = charLen > charLimit * 0.9;

  const pickMedia = useCallback(async (modePick: "image" | "video" | "mixed" = "mixed") => {
    haptic("light");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return toastWarn("Photos permission needed", "Allow access to attach media.");
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:
        modePick === "image" ? ["images"] : modePick === "video" ? ["videos"] : ["images", "videos"],
      allowsMultipleSelection: modePick !== "video",
      selectionLimit: 10,
      quality: 0.9,
      videoMaxDuration: 120,
    });
    if (result.canceled || !result.assets?.length) return;

    const next: ComposerMedia[] = result.assets.map((a) => {
      const isVideo =
        a.type === "video" ||
        (a.mimeType || "").startsWith("video/") ||
        /\.(mp4|mov|webm)$/i.test(a.fileName || a.uri);
      return {
        id: newMediaId(),
        uri: a.uri,
        kind: isVideo ? "video" : "image",
        mimeType: a.mimeType,
        fileName: a.fileName ?? undefined,
        width: a.width,
        height: a.height,
      };
    });
    setMedia((prev) => [...prev, ...next].slice(0, 10));
    setShowGif(false);
    const firstImage = next.find((m) => m.kind === "image");
    if (firstImage) setEditingId(firstImage.id);
  }, []);

  /** Apply kind + media intent from home shortcuts (poll / video / RFQ / photo). */
  useFocusEffect(
    useCallback(() => {
      const nextKind = parseKind(params.kind);
      const mediaIntent = parseMediaIntent(params.media);
      const intentKey = `${nextKind ?? ""}|${mediaIntent ?? ""}|${String(params.kind ?? "")}|${String(params.media ?? "")}`;

      if (!nextKind && !mediaIntent) {
        return;
      }
      // Same deep-link already applied this session — still re-apply kind when re-tapped
      if (handledIntentKey.current === intentKey && !mediaIntent) {
        if (nextKind) setKind(nextKind);
        return;
      }
      handledIntentKey.current = intentKey;

      if (nextKind) {
        setKind(nextKind);
        if (nextKind === "poll") {
          setPollOptions((opts) => (opts.length >= 2 ? opts : ["", ""]));
        }
      } else if (mediaIntent) {
        // Photo / video shortcuts are still update posts
        setKind("update");
      }

      if (mediaIntent) {
        // Defer picker so tab transition finishes
        const t = setTimeout(() => {
          void pickMedia(mediaIntent);
        }, 350);
        return () => clearTimeout(t);
      }
    }, [params.kind, params.media, pickMedia]),
  );

  async function takePhoto() {
    haptic("light");
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return toastWarn("Camera permission needed", "Allow camera to take a photo.");
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.9,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const a = result.assets[0];
    const item: ComposerMedia = {
      id: newMediaId(),
      uri: a.uri,
      kind: "image",
      mimeType: a.mimeType,
      fileName: a.fileName ?? undefined,
      width: a.width,
      height: a.height,
    };
    setMedia((prev) => [...prev, item].slice(0, 10));
    setEditingId(item.id);
  }

  function addGif(g: (typeof GIF_PACK)[number]) {
    setMedia((prev) =>
      [
        ...prev,
        {
          id: newMediaId(),
          uri: g.url,
          kind: "gif" as const,
          fileName: g.label,
        },
      ].slice(0, 10),
    );
    setShowGif(false);
  }

  function removeMedia(id: string) {
    setMedia((prev) => prev.filter((m) => m.id !== id));
  }

  function setOption(i: number, value: string) {
    setPollOptions((prev) => {
      const next = [...prev];
      next[i] = value;
      return next;
    });
  }

  function selectKind(k: CreateKind) {
    haptic("selection");
    setKind(k);
    setShowGif(false);
    if (k === "poll" && pollOptions.length < 2) {
      setPollOptions(["", ""]);
    }
  }

  // AI enhance — rewrite the draft into a cleaner post via the platform AI,
  // metered against the user's monthly plan token budget.
  async function recompose() {
    if (aiBusy) return;
    if (!text.trim()) {
      return toastInfo("Nothing to enhance yet", "Write your post, then tap ✨ to polish it with AI.");
    }
    haptic("light");
    setAiBusy(true);
    try {
      const res = await recomposePost({ text, kind });
      if (res.limit) {
        haptic("warning");
        return toastWarn("AI limit reached", res.message ?? "Upgrade your plan for more AI.");
      }
      if (res.error || !res.text) {
        haptic("error");
        return toastError("Couldn't enhance", res.error ?? "Please try again in a moment.");
      }
      setText(res.text.slice(0, charLimit));
      haptic("success");
      toastInfo(
        "Post enhanced ✨",
        res.remaining != null
          ? `${res.remaining.toLocaleString()} AI tokens left this month`
          : "Polished your draft.",
      );
    } finally {
      setAiBusy(false);
    }
  }

  async function uploadOne(userId: string, postId: string, item: ComposerMedia, position: number) {
    if (!supabase) throw new Error("Cloud is offline");
    // External GIF (Giphy etc.) — already a URL, no upload needed.
    if (item.kind === "gif" && item.uri.startsWith("http")) {
      const { error } = await supabase.from("post_media").insert({
        post_id: postId,
        kind: "gif",
        url: item.uri,
        label: item.fileName || "gif",
        position,
      });
      if (error) throw error;
      return;
    }

    const isVideo = item.kind === "video";
    const dbKind = isVideo ? "video" : item.kind === "gif" ? "gif" : "image";
    let uploadUri = item.uri;
    let ext = (
      item.fileName?.split(".").pop() ||
      (isVideo ? "mp4" : item.uri.toLowerCase().includes(".png") ? "png" : "jpg")
    ).replace(/[^a-z0-9]/gi, "");
    let contentType =
      item.mimeType || (isVideo ? "video/mp4" : ext === "png" ? "image/png" : "image/jpeg");

    // Compress still images (WebP on Android / JPEG on iOS, downscaled).
    // GIFs and videos pass through untouched.
    if (dbKind === "image") {
      const c = await compressImageAsync(item.uri, item.width, item.height);
      if (c) {
        uploadUri = c.uri;
        contentType = c.mime;
        ext = c.ext;
      }
    }
    const baseName = item.fileName?.replace(/\.[^.]+$/, "") || `${postId}-${Date.now()}-${position}`;
    const fileName = `${baseName}.${ext}`;

    // Gateway first — routes to R2/Bunny/Supabase per admin config, keys files
    // under {category}/{userId}/. React Native FormData takes a {uri,name,type}
    // part directly (no need to read the bytes into memory).
    let publicUrl: string | null = null;
    try {
      const fd = new FormData();
      // RN's FormData file part; cast because the DOM typings expect a Blob.
      fd.append("file", { uri: uploadUri, name: fileName, type: contentType } as unknown as Blob);
      fd.append("kind", dbKind);
      // Direct fetch (not functions.invoke) so RN's multipart body reaches the
      // gateway and the file is routed to R2 — invoke drops the file in RN.
      const { url } = await uploadViaGateway(fd);
      if (url) publicUrl = url;
    } catch {
      /* fall through to direct bucket upload */
    }

    // Fallback: direct to the public post-media bucket.
    if (!publicUrl) {
      const response = await fetch(uploadUri);
      const bytes = await response.arrayBuffer();
      const path = `${userId}/${postId}-${Date.now()}-${position}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("post-media")
        .upload(path, bytes, { contentType, upsert: false });
      if (uploadError) throw uploadError;
      publicUrl = supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl;
    }

    const { error: mediaError } = await supabase.from("post_media").insert({
      post_id: postId,
      kind: dbKind,
      url: publicUrl,
      label: item.fileName || item.filter || null,
      position,
    });
    if (mediaError) throw mediaError;
  }

  async function publish() {
    if (!canPublish) return;
    const client = supabase;
    if (!client) {
      return toastError("Configuration needed", "Cloud is not connected. Check your app configuration before publishing.");
    }
    setSaving(true);
    try {
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) throw new Error("Please sign in again before posting.");

      let body = text.trim();
      if (kind === "achievement" && achievementLabel.trim()) {
        body = achievementLabel.trim() + (body ? `\n\n${body}` : "");
      }
      if (kind === "event") {
        body = [
          title.trim(),
          [date, time].filter(Boolean).join(" "),
          mode,
          venue,
          category,
          text.trim(),
        ]
          .filter(Boolean)
          .join("\n");
      }
      // Product: catalogue first (web), then optional feed announce card
      let productId: string | undefined;
      if (kind === "product") {
        const cat = await createCatalogueProduct({
          userId: user.id,
          title: title.trim(),
          price: price.trim(),
          unit: unit.trim() || undefined,
          moq: moq.trim() || undefined,
          city: city.trim() || undefined,
        });
        if (cat.error && !cat.productId) {
          // Still allow feed announce if no business yet
          toastInfo(
            "Catalogue note",
            cat.error + "\n\nWe'll still share a product post on your feed.",
          );
        }
        productId = cat.productId;
        body = [
          title.trim(),
          price && `₹${price.trim()}${unit.trim() ? ` / ${unit.trim()}` : ""}`,
          moq.trim() && `MOQ: ${moq.trim()}`,
          text.trim(),
        ]
          .filter(Boolean)
          .join("\n");
      }

      // Requirement: create RFQ row first so quotes work (web persist post to cloud)
      let realRfqId: string | null = null;
      if (kind === "requirement") {
        const rfqTitle = body || "New requirement";
        const created = await createRfqRow({
          buyerId: user.id,
          title: rfqTitle,
          category: category.trim() || "General",
          city: city.trim() || undefined,
          budget: budget.trim() || undefined,
          quantity: qty.trim() || undefined,
          deadline: deadline.trim() || undefined,
        });
        if (created.error || !created.rfqId) {
          throw new Error(created.error || "Could not save requirement to marketplace");
        }
        realRfqId = created.rfqId;
        // Keep post text as the buyer's description only (structured fields live on RFQ)
      }

      if (!body && media.length) body = " ";
      if (kind === "requirement" && !body) body = "New requirement";

      const postKind =
        kind === "product" || kind === "event" || kind === "community"
          ? "update"
          : kind === "requirement"
            ? "requirement"
            : kind;

      const { data: post, error } = await client
        .from("posts")
        .insert({
          author_id: user.id,
          kind: postKind,
          text: body || " ",
          visibility,
          rfq_id: realRfqId,
        })
        .select("id")
        .single();
      if (error || !post) throw error || new Error("Post was not created");

      if (kind === "poll") {
        const saved = await savePostPoll({
          postId: post.id,
          question: text.trim(),
          options: filledOpts.slice(0, 6),
          allowMultiple: pollAllowMultiple,
        });
        if (saved.error) throw new Error(saved.error);
      }

      if (supportsMedia && media.length) {
        for (let i = 0; i < media.length; i++) {
          await uploadOne(user.id, post.id, media[i], i);
        }
      }

      // Soft-link product id into media label for enquiry (optional; productId on row is enough via text parse)
      if (kind === "product" && productId) {
        try {
          await client
            .from("posts")
            .update({ text: `${body}\n\n#product:${productId}` })
            .eq("id", post.id);
        } catch {
          /* ignore */
        }
      }

      haptic("success");
      // Reset the draft — the Create tab stays mounted, so leaving a stale
      // draft here let users re-tap Post and publish a duplicate.
      resetDraft();
      router.replace("/(tabs)/home");
    } catch (error) {
      haptic("error");
      toastError(
        "Could not publish",
        error instanceof Error ? error.message : "Try again in a moment.",
      );
    } finally {
      setSaving(false);
    }
  }

  function resetDraft() {
    setKind("update");
    setText("");
    setMedia([]);
    setShowGif(false);
    setPollOptions(["", ""]);
    setPollAllowMultiple(false);
    setQty("");
    setBudget("");
    setCity("");
    setCategory("");
    setDeadline("");
    setTitle("");
    setPrice("");
    setUnit("");
    setMoq("");
    setEditingId(null);
  }

  const vis = VIS_OPTIONS.find((v) => v.id === visibility) ?? VIS_OPTIONS[0];
  const singleMedia = media.length === 1;
  // Keep the writing area compact once there's media/GIF/structured content so
  // it renders right under the text instead of being pushed to the bottom.
  const hasBelowContent = media.length > 0 || showGif || kind !== "update";
  const bodyMinHeight = hasBelowContent ? 132 : fullBodyHeight;

  return (
    <View style={styles.page}>
      {/* ── Top chrome (X / IG) ── */}
      <GlassSurface>
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 8) }]}>
        <Pressable
          onPress={() => router.navigate("/(tabs)/home")}
          hitSlop={14}
          style={styles.closeHit}
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>

        <Text style={styles.topTitle}>New post</Text>

        <Pressable
          disabled={saving || !canPublish}
          onPress={() => void publish()}
          style={[styles.postBtn, (!canPublish || saving) && styles.postBtnOff]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.postBtnText}>{ctaLabel(kind)}</Text>
          )}
        </Pressable>
      </View>
      </GlassSurface>

      {/* Offset for the absolute glass header — without this the tool row and the
          author/DP render UNDER the floating header and disappear. */}
      <View style={{ height: headerH }} />

      {/* Attachment tools — kept at the top, now correctly below the header. */}
      <Animated.View
        entering={FadeInDown.duration(180)}
        style={[styles.dock, { borderBottomColor: colors.border }]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dockTools}
          keyboardShouldPersistTaps="handled"
          style={styles.dockScroll}
        >
          <Tool
            icon="image-outline"
            onPress={() => void pickMedia("image")}
            disabled={!supportsMedia}
            label="Photo"
          />
          <Tool
            icon="camera-outline"
            onPress={() => void takePhoto()}
            disabled={!supportsMedia}
            label="Camera"
          />
          <Tool
            icon="videocam-outline"
            onPress={() => void pickMedia("video")}
            disabled={!supportsMedia}
            label="Video"
          />
          <Tool
            icon="happy-outline"
            onPress={() => {
              haptic("light");
              setShowGif((v) => !v);
            }}
            active={showGif}
            disabled={!supportsMedia}
            label="GIF"
          />
          {/* Poll / Requirement are post TYPES — selected via the chips under the
              name, so they're intentionally not duplicated here as tools. */}
        </ScrollView>

        <View style={styles.aiWrap}>
          {charLen > 0 && charLimit - charLen < 60 ? (
            <Text
              style={[
                styles.aiCount,
                charWarn && { color: colors.orange },
                charLen >= charLimit && { color: colors.danger },
              ]}
            >
              {charLimit - charLen}
            </Text>
          ) : null}
          <Pressable
            onPress={() => void recompose()}
            disabled={aiBusy}
            accessibilityLabel="Enhance post with AI"
            hitSlop={8}
            style={[styles.aiBtn, text.trim().length > 0 && styles.aiBtnOn]}
          >
            {aiBusy ? (
              <ActivityIndicator size="small" color={colors.blue} />
            ) : (
              <Ionicons
                name="sparkles"
                size={18}
                color={text.trim().length > 0 ? colors.blue : colors.muted3}
              />
            )}
          </Pressable>
        </View>
      </Animated.View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          bounces
        >
          {/* Thread row — avatar | content (X) */}
          <View style={styles.thread}>
            <View style={styles.threadRail}>
              <Avatar name={displayName} uri={me?.avatarUrl} size={42} />
              <View style={styles.threadLine} />
            </View>

            <View style={styles.threadBody}>
              <Text style={styles.authorName} numberOfLines={1}>
                {displayName}
              </Text>

              {/* Audience pill */}
              <Pressable
                onPress={() => {
                  haptic("selection");
                  setShowVis((v) => !v);
                }}
                style={styles.audience}
                hitSlop={6}
              >
                <Ionicons name={vis.icon} size={12} color={colors.blue} />
                <Text style={styles.audienceText}>{vis.label}</Text>
                <Ionicons name="chevron-down" size={11} color={colors.blue} />
              </Pressable>

              {showVis ? (
                <Animated.View entering={FadeIn.duration(120)} style={styles.visMenu}>
                  {VIS_OPTIONS.map((o) => {
                    const on = visibility === o.id;
                    return (
                      <Pressable
                        key={o.id}
                        onPress={() => {
                          haptic("selection");
                          setVisibility(o.id);
                          setShowVis(false);
                        }}
                        style={[styles.visItem, on && styles.visItemOn]}
                      >
                        <Ionicons
                          name={o.icon}
                          size={16}
                          color={on ? colors.blue : colors.muted}
                        />
                        <Text style={[styles.visItemText, on && { color: colors.blue }]}>
                          {o.label}
                        </Text>
                        {on ? (
                          <Ionicons name="checkmark" size={16} color={colors.blue} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </Animated.View>
              ) : null}

              {/* Type chips — Reddit-style horizontal */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.typeChips}
                style={styles.typeChipsScroll}
              >
                {QUICK_TYPES.map((id) => {
                  const t = typeMeta(id);
                  const on = kind === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => selectKind(id)}
                      style={[
                        styles.typeChip,
                        on && {
                          backgroundColor: isDark ? `${t.accent}22` : t.soft,
                          borderColor: t.accent,
                        },
                      ]}
                    >
                      <Ionicons
                        name={t.icon}
                        size={13}
                        color={on ? t.accent : colors.muted}
                      />
                      <Text
                        style={[styles.typeChipText, on && { color: t.accent }]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Headlines for structured types */}
              {kind === "achievement" && (
                <TextInput
                  value={achievementLabel}
                  onChangeText={setAchievementLabel}
                  placeholder="Win headline — e.g. Closed Series A 🚀"
                  placeholderTextColor={colors.muted3}
                  style={styles.headline}
                />
              )}
              {(kind === "event" || kind === "product") && (
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder={kind === "event" ? "Event title" : "Product name"}
                  placeholderTextColor={colors.muted3}
                  style={styles.headline}
                />
              )}

              {/* Main body — fills the composer so it never looks empty. */}
              <TextInput
                multiline
                value={text}
                onChangeText={setText}
                placeholder={placeholderFor(kind)}
                placeholderTextColor={colors.muted3}
                style={[styles.body, { minHeight: bodyMinHeight }]}
                textAlignVertical="top"
                maxLength={charLimit}
                autoFocus
              />
            </View>
          </View>

          {/* Media — IG large cards */}
          {media.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.mediaStrip}
              decelerationRate="fast"
              snapToInterval={singleMedia ? undefined : 236}
            >
              {media.map((m) => {
                const frame = FRAME_STYLES.find((f) => f.id === m.style) ?? FRAME_STYLES[0];
                return (
                  <Animated.View
                    key={m.id}
                    entering={FadeIn.duration(160)}
                    layout={Layout.springify()}
                  >
                    <View
                      style={[
                        styles.mediaCard,
                        singleMedia && styles.mediaCardSolo,
                        { borderRadius: Math.min(16, frame.radius || 16) },
                      ]}
                    >
                      <Image
                        source={{ uri: m.uri }}
                        style={styles.mediaImg}
                        contentFit="cover"
                      />
                      {m.kind === "video" && (
                        <View style={styles.mediaBadge}>
                          <Ionicons name="play" size={12} color="#fff" />
                          <Text style={styles.mediaBadgeText}>Video</Text>
                        </View>
                      )}
                      {m.kind === "gif" && (
                        <View style={[styles.mediaBadge, styles.gifTag]}>
                          <Text style={styles.mediaBadgeText}>GIF</Text>
                        </View>
                      )}
                      {m.kind === "image" && (
                        <Pressable
                          onPress={() => setEditingId(m.id)}
                          style={styles.mediaEdit}
                          hitSlop={4}
                        >
                          <Ionicons name="options-outline" size={14} color="#fff" />
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => removeMedia(m.id)}
                        style={styles.mediaRemove}
                        hitSlop={4}
                      >
                        <Ionicons name="close" size={14} color="#fff" />
                      </Pressable>
                    </View>
                  </Animated.View>
                );
              })}
              {supportsMedia && media.length < 10 && (
                <Pressable
                  onPress={() => void pickMedia("mixed")}
                  style={[styles.mediaAdd, singleMedia && styles.mediaAddTall]}
                >
                  <View style={styles.mediaAddInner}>
                    <Ionicons name="add" size={26} color={colors.muted} />
                    <Text style={styles.mediaAddLabel}>Add</Text>
                  </View>
                </Pressable>
              )}
            </ScrollView>
          )}

          {/* Poll — Reddit option list */}
          {kind === "poll" && (
            <Animated.View entering={FadeInDown.duration(160)} style={styles.block}>
              <Text style={styles.blockLabel}>Options</Text>
              {pollOptions.map((opt, i) => (
                <View key={i} style={styles.pollRow}>
                  <View style={styles.pollLetter}>
                    <Text style={styles.pollLetterText}>
                      {String.fromCharCode(65 + i)}
                    </Text>
                  </View>
                  <TextInput
                    value={opt}
                    onChangeText={(v) => setOption(i, v)}
                    placeholder={`Option ${i + 1}`}
                    placeholderTextColor={colors.muted3}
                    style={styles.pollInput}
                  />
                  {pollOptions.length > 2 ? (
                    <Pressable
                      onPress={() => setPollOptions((o) => o.filter((_, j) => j !== i))}
                      hitSlop={10}
                      style={styles.pollRemove}
                    >
                      <Ionicons name="close" size={18} color={colors.muted} />
                    </Pressable>
                  ) : (
                    <View style={{ width: 32 }} />
                  )}
                </View>
              ))}
              {pollOptions.length < 6 && (
                <Pressable
                  onPress={() => setPollOptions((o) => [...o, ""])}
                  style={styles.addRow}
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.blue} />
                  <Text style={styles.addRowText}>Add option</Text>
                </Pressable>
              )}
              <View style={styles.seg}>
                <Pressable
                  onPress={() => setPollAllowMultiple(false)}
                  style={[styles.segItem, !pollAllowMultiple && styles.segOn]}
                >
                  <Text style={[styles.segText, !pollAllowMultiple && styles.segTextOn]}>
                    Single choice
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setPollAllowMultiple(true)}
                  style={[styles.segItem, pollAllowMultiple && styles.segOn]}
                >
                  <Text style={[styles.segText, pollAllowMultiple && styles.segTextOn]}>
                    Multiple
                  </Text>
                </Pressable>
              </View>
            </Animated.View>
          )}

          {/* RFQ */}
          {kind === "requirement" && (
            <Animated.View entering={FadeInDown.duration(160)} style={styles.block}>
              <Text style={styles.blockLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {RFQ_CATEGORIES.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.chip, category === c && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, category === c && styles.chipTextOn]}>
                        {c}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.fieldGrid}>
                <IconField
                  icon="layers-outline"
                  label="Qty"
                  value={qty}
                  onChangeText={setQty}
                  placeholder="5,000 units"
                />
                <IconField
                  icon="cash-outline"
                  label="Budget"
                  value={budget}
                  onChangeText={setBudget}
                  placeholder="₹ range"
                />
                <IconField
                  icon="location-outline"
                  label="City"
                  value={city}
                  onChangeText={setCity}
                  placeholder="Deliver to"
                />
                <IconField
                  icon="time-outline"
                  label="Closes"
                  value={deadline}
                  onChangeText={setDeadline}
                  placeholder="7 days"
                />
              </View>
            </Animated.View>
          )}

          {/* Event */}
          {kind === "event" && (
            <Animated.View entering={FadeInDown.duration(160)} style={styles.block}>
              <Text style={styles.blockLabel}>Details</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipRow}>
                  {EVENT_CATEGORIES.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.chip, category === c && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, category === c && styles.chipTextOn]}>
                        {c}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.fieldGrid}>
                <IconField
                  icon="calendar-outline"
                  label="Date"
                  value={date}
                  onChangeText={setDate}
                  placeholder="YYYY-MM-DD"
                />
                <IconField
                  icon="time-outline"
                  label="Time"
                  value={time}
                  onChangeText={setTime}
                  placeholder="18:00"
                />
              </View>
              <View style={styles.seg}>
                <Pressable
                  onPress={() => setMode("In-person")}
                  style={[styles.segItem, mode === "In-person" && styles.segOn]}
                >
                  <Ionicons
                    name="business-outline"
                    size={14}
                    color={mode === "In-person" ? colors.text : colors.muted}
                  />
                  <Text style={[styles.segText, mode === "In-person" && styles.segTextOn]}>
                    In person
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMode("Online")}
                  style={[styles.segItem, mode === "Online" && styles.segOn]}
                >
                  <Ionicons
                    name="videocam-outline"
                    size={14}
                    color={mode === "Online" ? colors.text : colors.muted}
                  />
                  <Text style={[styles.segText, mode === "Online" && styles.segTextOn]}>
                    Online
                  </Text>
                </Pressable>
              </View>
              <IconField
                icon={mode === "Online" ? "link-outline" : "map-outline"}
                label={mode === "Online" ? "Link" : "Venue"}
                value={venue}
                onChangeText={setVenue}
                placeholder={mode === "Online" ? "Meeting URL" : "Venue name"}
                full
              />
            </Animated.View>
          )}

          {/* Product */}
          {kind === "product" && (
            <Animated.View entering={FadeInDown.duration(160)} style={styles.block}>
              <Text style={styles.blockLabel}>Pricing</Text>
              <View style={styles.fieldGrid}>
                <IconField
                  icon="pricetag-outline"
                  label="Price"
                  value={price}
                  onChangeText={setPrice}
                  placeholder="999"
                />
                <IconField
                  icon="cube-outline"
                  label="Unit"
                  value={unit}
                  onChangeText={setUnit}
                  placeholder="piece"
                />
                <IconField
                  icon="layers-outline"
                  label="MOQ"
                  value={moq}
                  onChangeText={setMoq}
                  placeholder="Min order"
                  full
                />
              </View>
            </Animated.View>
          )}

          {/* GIF tray */}
          {showGif && (
            <Animated.View entering={FadeInDown.duration(140)} style={styles.gifTray}>
              <Text style={styles.blockLabel}>Pick a GIF</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.gifRow}
              >
                {GIF_PACK.map((g) => (
                  <Pressable key={g.id} onPress={() => addGif(g)} style={styles.gifItem}>
                    <Image source={{ uri: g.url }} style={styles.gifImg} contentFit="cover" />
                    <Text style={styles.gifLabel} numberOfLines={1}>
                      {g.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </Animated.View>
          )}

          <View style={{ height: 20 }} />
        </ScrollView>

      </KeyboardAvoidingView>

      {editing && editing.kind === "image" ? (
        <MediaEditor
          visible
          uri={editing.uri}
          onClose={() => setEditingId(null)}
          onDone={(result) => {
            setMedia((prev) =>
              prev.map((m) =>
                m.id === editing.id
                  ? {
                      ...m,
                      uri: result.uri,
                      filter: result.filter,
                      style: result.style,
                      width: result.width ?? m.width,
                      height: result.height ?? m.height,
                      edited: true,
                    }
                  : m,
              ),
            );
            setEditingId(null);
          }}
        />
      ) : null}
    </View>
  );
}

function Tool({
  icon,
  onPress,
  active,
  disabled,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      style={[
        styles.toolBtn,
        active && styles.toolBtnOn,
        disabled && { opacity: 0.32 },
      ]}
      hitSlop={4}
    >
      <Ionicons
        name={icon}
        size={20}
        color={active ? colors.blue : colors.muted}
      />
      <Text style={[styles.toolLabel, active && styles.toolLabelOn]}>{label}</Text>
    </Pressable>
  );
}

function IconField({
  icon,
  label,
  value,
  onChangeText,
  placeholder,
  full,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  full?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.iconField, full && styles.iconFieldFull]}>
      <View style={styles.iconFieldHead}>
        <Ionicons name={icon} size={13} color={colors.muted} />
        <Text style={styles.iconFieldLabel}>{label}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3}
        style={styles.iconFieldInput}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: {
    flex: 1,
    backgroundColor: c.surface,
  },

  /* Top bar */
  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 2,
  },
  closeHit: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: "700" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  postBtn: {
    backgroundColor: c.blue,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    minWidth: 68,
    minHeight: 34,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    boxShadow: shadow(0, 3, 8, c.blue, 0.28),
  },
  postBtnOff: {
    opacity: 0.38,
    boxShadow: "none",
  },
  postBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
    letterSpacing: -0.2,
  },

  scroll: {
    paddingBottom: 24,
    flexGrow: 1,
  },

  /* Thread (X) */
  thread: {
    flexDirection: "row" as const,
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 12,
    alignItems: "flex-start" as const,
  },
  threadRail: {
    width: 42,
    alignItems: "center" as const,
  },
  threadLine: {
    height: 30,
    width: 2,
    marginTop: 8,
    borderRadius: 1,
    backgroundColor: c.border,
    opacity: 0.7,
  },
  threadBody: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 4,
  },
  authorName: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.25,
    marginBottom: 6,
  },
  audience: {
    alignSelf: "flex-start" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderWidth: 1,
    borderColor: c.blue,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginBottom: 10,
  },
  audienceText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.blue,
  },

  visMenu: {
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
  },
  visItem: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  visItemOn: {
    backgroundColor: c.blueSoft,
  },
  visItemText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.text,
  },

  typeChipsScroll: {
    marginBottom: 6,
    marginHorizontal: -2,
  },
  typeChips: {
    gap: 6,
    paddingVertical: 2,
    paddingRight: 8,
  },
  typeChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card2,
  },
  typeChipText: {
    fontSize: 12.5,
    fontWeight: "700" as const,
    color: c.muted,
    letterSpacing: -0.15,
  },

  headline: {
    marginTop: 8,
    fontSize: 19,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.4,
    paddingVertical: 4,
  },
  body: {
    marginTop: 4,
    minHeight: 160,
    fontSize: 17,
    lineHeight: 25,
    fontWeight: "400" as const,
    color: c.text,
    letterSpacing: -0.2,
    paddingVertical: 6,
    paddingRight: 4,
  },

  /* Media */
  mediaStrip: {
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 10,
  },
  mediaCard: {
    width: 220,
    height: 280,
    borderRadius: 16,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
    boxShadow: shadow(0, 4, 12, "#000", 0.12),
  },
  mediaCardSolo: {
    width: 300,
    height: 360,
  },
  mediaImg: {
    width: "100%",
    height: "100%",
  },
  mediaBadge: {
    position: "absolute" as const,
    left: 10,
    bottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  gifTag: {},
  mediaBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  mediaEdit: {
    position: "absolute" as const,
    right: 10,
    bottom: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  mediaRemove: {
    position: "absolute" as const,
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  mediaAdd: {
    width: 100,
    height: 280,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: c.border,
    borderStyle: "dashed" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  mediaAddTall: {
    height: 360,
  },
  mediaAddInner: {
    alignItems: "center" as const,
    gap: 4,
  },
  mediaAddLabel: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },

  /* Blocks */
  block: {
    marginTop: 14,
    marginHorizontal: 14,
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  blockLabel: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.muted,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
    marginBottom: 2,
  },

  pollRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderRadius: 14,
    paddingLeft: 8,
    paddingRight: 4,
    backgroundColor: c.inputBg,
    minHeight: 48,
  },
  pollLetter: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  pollLetterText: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.blue,
  },
  pollInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "500" as const,
    color: c.text,
  },
  pollRemove: {
    width: 32,
    height: 32,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  addRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  addRowText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.blue,
  },

  seg: {
    flexDirection: "row" as const,
    backgroundColor: c.card2,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segItem: {
    flex: 1,
    flexDirection: "row" as const,
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  segOn: {
    backgroundColor: c.surface,
    boxShadow: shadow(0, 1, 4, "#000", 0.07),
  },
  segText: {
    fontSize: 13,
    fontWeight: "600" as const,
    color: c.muted,
  },
  segTextOn: {
    color: c.text,
    fontWeight: "800" as const,
  },

  chipRow: { flexDirection: "row" as const, gap: 6, paddingBottom: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "700" as const,
    color: c.muted,
  },
  chipTextOn: {
    color: c.blue,
  },

  fieldGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
  iconField: {
    width: "48%",
    flexGrow: 1,
    minWidth: "46%",
    gap: 5,
  },
  iconFieldFull: {
    width: "100%",
    minWidth: "100%",
  },
  iconFieldHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  iconFieldLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
    letterSpacing: 0.2,
  },
  iconFieldInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.inputBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
  },

  gifTray: {
    marginTop: 12,
    marginHorizontal: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    gap: 10,
  },
  gifRow: {
    gap: 10,
    paddingBottom: 4,
  },
  gifItem: {
    width: 96,
    gap: 4,
  },
  gifImg: {
    width: 96,
    height: 96,
    borderRadius: 14,
    backgroundColor: c.card2,
  },
  gifLabel: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
    textAlign: "center" as const,
  },

  /* Top composer action rail */
  dock: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    backgroundColor: c.surface,
    paddingVertical: 6,
    paddingHorizontal: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    boxShadow: shadow(0, 3, 10, "#000", 0.04),
    zIndex: 3,
  },
  dockScroll: { flex: 1 },
  dockTools: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "flex-start" as const,
    gap: 4,
    paddingRight: 6,
  },
  toolBtn: {
    width: 52,
    height: 48,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 2,
  },
  toolBtnOn: {
    backgroundColor: c.blueSoft,
  },
  toolLabel: {
    color: c.muted,
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: "700" as const,
  },
  toolLabelOn: { color: c.blue, fontWeight: "900" as const },

  charWrap: {
    width: 36,
    height: 44,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginLeft: 2,
  },
  /* AI enhance button (right of the tool row) */
  aiWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    marginLeft: 4,
    paddingRight: 2,
  },
  aiCount: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  aiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  aiBtnOn: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue,
  },
  charRing: {
    width: 22,
    height: 22,
    position: "absolute" as const,
  },
  charRingTrack: {
    ...StyleSheet.absoluteFill,
    borderRadius: 11,
    borderWidth: 2.5,
  },
  charRingFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 11,
    borderWidth: 2.5,
  },
  charCount: {
    fontSize: 10,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
}));
