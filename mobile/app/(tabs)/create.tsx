import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInRight, Layout } from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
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
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { colors } from "@/lib/theme";

export default function Create() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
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

  // Type-specific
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

  // Media editor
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

  async function pickMedia(modePick: "image" | "video" | "mixed" = "mixed") {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return Alert.alert("Photos permission needed", "Allow access to attach media.");
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:
        modePick === "image" ? ["images"] : modePick === "video" ? ["videos"] : ["images", "videos"],
      allowsMultipleSelection: modePick !== "video",
      selectionLimit: 10 - media.length,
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

    // Open editor for first new image automatically
    const firstImage = next.find((m) => m.kind === "image");
    if (firstImage) setEditingId(firstImage.id);
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return Alert.alert("Camera permission needed", "Allow camera to take a photo.");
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

  async function uploadOne(userId: string, postId: string, item: ComposerMedia, position: number) {
    if (!supabase) throw new Error("Supabase not configured");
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
    const response = await fetch(item.uri);
    const bytes = await response.arrayBuffer();
    const isVideo = item.kind === "video";
    const ext = (
      item.fileName?.split(".").pop() ||
      (isVideo ? "mp4" : item.uri.toLowerCase().includes(".png") ? "png" : "jpg")
    ).replace(/[^a-z0-9]/gi, "");
    const path = `${userId}/${postId}-${Date.now()}-${position}.${ext}`;
    const contentType =
      item.mimeType || (isVideo ? "video/mp4" : ext === "png" ? "image/png" : "image/jpeg");
    const { error: uploadError } = await supabase.storage
      .from("post-media")
      .upload(path, bytes, { contentType, upsert: false });
    if (uploadError) throw uploadError;
    const { data: url } = supabase.storage.from("post-media").getPublicUrl(path);
    const { error: mediaError } = await supabase.from("post_media").insert({
      post_id: postId,
      kind: isVideo ? "video" : item.kind === "gif" ? "gif" : "image",
      url: url.publicUrl,
      label: item.fileName || item.filter || null,
      position,
    });
    if (mediaError) throw mediaError;
  }

  async function publish() {
    if (!canPublish) return;
    const client = supabase;
    if (!client) {
      return Alert.alert("Configuration needed", "Add Supabase environment values before publishing.");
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
      if (kind === "requirement") {
        const bits = [
          category && `Category: ${category}`,
          qty && `Qty: ${qty}`,
          budget && `Budget: ${budget}`,
          city && `Deliver to: ${city}`,
          deadline && `Closes: ${deadline}`,
        ].filter(Boolean);
        if (bits.length) body = `${body}\n\n${bits.join(" · ")}`;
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
      if (kind === "product") {
        body = [
          title.trim(),
          price && `₹${price}${unit ? ` / ${unit}` : ""}`,
          moq && `MOQ: ${moq}`,
          text.trim(),
        ]
          .filter(Boolean)
          .join("\n");
      }
      if (!body && media.length) body = " ";

      const { data: post, error } = await client
        .from("posts")
        .insert({
          author_id: user.id,
          kind: kind === "product" || kind === "event" || kind === "community" ? "update" : kind,
          text: body || " ",
          visibility,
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

      router.replace("/(tabs)/home");
    } catch (error) {
      Alert.alert(
        "Could not publish",
        error instanceof Error ? error.message : "Try again in a moment.",
      );
    } finally {
      setSaving(false);
    }
  }

  const vis = VIS_OPTIONS.find((v) => v.id === visibility) ?? VIS_OPTIONS[0];

  return (
    <View style={[styles.page, { paddingTop: Math.max(insets.top, 8) }]}>
      <LinearGradient
        colors={["#F4F7FC", "#EEF3FB", "#F7F9FC"]}
        style={StyleSheet.absoluteFill}
      />

      {/* Top bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.navigate("/(tabs)/home")}
          style={styles.iconCircle}
          hitSlop={8}
        >
          <Ionicons name="close" size={20} color={colors.text} />
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={styles.topTitle}>New post</Text>
          <Text style={styles.topSub}>{meta.sub}</Text>
        </View>
        <Pressable
          disabled={saving || !canPublish}
          onPress={() => void publish()}
          style={[styles.postPill, (!canPublish || saving) && styles.postPillOff]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.postPillText}>{ctaLabel(kind)}</Text>
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={8}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Type rail */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.typeRail}
          >
            {CREATE_TYPES.map((t, i) => {
              const on = kind === t.id;
              return (
                <Animated.View key={t.id} entering={FadeInRight.delay(i * 30).springify()}>
                  <Pressable
                    onPress={() => {
                      setKind(t.id);
                      setShowGif(false);
                    }}
                    style={[
                      styles.typeChip,
                      on && { backgroundColor: t.accent, borderColor: t.accent },
                    ]}
                  >
                    <View
                      style={[
                        styles.typeIcon,
                        { backgroundColor: on ? "rgba(255,255,255,0.2)" : t.soft },
                      ]}
                    >
                      <Ionicons name={t.icon} size={16} color={on ? "#fff" : t.accent} />
                    </View>
                    <Text style={[styles.typeLabel, on && styles.typeLabelOn]}>{t.label}</Text>
                  </Pressable>
                </Animated.View>
              );
            })}
          </ScrollView>

          {/* Author + visibility */}
          <View style={styles.authorRow}>
            <Avatar name={displayName} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.authorName} numberOfLines={1}>
                {displayName}
              </Text>
              <Pressable onPress={() => setShowVis((v) => !v)} style={styles.visChip}>
                <Ionicons name={vis.icon} size={13} color={colors.blue} />
                <Text style={styles.visText}>{vis.label}</Text>
                <Ionicons name="chevron-down" size={12} color={colors.blue} />
              </Pressable>
            </View>
          </View>

          {showVis && (
            <Animated.View entering={FadeIn} style={styles.visMenu}>
              {VIS_OPTIONS.map((o) => {
                const on = visibility === o.id;
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      setVisibility(o.id);
                      setShowVis(false);
                    }}
                    style={[styles.visItem, on && styles.visItemOn]}
                  >
                    <Ionicons name={o.icon} size={16} color={on ? colors.blue : colors.muted} />
                    <Text style={[styles.visItemText, on && { color: colors.blue }]}>{o.label}</Text>
                    {on ? <Ionicons name="checkmark" size={16} color={colors.blue} /> : null}
                  </Pressable>
                );
              })}
            </Animated.View>
          )}

          {/* Editor card */}
          <Animated.View layout={Layout.springify()} style={styles.cardWrap}>
            <View style={styles.card}>
              {/* Type banner for non-update */}
              {kind !== "update" && (
                <View style={styles.banner}>
                  <View style={[styles.bannerIcon, { backgroundColor: meta.soft }]}>
                    <Ionicons name={meta.icon} size={16} color={meta.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bannerTitle}>{meta.label}</Text>
                    <Text style={styles.bannerSub}>{meta.sub}</Text>
                  </View>
                </View>
              )}

              {kind === "achievement" && (
                <TextInput
                  value={achievementLabel}
                  onChangeText={setAchievementLabel}
                  placeholder="Headline — e.g. Crossed 200 shipments 🚀"
                  placeholderTextColor={colors.muted}
                  style={styles.headlineInput}
                />
              )}

              {(kind === "event" || kind === "product") && (
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder={kind === "event" ? "Event title" : "Product name"}
                  placeholderTextColor={colors.muted}
                  style={styles.headlineInput}
                />
              )}

              <TextInput
                multiline
                value={text}
                onChangeText={setText}
                placeholder={placeholderFor(kind)}
                placeholderTextColor={colors.muted}
                style={[
                  styles.input,
                  {
                    minHeight: kind === "poll" || kind === "event" || kind === "product" ? 72 : 120,
                  },
                ]}
              />

              {/* Media strip */}
              {media.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.mediaStrip}
                >
                  {media.map((m) => {
                    const frame = FRAME_STYLES.find((f) => f.id === m.style) ?? FRAME_STYLES[0];
                    return (
                      <Animated.View key={m.id} entering={FadeIn} style={styles.mediaCard}>
                        <View
                          style={[
                            styles.mediaThumb,
                            {
                              borderRadius: frame.radius,
                              borderWidth: frame.border ? 1 : 0,
                              borderColor: "rgba(255,255,255,0.35)",
                              padding: frame.padding ? 4 : 0,
                              backgroundColor: frame.bg ?? "#0F172A",
                            },
                          ]}
                        >
                          <Image
                            source={{ uri: m.uri }}
                            style={[
                              styles.mediaImg,
                              { borderRadius: Math.max(0, frame.radius - 4) },
                            ]}
                            contentFit="cover"
                          />
                          {m.kind === "video" && (
                            <View style={styles.mediaBadge}>
                              <Ionicons name="play" size={12} color="#fff" />
                            </View>
                          )}
                          {m.kind === "gif" && (
                            <View style={[styles.mediaBadge, { left: 8, right: undefined }]}>
                              <Text style={styles.gifBadge}>GIF</Text>
                            </View>
                          )}
                          {m.kind === "image" && (
                            <Pressable
                              onPress={() => setEditingId(m.id)}
                              style={styles.editFab}
                            >
                              <Ionicons name="sparkles" size={14} color="#fff" />
                              <Text style={styles.editFabText}>Edit</Text>
                            </Pressable>
                          )}
                          <Pressable onPress={() => removeMedia(m.id)} style={styles.removeFab}>
                            <Ionicons name="close" size={14} color="#fff" />
                          </Pressable>
                        </View>
                      </Animated.View>
                    );
                  })}
                  {supportsMedia && media.length < 10 && (
                    <Pressable onPress={() => void pickMedia("mixed")} style={styles.addMore}>
                      <Ionicons name="add" size={28} color={colors.blue} />
                      <Text style={styles.addMoreText}>Add</Text>
                    </Pressable>
                  )}
                </ScrollView>
              )}

              {/* Requirement fields */}
              {kind === "requirement" && (
                <View style={styles.fieldsGrid}>
                  <FieldChip label="Category">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.chipRow}>
                        {RFQ_CATEGORIES.map((c) => (
                          <Pressable
                            key={c}
                            onPress={() => setCategory(c)}
                            style={[styles.miniChip, category === c && styles.miniChipOn]}
                          >
                            <Text
                              style={[styles.miniChipText, category === c && styles.miniChipTextOn]}
                            >
                              {c}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </ScrollView>
                  </FieldChip>
                  <View style={styles.row2}>
                    <SoftInput
                      label="Quantity"
                      value={qty}
                      onChangeText={setQty}
                      placeholder="5,000 m / mo"
                      dark={false}
                    />
                    <SoftInput
                      label="Budget"
                      value={budget}
                      onChangeText={setBudget}
                      placeholder="₹11–12L"
                      dark={false}
                    />
                  </View>
                  <View style={styles.row2}>
                    <SoftInput
                      label="Deliver to"
                      value={city}
                      onChangeText={setCity}
                      placeholder="City"
                      dark={false}
                    />
                    <SoftInput
                      label="Closes in"
                      value={deadline}
                      onChangeText={setDeadline}
                      placeholder="7 days"
                      dark={false}
                    />
                  </View>
                </View>
              )}

              {/* Poll */}
              {kind === "poll" && (
                <View style={styles.pollBlock}>
                  <Text style={styles.sectionLabel}>Options</Text>
                  {pollOptions.map((opt, i) => (
                    <View key={i} style={styles.optionRow}>
                      <View style={styles.optionNum}>
                        <Text style={styles.optionNumText}>{i + 1}</Text>
                      </View>
                      <TextInput
                        value={opt}
                        onChangeText={(v) => setOption(i, v)}
                        placeholder={`Option ${i + 1}`}
                        placeholderTextColor={colors.muted}
                        style={styles.optionInput}
                      />
                      {pollOptions.length > 2 ? (
                        <Pressable
                          onPress={() =>
                            setPollOptions((o) => o.filter((_, j) => j !== i))
                          }
                          hitSlop={8}
                        >
                          <Ionicons name="close-circle" size={20} color={colors.muted} />
                        </Pressable>
                      ) : (
                        <View style={{ width: 20 }} />
                      )}
                    </View>
                  ))}
                  {pollOptions.length < 6 && (
                    <Pressable
                      onPress={() => setPollOptions((o) => [...o, ""])}
                      style={styles.addOption}
                    >
                      <Ionicons name="add" size={18} color={colors.blue} />
                      <Text style={styles.addOptionText}>Add option</Text>
                    </Pressable>
                  )}
                  <View style={styles.rules}>
                    <Pressable
                      onPress={() => setPollAllowMultiple(false)}
                      style={[styles.ruleCard, !pollAllowMultiple && styles.ruleOn]}
                    >
                      <Text style={styles.ruleTitle}>Single</Text>
                      <Text style={styles.ruleSub}>One choice</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPollAllowMultiple(true)}
                      style={[styles.ruleCard, pollAllowMultiple && styles.ruleOn]}
                    >
                      <Text style={styles.ruleTitle}>Multiple</Text>
                      <Text style={styles.ruleSub}>Select many</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Event */}
              {kind === "event" && (
                <View style={styles.fieldsGrid}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chipRow}>
                      {EVENT_CATEGORIES.map((c) => (
                        <Pressable
                          key={c}
                          onPress={() => setCategory(c)}
                          style={[styles.miniChip, category === c && styles.miniChipOn]}
                        >
                          <Text
                            style={[styles.miniChipText, category === c && styles.miniChipTextOn]}
                          >
                            {c}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                  <View style={styles.row2}>
                    <SoftInput
                      label="Date"
                      value={date}
                      onChangeText={setDate}
                      placeholder="2026-08-01"
                      dark={false}
                    />
                    <SoftInput
                      label="Time"
                      value={time}
                      onChangeText={setTime}
                      placeholder="18:00"
                      dark={false}
                    />
                  </View>
                  <View style={styles.rules}>
                    <Pressable
                      onPress={() => setMode("In-person")}
                      style={[styles.ruleCard, mode === "In-person" && styles.ruleOn]}
                    >
                      <Text style={styles.ruleTitle}>In-person</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setMode("Online")}
                      style={[styles.ruleCard, mode === "Online" && styles.ruleOn]}
                    >
                      <Text style={styles.ruleTitle}>Online</Text>
                    </Pressable>
                  </View>
                  <SoftInput
                    label="Venue / link"
                    value={venue}
                    onChangeText={setVenue}
                    placeholder={mode === "Online" ? "Meeting link" : "Venue"}
                    dark={false}
                  />
                </View>
              )}

              {/* Product */}
              {kind === "product" && (
                <View style={styles.fieldsGrid}>
                  <View style={styles.row2}>
                    <SoftInput
                      label="Price"
                      value={price}
                      onChangeText={setPrice}
                      placeholder="999"
                      dark={false}
                    />
                    <SoftInput
                      label="Unit"
                      value={unit}
                      onChangeText={setUnit}
                      placeholder="piece"
                      dark={false}
                    />
                  </View>
                  <SoftInput
                    label="MOQ"
                    value={moq}
                    onChangeText={setMoq}
                    placeholder="Minimum order qty"
                    dark={false}
                  />
                </View>
              )}
            </View>
          </Animated.View>

          {/* GIF tray */}
          {showGif && (
            <Animated.View entering={FadeInDown} style={styles.gifTray}>
              <Text style={styles.sectionLabel}>Pick a GIF</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {GIF_PACK.map((g) => (
                  <Pressable key={g.id} onPress={() => addGif(g)} style={styles.gifItem}>
                    <Image source={{ uri: g.url }} style={styles.gifImg} contentFit="cover" />
                    <Text style={styles.gifLabel}>{g.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </Animated.View>
          )}

          <View style={{ height: 100 }} />
        </ScrollView>

        {/* Bottom dock */}
        {supportsMedia && (
          <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 12) + 78 }]}>
            <View style={styles.dockInner}>
              <DockBtn
                icon="image-outline"
                label="Photo"
                color="#2166E5"
                onPress={() => void pickMedia("image")}
              />
              <DockBtn
                icon="videocam-outline"
                label="Video"
                color="#7C3AED"
                onPress={() => void pickMedia("video")}
              />
              <DockBtn
                icon="camera-outline"
                label="Camera"
                color="#0E9F6E"
                onPress={() => void takePhoto()}
              />
              <DockBtn
                icon="happy-outline"
                label="GIF"
                color="#D97706"
                active={showGif}
                onPress={() => setShowGif((v) => !v)}
              />
              <DockBtn
                icon="stats-chart-outline"
                label="Poll"
                color="#0891B2"
                onPress={() => setKind("poll")}
              />
            </View>
          </View>
        )}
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

function DockBtn({
  icon,
  label,
  color,
  onPress,
  active,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.dockBtn, active && { backgroundColor: `${color}18` }]}>
      <View style={[styles.dockIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={styles.dockLabel}>{label}</Text>
    </Pressable>
  );
}

function FieldChip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

function SoftInput({
  label,
  value,
  onChangeText,
  placeholder,
  dark,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  dark?: boolean;
}) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[styles.fieldLabel, dark && { color: "rgba(255,255,255,0.65)" }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={dark ? "rgba(255,255,255,0.35)" : colors.muted}
        style={[
          styles.softInput,
          dark && {
            backgroundColor: "rgba(255,255,255,0.08)",
            borderColor: "rgba(255,255,255,0.12)",
            color: "#F8FAFC",
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 10,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  topCenter: { flex: 1 },
  topTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  topSub: { color: colors.muted, fontSize: 11, marginTop: 1, fontWeight: "600" },
  postPill: {
    backgroundColor: colors.blue,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 88,
  },
  postPillOff: { opacity: 0.4 },
  postPillText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  scroll: { paddingBottom: 24 },
  typeRail: { paddingHorizontal: 14, gap: 8, paddingVertical: 6 },
  typeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
  },
  typeIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  typeLabel: { color: colors.text, fontSize: 13, fontWeight: "800" },
  typeLabelOn: { color: "#fff" },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    marginTop: 12,
  },
  authorName: { color: colors.text, fontWeight: "800", fontSize: 15 },
  visChip: {
    marginTop: 4,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  visText: { color: colors.blue, fontSize: 12, fontWeight: "800" },
  visMenu: {
    marginTop: 10,
    marginHorizontal: 16,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  visItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  visItemOn: { backgroundColor: colors.softBlue },
  visItemText: { flex: 1, color: colors.text, fontWeight: "700", fontSize: 13 },
  sectionLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 10,
  },
  cardWrap: { marginTop: 14, marginHorizontal: 14 },
  card: {
    borderRadius: 24,
    padding: 16,
    minHeight: 200,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    padding: 10,
    marginBottom: 12,
    backgroundColor: colors.bg,
  },
  bannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: { fontWeight: "800", fontSize: 13, color: colors.text },
  bannerSub: { fontSize: 11, marginTop: 1, fontWeight: "600", color: colors.muted },
  headlineInput: {
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    color: colors.text,
  },
  input: {
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: "top",
    minHeight: 120,
    color: colors.text,
  },
  mediaStrip: { gap: 12, paddingTop: 14, paddingBottom: 4 },
  mediaCard: { width: 148 },
  mediaThumb: {
    width: 148,
    height: 168,
    overflow: "hidden",
  },
  mediaImg: { width: "100%", height: "100%" },
  mediaBadge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  gifBadge: { color: "#fff", fontSize: 10, fontWeight: "900" },
  editFab: {
    position: "absolute",
    left: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(37,99,235,0.92)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  editFabText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  removeFab: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  addMore: {
    width: 100,
    height: 168,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.5)",
    gap: 4,
  },
  addMoreText: { color: colors.blue, fontWeight: "800", fontSize: 12 },
  fieldsGrid: { marginTop: 14, gap: 12 },
  row2: { flexDirection: "row", gap: 10 },
  fieldLabel: { color: colors.muted, fontSize: 11, fontWeight: "800" },
  softInput: {
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 11 : 8,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  chipRow: { flexDirection: "row", gap: 8 },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniChipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  miniChipText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  miniChipTextOn: { color: "#fff" },
  pollBlock: { marginTop: 12, gap: 8 },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  optionNum: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  optionNumText: { fontWeight: "800", fontSize: 11, color: colors.muted },
  optionInput: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 11 : 8,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  addOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  addOptionText: { color: colors.blue, fontWeight: "800", fontSize: 13 },
  rules: { flexDirection: "row", gap: 8, marginTop: 4 },
  ruleCard: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  ruleOn: {
    borderColor: colors.blue,
    backgroundColor: colors.softBlue,
  },
  ruleTitle: { fontWeight: "800", fontSize: 13, color: colors.text },
  ruleSub: { marginTop: 2, fontSize: 11, color: colors.muted, fontWeight: "600" },
  gifTray: {
    marginTop: 12,
    marginHorizontal: 14,
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gifItem: { width: 100 },
  gifImg: { width: 100, height: 80, borderRadius: 12, backgroundColor: colors.border },
  gifLabel: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
    textAlign: "center",
  },
  dock: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: "rgba(255,255,255,0.96)",
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  dockInner: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
  },
  dockBtn: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 14,
    minWidth: 60,
  },
  dockIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  dockLabel: { fontSize: 10, fontWeight: "800", color: colors.muted },
});
