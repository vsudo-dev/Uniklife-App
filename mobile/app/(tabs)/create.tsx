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
import { useMe } from "@/lib/me";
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
import { Touchable } from "@/components/ui/press";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  Layout,
  SlideInDown,
} from "react-native-reanimated";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { GlassSurface } from "@/components/glass-surface";
import { CompleteProfileSheet } from "@/components/complete-profile-sheet";
import { EMPTY_GATE, fetchPostGate, isGateError, type PostGate } from "@/lib/post-gate";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { canEditBusiness, listMyBusinesses } from "@/lib/business-profiles";
import { key } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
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
import {
  createCatalogueProduct,
  createRfqRow,
  rfqCloseHint,
  RFQ_EXPIRY_DEFAULT,
  RFQ_EXPIRY_PRESETS,
} from "@/lib/rfq";
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { compressImageAsync } from "@/lib/image-compress";
import { recomposePost } from "@/lib/ai-recompose";
import { uploadFileViaGateway } from "@/lib/storage-upload";
import { haptic } from "@/lib/haptics";
import { storage } from "@/lib/storage";
import { createEventRow } from "@/lib/events";
import { FEATURE, blockedReasonAll, checkFeature } from "@/lib/entitlements";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";

/**
 * What the post composer offers on its own.
 *
 * Requirement, Product, Community and Event are reached from where they belong — the
 * marketplace, the communities tab, the events tab — and open this screen focused on
 * just that one thing. Listing them here as chips would put two doors on the same room.
 */
const QUICK_TYPES: CreateKind[] = ["update", "poll", "question", "achievement"];

/** Opened for one of these, the screen shows that form and nothing else. */
const FOCUSED_KINDS = new Set<CreateKind>(["requirement", "product", "community", "event"]);

/**
 * Which plan feature each kind spends. Mirrors CREATE_FEATURE in the web store —
 * the two clients must charge the same allowance for the same action, or a user
 * gets a different answer depending on which one they opened.
 */
const CREATE_FEATURE: Partial<Record<CreateKind, string[]>> = {
  update: [FEATURE.postUpdate, FEATURE.posts],
  question: [FEATURE.postQuestion, FEATURE.posts],
  achievement: [FEATURE.postAchievement, FEATURE.posts],
  poll: [FEATURE.postPoll, FEATURE.posts],
  requirement: [FEATURE.rfqCreate],
  event: [FEATURE.eventsCreate],
  product: [FEATURE.catalogue],
  community: [FEATURE.communitiesCreate],
};

/**
 * Which surface switch each kind needs, when it needs one. Kept apart from
 * CREATE_FEATURE because the two are enforced differently — see the note at the
 * gate itself. Mirrors CREATE_SURFACE in the web store.
 */
const CREATE_SURFACE: Partial<Record<CreateKind, { keys: string[]; noun: string }>> = {
  requirement: { keys: [FEATURE.surfaceRequirements], noun: "Requirements" },
  /* Both, because posting is a child of the section it fills. */
  product: { keys: [FEATURE.surfaceProducts, FEATURE.productCreate], noun: "Product posting" },
};

/** Attachments are gated by media kind — video and documents are Pro levers. */
const MEDIA_FEATURE: Record<string, string> = {
  image: FEATURE.mediaImage,
  gif: FEATURE.mediaImage,
  video: FEATURE.mediaVideo,
  doc: FEATURE.mediaDoc,
};

/**
 * Every kind this screen can be OPENED for — which is not the same as the chips.
 *
 * Deriving this from QUICK_TYPES was a bug: trimming the chip row to real post types
 * also made ?kind=product, ?kind=event and ?kind=community unparseable, so those links
 * silently fell back to "update" and the marketplace's "List a product" button quietly
 * produced a status box. The chips are a menu; this is the routing contract, and the two
 * change for different reasons.
 */
const VALID_KINDS = new Set<string>(CREATE_TYPES.map((t) => t.id));

/** Auto-saved draft (text + structured fields; media isn't persisted — local
 *  file URIs go stale). Restored on open so a closed composer never loses work. */
const DRAFT_KEY = "ub-composer-draft-v1";
type ComposerDraft = {
  kind: CreateKind;
  text: string;
  visibility: Visibility;
  achievementLabel: string;
  title: string;
  qty: string;
  budget: string;
  city: string;
  category: string;
  deadline: string;
  date: string;
  time: string;
  mode: "Online" | "In-person";
  venue: string;
  price: string;
  unit: string;
  moq: string;
  pollOptions: string[];
  pollAllowMultiple: boolean;
};

/** True when the draft carries anything worth keeping. */
function draftHasContent(d: ComposerDraft): boolean {
  return !!(
    d.text.trim() ||
    d.achievementLabel.trim() ||
    d.title.trim() ||
    d.price.trim() ||
    d.pollOptions.some((o) => o.trim())
  );
}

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
  const headerH = insets.top + 66;
  // For a plain text post the writing surface fills the screen so it never looks
  // like an empty void. When there's media / a poll / structured fields below,
  // it stays compact so that content sits right under the text (not pushed off
  // the bottom). The content-aware value is derived in the render (needs state).
  // Body height for the empty state — clamped so the writing area fills the card
  // without ballooning it to full-screen height.
  const fullBodyHeight = Math.max(180, Math.min(300, winH - headerH - insets.bottom - 360));
  const { session, me } = useSession();
  const userId = session?.user?.id ?? null;
  const params = useLocalSearchParams<{ kind?: string; media?: string }>();
  /**
   * Arrived here FOR a requirement, product, community or event.
   *
   * Read from the route rather than from state so it survives the screen's own kind
   * changes: the chips are hidden, so nothing can move you off the thing you came for.
   */
  const focusedKind = (() => {
    const k = parseKind(params.kind);
    return k && FOCUSED_KINDS.has(k) ? k : null;
  })();
  const displayName = useMe().name;

  const [kind, setKind] = useState<CreateKind>("update");
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [media, setMedia] = useState<ComposerMedia[]>([]);
  const [saving, setSaving] = useState(false);
  // Publish progress (0..1) — drives the reference-style "Post Uploading" bar.
  const [progress, setProgress] = useState(0);
  /* Posting gate — the database enforces it (migration 0119); this is what
     turns a rejection into a sheet naming the missing fields. */
  const [gate, setGate] = useState<PostGate>(EMPTY_GATE);
  const [gateOpen, setGateOpen] = useState(false);
  const [showGif, setShowGif] = useState(false);
  const [showVis, setShowVis] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  /** Gentle, non-blaming inline error with a Retry — draft is kept intact. */
  const [publishError, setPublishError] = useState<string | null>(null);

  /**
   * "Post as" — you, or one of your businesses.
   *
   * Only businesses you actually manage are offered; the list comes from
   * listMyBusinesses, which is already role-filtered. Defaults to you, because
   * accidentally publishing a personal thought as a company is worse than the
   * reverse.
   */
  const { data: myBusinesses } = useCached(
    userId ? key("post-as-businesses", userId) : null,
    () => listMyBusinesses(userId),
    { ttl: 120_000, persist: true },
  );
  const postableBusinesses = useMemo(
    () => (myBusinesses ?? []).filter((b) => canEditBusiness(b.role)),
    [myBusinesses],
  );
  const [postAsBusinessId, setPostAsBusinessId] = useState<string | null>(null);
  const postingAs = postableBusinesses.find((b) => b.id === postAsBusinessId) ?? null;
  /** Flips true briefly after an auto-save so we can show a quiet "Draft saved". */
  const [draftSaved, setDraftSaved] = useState(false);
  const hydratedRef = useRef(false);
  /** Prevent double media picker when focus re-fires with same params */
  const handledIntentKey = useRef<string>("");

  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [achievementLabel, setAchievementLabel] = useState("");
  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  // Pre-selected so a posted RFQ always has an explicit, visible expiry.
  const [deadline, setDeadline] = useState(RFQ_EXPIRY_DEFAULT);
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

  // ── Auto-save drafts ─────────────────────────────────────────────────────
  // Restore any saved draft on first open (a deep-link kind/media intent wins).
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (params.kind || params.media) return;
    const d = storage.get<ComposerDraft | null>(DRAFT_KEY, null);
    if (!d || !draftHasContent(d)) return;
    setKind(d.kind ?? "update");
    setText(d.text ?? "");
    setVisibility(d.visibility ?? "public");
    setAchievementLabel(d.achievementLabel ?? "");
    setTitle(d.title ?? "");
    setQty(d.qty ?? "");
    setBudget(d.budget ?? "");
    setCity(d.city ?? "");
    setCategory(d.category ?? "");
    setDeadline(d.deadline || RFQ_EXPIRY_DEFAULT);
    setDate(d.date ?? "");
    setTime(d.time ?? "");
    setMode(d.mode ?? "In-person");
    setVenue(d.venue ?? "");
    setPrice(d.price ?? "");
    setUnit(d.unit ?? "");
    setMoq(d.moq ?? "");
    setPollOptions(Array.isArray(d.pollOptions) && d.pollOptions.length >= 2 ? d.pollOptions : ["", ""]);
    setPollAllowMultiple(!!d.pollAllowMultiple);
    setDraftSaved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the draft (debounced) so closing the composer never loses work.
  useEffect(() => {
    if (!hydratedRef.current) return;
    const draft: ComposerDraft = {
      kind, text, visibility, achievementLabel, title, qty, budget, city,
      category, deadline, date, time, mode, venue, price, unit, moq,
      pollOptions, pollAllowMultiple,
    };
    const t = setTimeout(() => {
      if (draftHasContent(draft)) {
        storage.set(DRAFT_KEY, draft);
        setDraftSaved(true);
      } else {
        storage.remove(DRAFT_KEY);
        setDraftSaved(false);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [
    kind, text, visibility, achievementLabel, title, qty, budget, city,
    category, deadline, date, time, mode, venue, price, unit, moq,
    pollOptions, pollAllowMultiple,
  ]);

  const meta = typeMeta(kind);

  /**
   * Requirements and products are posted from a business workspace.
   *
   * Enforced here rather than discovered at save time: without it someone could raise a
   * requirement as themselves, which is a request no supplier can evaluate.
   */
  const needsBusiness = kind === "requirement" || kind === "product";
  const hasBusiness = postableBusinesses.length > 0;

  useEffect(() => {
    // Pick the first business automatically so the common case — one business — needs
    // no decision at all.
    if (needsBusiness && !postAsBusinessId && postableBusinesses[0]) {
      setPostAsBusinessId(postableBusinesses[0].id);
    }
  }, [needsBusiness, postAsBusinessId, postableBusinesses]);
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
    if (kind === "requirement") return !!text.trim() && !!postAsBusinessId;
    if (kind === "achievement") return !!(achievementLabel.trim() || text.trim());
    if (kind === "event") return !!(title.trim() && date.trim());
    if (kind === "product") return !!(title.trim() && price.trim()) && !!postAsBusinessId;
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
    void userId; // the gateway keys objects by the authenticated JWT, not this arg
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
    /*
     * Two different vocabularies, and they were being conflated.
     *
     * The storage gateway's `kind` is a routing folder and accepts "gif";
     * `post_media.kind` is the `media_kind` enum, which is only
     * image | video | doc. Sending "gif" to the enum made every GIF post from
     * this app fail its post_media insert — and because that insert throws, the
     * whole publish failed rather than degrading. GIFs are images to the enum.
     */
    const uploadKind = isVideo ? "video" : item.kind === "gif" ? "gif" : "image";
    const dbKind = isVideo ? "video" : "image";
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
    void ext; // extension is derived server-side from mime + file uri now

    // R2-only: upload through the gateway (→ Cloudflare R2). Uses expo-file-
    // system's NATIVE multipart uploader — a JS `FormData` `{uri,name,type}`
    // part throws "Unsupported FormDataPart implementation" on current RN.
    const { url, error: gatewayError } = await uploadFileViaGateway({
      uri: uploadUri,
      type: contentType,
      kind: uploadKind,
    });
    if (!url) throw new Error(gatewayError || "Upload failed");
    const publicUrl = url;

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
    haptic("medium"); // immediate tactile response to the tap

    /* Ask before spending their effort: checking here means someone with an
       unfinished profile learns before they write, not after they hit Post. */
    const current = await fetchPostGate();
    setGate(current);
    if (current.checked && !current.complete) {
      haptic("warning");
      setGateOpen(true);
      return;
    }
    const client = supabase;
    if (!client) {
      setPublishError("You're offline right now — we couldn't reach the network. Check your connection and tap Retry.");
      return;
    }
    setPublishError(null);
    setProgress(0.08);
    setSaving(true);
    try {
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) throw new Error("Please sign in again before posting.");

      /*
       * Plan gate.
       *
       * The database triggers are the real enforcement, but this screen writes
       * several rows per publish — an events row, an RFQ row, a catalogue item,
       * then the feed post — and a trigger firing on the *last* of them would
       * leave the earlier ones behind. Asking first keeps the write atomic in
       * practice. Only a hard denial stops the flow; in warn mode the platform
       * has chosen not to block yet.
       */
      /*
       * Surface gate, checked apart from the plan gate above.
       *
       * `blockedReasonAll` only refuses in `hard` enforcement mode, which is
       * correct for a quota — nobody should lose a draft over the eleventh post
       * of the month — and wrong for a switch that says the section is not
       * available at all. `checkFeature` answers regardless of the mode.
       */
      const surface = CREATE_SURFACE[kind];
      if (surface) {
        const results = await Promise.all(surface.keys.map((k) => checkFeature(k, 0)));
        if (results.some((r) => !r.allowed && r.reason === "not_in_plan")) {
          setPublishError(`${surface.noun} isn't available right now.`);
          setSaving(false);
          setProgress(0);
          return;
        }
      }

      const gateFeatures = [
        ...(CREATE_FEATURE[kind] ?? []),
        // Attachments carry their own flags, deduped so three photos ask once.
        ...new Set(media.map((m) => MEDIA_FEATURE[m.kind === "video" ? "video" : "image"])),
      ].filter(Boolean);
      if (gateFeatures.length) {
        const blocked = await blockedReasonAll(gateFeatures);
        if (blocked) {
          setPublishError(blocked);
          setSaving(false);
          setProgress(0);
          return;
        }
      }

      let body = text.trim();
      if (kind === "achievement" && achievementLabel.trim()) {
        body = achievementLabel.trim() + (body ? `\n\n${body}` : "");
      }
      /*
       * Events become real events.
       *
       * This used to build a string and post it to the feed, and nothing else — the
       * event never reached the events table, so it did not appear on the events page
       * and could not be RSVP'd to. The row is created first; the feed post below is
       * the announcement, not the record.
       */
      if (kind === "event") {
        const ev = await createEventRow({
          hostId: user.id,
          title: title.trim(),
          about: text.trim(),
          category: category.trim(),
          mode: mode === "Online" ? "Online" : "In-person",
          date: date.trim(),
          time: time.trim(),
          venue: venue.trim(),
          city: city.trim(),
          price: price.trim(),
        });
        if (ev.error || !ev.eventId) {
          throw new Error(ev.error || "Could not create the event");
        }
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
          businessId: postAsBusinessId,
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
          businessId: postAsBusinessId,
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
          /**
           * Publish as a business when one is selected.
           *
           * author_id stays the real person, so deletion and moderation still have
           * someone accountable; business_id only changes the byline and puts the
           * post into that business's followers' feeds. RLS independently requires
           * the author to manage the business, so this switch is a convenience and
           * not the control.
           */
          business_id: postAsBusinessId,
        })
        .select("id")
        .single();
      if (error || !post) throw error || new Error("Post was not created");
      setProgress(0.28);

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
          setProgress(0.28 + ((i + 1) / media.length) * 0.68);
        }
      }
      setProgress(1);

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
      const reason = error instanceof Error ? error.message : "";
      // A blocked post is not a failure to retry — it is a form to finish. The
      // draft is kept either way.
      if (isGateError(reason)) {
        const latest = await fetchPostGate();
        setGate(latest);
        setGateOpen(true);
        setSaving(false);
        setProgress(0);
        return;
      }
      // Never blame the user: explain gently, keep their draft, offer Retry.
      setPublishError(
        reason
          ? `We couldn't post this just now — ${reason.replace(/\.$/, "")}. Your draft is safe. Tap Retry to try again.`
          : "We couldn't post this just now, but your draft is safe. Tap Retry to try again.",
      );
    } finally {
      setSaving(false);
      setProgress(0);
    }
  }

  function resetDraft() {
    setKind("update");
    setText("");
    setMedia([]);
    setShowGif(false);
    setVisibility("public");
    setPollOptions(["", ""]);
    setPollAllowMultiple(false);
    setAchievementLabel("");
    setQty("");
    setBudget("");
    setCity("");
    setCategory("");
    setDeadline("");
    setTitle("");
    setDate("");
    setTime("");
    setMode("In-person");
    setVenue("");
    setPrice("");
    setUnit("");
    setMoq("");
    setEditingId(null);
    setPublishError(null);
    setDraftSaved(false);
    storage.remove(DRAFT_KEY);
  }

  function discardDraft() {
    haptic("light");
    resetDraft();
    toastInfo("Draft cleared", "Start fresh whenever you're ready.");
  }

  const vis = VIS_OPTIONS.find((v) => v.id === visibility) ?? VIS_OPTIONS[0];
  const singleMedia = media.length === 1;
  // Keep the writing area compact once there's media/GIF/structured content so
  // it renders right under the text instead of being pushed to the bottom.
  const hasBelowContent = media.length > 0 || showGif || kind !== "update";
  const bodyMinHeight = hasBelowContent ? 110 : fullBodyHeight;
  const pct = Math.max(6, Math.round(progress * 100));

  return (
    <Animated.View
      style={styles.page}
      entering={SlideInDown.springify().damping(22).mass(0.55)}
    >
      {/* ── Top chrome (bottom-sheet feel: grabber + single primary CTA) ── */}
      <GlassSurface>
      <View style={[styles.headerWrap, { paddingTop: Math.max(insets.top, 8) }]}>
        <View style={styles.grabberWrap}>
          <View style={styles.grabber} />
        </View>
        <View style={styles.topBar}>
          {/* Close is a ghost action — draft is auto-saved, so leaving is safe. */}
          <Touchable
            onPress={() => router.navigate("/(tabs)/home")}
            hitSlop={14}
            style={styles.closeHit}
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={26} color={colors.text} />
          </Touchable>

          <Text style={styles.topTitle}>Create Post</Text>

          {/* The ONE primary action. */}
          <Touchable
            disabled={saving || !canPublish}
            onPress={() => void publish()}
            style={[styles.postBtn, (!canPublish || saving) && styles.postBtnOff]}
            accessibilityLabel={ctaLabel(kind)}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.postBtnText}>{ctaLabel(kind)}</Text>
            )}
          </Touchable>
        </View>
      </View>
      </GlassSurface>

      {/* Offset for the absolute glass header — without this the tool row and the
          author/DP render UNDER the floating header and disappear. */}
      <View style={{ height: headerH }} />

      {/* Upload progress — reference "Post Uploading" bar, in our brand blue. */}
      {saving ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.uploadBar}>
          <View style={styles.uploadRow}>
            <Text style={styles.uploadLabel}>Post uploading</Text>
            <View style={styles.uploadRight}>
              <Text style={styles.uploadPct}>{pct}%</Text>
              <Ionicons name="arrow-up" size={13} color={colors.blue} />
            </View>
          </View>
          <View style={styles.uploadTrack}>
            <Animated.View
              layout={Layout.springify().damping(20)}
              style={[styles.uploadFill, { width: `${pct}%` }]}
            />
          </View>
        </Animated.View>
      ) : null}

      {/* Forgiving error — never blames, always offers a one-tap Retry. */}
      {publishError ? (
        <Animated.View
          entering={FadeInDown.duration(160)}
          exiting={FadeOut.duration(140)}
          style={styles.errorBanner}
        >
          <Ionicons name="cloud-offline-outline" size={18} color={colors.orange} />
          <Text style={styles.errorText}>{publishError}</Text>
          <Touchable
            onPress={() => void publish()}
            disabled={saving}
            style={styles.retryBtn}
            hitSlop={8}
            accessibilityLabel="Retry publishing"
          >
            {saving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="refresh" size={13} color="#fff" />
                <Text style={styles.retryText}>Retry</Text>
              </>
            )}
          </Touchable>
          <Touchable onPress={() => setPublishError(null)} hitSlop={10} accessibilityLabel="Dismiss">
            <Ionicons name="close" size={16} color={colors.muted} />
          </Touchable>
        </Animated.View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {/*
          Tool rail — image · camera · video · GIF · poll, plus the character
          counter and AI Enhance.

          Pinned ABOVE the scroll area, not below it. As a bottom dock it was
          unreachable while typing: Android runs softwareKeyboardLayoutMode
          "pan" and KeyboardAvoidingView has no behavior on Android, so the
          window pans up and the keyboard sits on top of the dock — you had to
          dismiss the keyboard to attach anything. Anchored to the top it stays
          put, and the counter and Enhance become visible exactly when they are
          useful, which is mid-typing.
        */}
        <View style={styles.dockWrap}>
          <View style={styles.dock}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dockTools}
              keyboardShouldPersistTaps="handled"
              style={styles.dockScroll}
            >
              {supportsMedia ? (
                <>
                  <Tool icon="image-outline" onPress={() => void pickMedia("image")} label="Photo" />
                  <Tool icon="camera-outline" onPress={() => void takePhoto()} label="Camera" />
                  <Tool icon="videocam-outline" onPress={() => void pickMedia("video")} label="Video" />
                  <Tool
                    icon="happy-outline"
                    onPress={() => {
                      haptic("light");
                      setShowGif((v) => !v);
                    }}
                    active={showGif}
                    label="GIF"
                  />
                  <Tool icon="stats-chart-outline" onPress={() => selectKind("poll")} label="Poll" />
                </>
              ) : (
                <View style={styles.dockHint}>
                  <Ionicons name="information-circle-outline" size={15} color={colors.muted3} />
                  <Text style={styles.dockHintText}>
                    {kind === "poll" ? "Polls are text — add options below." : "Fill the details below."}
                  </Text>
                </View>
              )}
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
              {/* Invisible AI: one tap quietly polishes the draft — no chatbot. */}
              <Touchable
                onPress={() => void recompose()}
                disabled={aiBusy}
                accessibilityLabel="Enhance post with AI"
                hitSlop={8}
                style={[styles.aiBtn, text.trim().length > 0 && styles.aiBtnOn]}
              >
                {aiBusy ? (
                  <ActivityIndicator size="small" color={colors.ai} />
                ) : (
                  <>
                    <Ionicons
                      name="sparkles"
                      size={20}
                      color={text.trim().length > 0 ? colors.ai : colors.muted3}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.aiBtnLabel, text.trim().length > 0 && { color: colors.ai }]}
                    >
                      Enhance
                    </Text>
                  </>
                )}
              </Touchable>
            </View>
          </View>
        </View>

        {/*
          GIF tray drops straight out of the rail that opens it. It used to be
          the last child of the scroll view, which was fine when the GIF button
          was also at the bottom — but with the rail on top, tapping GIF would
          have opened a tray far below the fold (further still with media
          attached). FadeInDown reads as the tray unfurling from the rail.
        */}
        {showGif && (
          <Animated.View
            entering={FadeInDown.duration(140)}
            style={[styles.gifTray, styles.gifTrayDocked]}
          >
            <Text style={styles.blockLabel}>Pick a GIF</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.gifRow}
              keyboardShouldPersistTaps="handled"
            >
              {GIF_PACK.map((g) => (
                <Touchable key={g.id} onPress={() => addGif(g)} style={styles.gifItem}>
                  <Image source={{ uri: g.url }} style={styles.gifImg} contentFit="cover" />
                  <Text style={styles.gifLabel} numberOfLines={1}>
                    {g.label}
                  </Text>
                </Touchable>
              ))}
            </ScrollView>
          </Animated.View>
        )}

        <ScrollView contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          style={{ flex: 1 }}
          bounces
        >
          {/* Post card — reference layout: avatar + name left, privacy pill right */}
          <View style={styles.card}>
            <View style={styles.cardHead}>
              {/* Identity follows the Post-as choice, so what you see in the
                  composer is what the feed will show. Squircle for a business,
                  circle for a person. */}
              <Avatar
                name={postingAs ? postingAs.name : displayName}
                uri={postingAs ? postingAs.logoUrl || undefined : me?.avatarUrl}
                size={44}
                rounded={!!postingAs}
              />
              <Text style={styles.authorName} numberOfLines={1}>
                {postingAs ? postingAs.name : displayName}
              </Text>
              {/* Audience pill (right-aligned like the reference) */}
              <Touchable
                haptics="selection"
                scaleTo={0.94}
                accessibilityLabel={`Audience: ${vis.label}`}
                onPress={() => setShowVis((v) => !v)}
                style={styles.audience}
                hitSlop={10}
              >
                <Ionicons name={vis.icon} size={13} color={colors.muted} />
                <Text style={styles.audienceText}>{vis.label}</Text>
                <Ionicons name="chevron-down" size={12} color={colors.muted} />
              </Touchable>
            </View>

            {/* No business yet, and this kind needs one. A disabled Post button with
                no explanation is the worst version of this — say what is missing and
                give a way to fix it. */}
            {needsBusiness && !hasBusiness ? (
              <View style={styles.needBizCard}>
                <Ionicons name="business-outline" size={22} color={colors.muted} />
                <Text style={styles.needBizTitle}>A business workspace is needed</Text>
                <Text style={styles.needBizCopy}>
                  {kind === "product"
                    ? "Products live in a business catalogue."
                    : "Requirements are raised by a business, so suppliers know who they are quoting."}
                </Text>
                <Touchable
                  onPress={() => router.push("/business/new" as never)}
                  style={styles.needBizBtn}
                  scaleTo={0.96}
                  haptics="medium"
                >
                  <Text style={styles.needBizBtnText}>Create your business</Text>
                </Touchable>
              </View>
            ) : null}

            {/* Post as — only when there is a real choice to make. */}
            {postableBusinesses.length > 0 ? (
              <View style={styles.postAsRow}>
                <Text style={styles.postAsLabel}>Post as</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.postAsChips}
                >
                  {/* Not offered for a requirement or a product — those are posted by
                      a business, so a "You" chip would be a choice that cannot be made. */}
                  {needsBusiness ? null : (
                  <Touchable
                    onPress={() => setPostAsBusinessId(null)}
                    style={[styles.postAsChip, !postAsBusinessId && styles.postAsChipOn]}
                    scaleTo={0.96}
                    haptics="selection"
                    selected={!postAsBusinessId}
                    accessibilityLabel="Post as yourself"
                  >
                    <Text
                      style={[
                        styles.postAsChipText,
                        !postAsBusinessId && styles.postAsChipTextOn,
                      ]}
                    >
                      You
                    </Text>
                  </Touchable>
                  )}
                  {postableBusinesses.map((b) => (
                    <Touchable
                      key={b.id}
                      onPress={() => setPostAsBusinessId(b.id)}
                      style={[
                        styles.postAsChip,
                        postAsBusinessId === b.id && styles.postAsChipOn,
                      ]}
                      scaleTo={0.96}
                      haptics="selection"
                      selected={postAsBusinessId === b.id}
                      accessibilityLabel={`Post as ${b.name}`}
                    >
                      <Avatar name={b.name} uri={b.logoUrl || undefined} size={16} rounded />
                      <Text
                        style={[
                          styles.postAsChipText,
                          postAsBusinessId === b.id && styles.postAsChipTextOn,
                        ]}
                        numberOfLines={1}
                      >
                        {b.name}
                      </Text>
                    </Touchable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.cardBody}>
              {showVis ? (
                <Animated.View entering={FadeIn.duration(120)} style={styles.visMenu}>
                  {VIS_OPTIONS.map((o) => {
                    const on = visibility === o.id;
                    return (
                      <Touchable
                        key={o.id}
                        haptics="selection"
                        selected={on}
                        accessibilityLabel={o.label}
                        onPress={() => {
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
                      </Touchable>
                    );
                  })}
                </Animated.View>
              ) : null}

              {/* Type chips — hidden when the screen was opened for one specific
                  thing, so a requirement stays a requirement. */}
              {focusedKind ? null : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.typeChips}
                style={styles.typeChipsScroll}
              >
                {QUICK_TYPES.map((id, i) => {
                  const t = typeMeta(id);
                  const on = kind === id;
                  const prevOn = i > 0 && kind === QUICK_TYPES[i - 1];
                  return (
                    <View key={id} style={styles.typeSlot}>
                      {/* Hairline between neighbours, dropped either side of the
                          selected tab so its wash reads as one unbroken shape —
                          same segmented treatment as the web composer. */}
                      {i > 0 && !on && !prevOn ? (
                        <View style={styles.typeDivider} />
                      ) : (
                        i > 0 && <View style={styles.typeDividerGhost} />
                      )}
                    <Touchable
                      onPress={() => selectKind(id)}
                      haptics={on ? null : "selection"}
                      selected={on}
                      scaleTo={0.94}
                      accessibilityLabel={t.label}
                      /* Selected carries a soft wash of its own accent — no
                         outline. A border here fought the hairline dividers and
                         made the row read as separate pills again. */
                      style={[
                        styles.typeChip,
                        on && { backgroundColor: isDark ? `${t.accent}22` : t.soft },
                      ]}
                    >
                      <Ionicons
                        name={t.icon}
                        size={15}
                        color={on ? t.accent : colors.muted}
                      />
                      <Text
                        style={[styles.typeChipText, on && { color: t.accent }]}
                      >
                        {t.label}
                      </Text>
                    </Touchable>
                    </View>
                  );
                })}
              </ScrollView>
              )}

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

              {/* Main body — fills the card so it never looks empty. */}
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

              {/* Media — reference-style 2-up grid inside the card */}
              {media.length > 0 && (
                <View style={styles.mediaGrid}>
                  {media.map((m) => {
                    const frame = FRAME_STYLES.find((f) => f.id === m.style) ?? FRAME_STYLES[0];
                    return (
                      <Animated.View
                        key={m.id}
                        entering={FadeIn.duration(160)}
                        layout={Layout.springify()}
                        style={[
                          styles.mediaCell,
                          singleMedia && styles.mediaCellSolo,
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
                          <Touchable
                            onPress={() => setEditingId(m.id)}
                            style={styles.mediaEdit}
                            hitSlop={8}
                            accessibilityLabel="Edit photo"
                          >
                            <Ionicons name="options-outline" size={17} color="#fff" />
                            <Text style={styles.mediaEditText}>Edit</Text>
                          </Touchable>
                        )}
                        <Touchable
                          onPress={() => removeMedia(m.id)}
                          haptics="warning"
                          scaleTo={0.85}
                          style={styles.mediaRemove}
                          hitSlop={10}
                          accessibilityLabel="Remove media"
                        >
                          <Ionicons name="close" size={16} color="#fff" />
                        </Touchable>
                      </Animated.View>
                    );
                  })}
                </View>
              )}

              {/* "Add more image/video" outline pill (reference) */}
              {supportsMedia && media.length > 0 && media.length < 10 && (
                <Touchable onPress={() => void pickMedia("mixed")} style={styles.addMoreBtn}>
                  <Text style={styles.addMoreText}>Add more image/video</Text>
                  <Ionicons name="add" size={17} color={colors.blue} />
                </Touchable>
              )}
            </View>
          </View>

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
                    <Touchable
                      onPress={() => setPollOptions((o) => o.filter((_, j) => j !== i))}
                      hitSlop={10}
                      style={styles.pollRemove}
                    >
                      <Ionicons name="close" size={18} color={colors.muted} />
                    </Touchable>
                  ) : (
                    <View style={{ width: 32 }} />
                  )}
                </View>
              ))}
              {pollOptions.length < 6 && (
                <Touchable
                  onPress={() => setPollOptions((o) => [...o, ""])}
                  style={styles.addRow}
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.blue} />
                  <Text style={styles.addRowText}>Add option</Text>
                </Touchable>
              )}
              <View style={styles.seg}>
                <Touchable
                  onPress={() => setPollAllowMultiple(false)}
                  style={[styles.segItem, !pollAllowMultiple && styles.segOn]}
                >
                  <Text style={[styles.segText, !pollAllowMultiple && styles.segTextOn]}>
                    Single choice
                  </Text>
                </Touchable>
                <Touchable
                  onPress={() => setPollAllowMultiple(true)}
                  style={[styles.segItem, pollAllowMultiple && styles.segOn]}
                >
                  <Text style={[styles.segText, pollAllowMultiple && styles.segTextOn]}>
                    Multiple
                  </Text>
                </Touchable>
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
                    <Touchable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.chip, category === c && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, category === c && styles.chipTextOn]}>
                        {c}
                      </Text>
                    </Touchable>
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
              </View>

              {/*
                Expiry as presets rather than a free-text box.
                "Closes" was a text field whose value was regex-parsed for
                /(d+)s*day/ and silently defaulted to +7 days on anything it did
                not understand — so "next Friday" or "end of month" became 7 days
                without telling anyone. Three explicit choices cannot be
                misinterpreted, and the resolved date is shown so there is nothing
                to guess.
              */}
              <View style={styles.expiryBlock}>
                <Text style={styles.expiryLabel}>Quotes close in</Text>
                <View style={styles.expiryRow}>
                  {RFQ_EXPIRY_PRESETS.map((p) => {
                    const on = deadline === p.value;
                    return (
                      <Touchable
                        key={p.value}
                        onPress={() => setDeadline(p.value)}
                        style={[styles.expiryChip, on && styles.expiryChipOn]}
                        scaleTo={0.96}
                        haptics="selection"
                        selected={on}
                        accessibilityLabel={"Quotes close in " + p.label}
                      >
                        <Text style={[styles.expiryChipText, on && styles.expiryChipTextOn]}>
                          {p.label}
                        </Text>
                      </Touchable>
                    );
                  })}
                </View>
                <Text style={styles.expiryHint}>
                  {rfqCloseHint(deadline)}
                </Text>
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
                    <Touchable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.chip, category === c && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, category === c && styles.chipTextOn]}>
                        {c}
                      </Text>
                    </Touchable>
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
                <Touchable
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
                </Touchable>
                <Touchable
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
                </Touchable>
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

          <View style={{ height: 20 }} />
        </ScrollView>

        {/* Footer — secondary actions only (the primary CTA lives up top). A
            quiet auto-save badge reassures; Discard is a deprioritised ghost. */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          {draftSaved ? (
            <Animated.View entering={FadeIn.duration(160)} style={styles.savedPill}>
              <Ionicons name="checkmark-circle" size={13} color={colors.green} />
              <Text style={styles.savedText}>Draft saved</Text>
            </Animated.View>
          ) : (
            <View />
          )}
          {draftSaved || media.length > 0 ? (
            <Touchable onPress={discardDraft} hitSlop={12} scaleTo={0.94} haptics="warning" accessibilityLabel="Discard draft" style={styles.discardBtn}>
              <Ionicons name="trash-outline" size={15} color={colors.muted} />
              <Text style={styles.discardText}>Discard</Text>
            </Touchable>
          ) : null}
        </View>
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

      {/* Shown when the profile is not complete enough to post — the fields it
          lists are the ones the database actually enforces. */}
      <CompleteProfileSheet
        visible={gateOpen}
        gate={gate}
        onClose={() => setGateOpen(false)}
      />
    </Animated.View>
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
    <Touchable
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
    </Touchable>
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

  /* Post card (reference layout) */
  card: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    boxShadow: shadow(0, 4, 14, "#0F172A", 0.05),
  },
  cardHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  /* Post as — you or one of your businesses */
  /* RFQ expiry presets */
  expiryBlock: { paddingHorizontal: 14, paddingTop: 12, gap: 8 },
  expiryLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    color: c.muted,
  },
  expiryRow: { flexDirection: "row" as const, gap: 8 },
  expiryChip: {
    flex: 1,
    minHeight: 40,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  expiryChipOn: { borderColor: c.blue, backgroundColor: c.blueSoft },
  expiryChipText: { fontSize: 14, fontWeight: "700" as const, color: c.muted },
  expiryChipTextOn: { color: c.blue },
  expiryHint: { fontSize: 12, color: c.muted3 },
  needBizCard: {
    alignItems: "center",
    gap: 6,
    padding: 16,
    marginBottom: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  needBizTitle: { fontSize: 15, fontWeight: "800" as const, color: c.text },
  needBizCopy: { fontSize: 13, lineHeight: 19, color: c.muted, textAlign: "center" },
  needBizBtn: {
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: c.blue,
  },
  needBizBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },

  postAsRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  postAsLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    color: c.muted,
  },
  postAsChips: { gap: 6, alignItems: "center" as const },
  postAsChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    maxWidth: 170,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  postAsChipOn: { borderColor: c.blue, backgroundColor: c.blueSoft },
  postAsChipText: { fontSize: 14, fontWeight: "700" as const, color: c.muted, flexShrink: 1 },
  postAsChipTextOn: { color: c.blue },
  cardBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  authorName: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.25,
  },
  /* Neutral outlined pill, right-aligned — like the reference's "Public ⌄" */
  audience: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: c.card,
  },
  audienceText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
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
  typeSlot: { flexDirection: "row" as const, alignItems: "center" as const },
  typeDivider: {
    width: StyleSheet.hairlineWidth,
    height: 16,
    backgroundColor: c.border,
    marginHorizontal: 2,
  },
  /* Keeps the row's rhythm where a divider is suppressed next to the selected
     tab, so chips do not shift as the selection moves. */
  typeDividerGhost: {
    width: StyleSheet.hairlineWidth,
    height: 16,
    backgroundColor: "transparent",
    marginHorizontal: 2,
  },
  typeChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "transparent",
  },
  typeChipText: {
    fontSize: 12.5,
    fontWeight: "700" as const,
    color: c.muted,
    letterSpacing: -0.15,
  },

  headline: {
    marginTop: 8,
    fontSize: 18,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.4,
    paddingVertical: 4,
  },
  body: {
    marginTop: 4,
    minHeight: 160,
    fontSize: 16,
    lineHeight: 25,
    fontWeight: "400" as const,
    color: c.text,
    letterSpacing: -0.2,
    paddingVertical: 6,
    paddingRight: 4,
  },

  /* Media — 2-up grid inside the card (reference) */
  mediaGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    marginTop: 10,
  },
  mediaCell: {
    width: "48.5%",
    flexGrow: 1,
    aspectRatio: 1,
    borderRadius: 16,
    overflow: "hidden" as const,
    backgroundColor: c.card2,
  },
  mediaCellSolo: {
    width: "100%",
    aspectRatio: 4 / 3,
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
  // 48dp-class pill so the per-image editor is an easy, obvious one-hand tap.
  mediaEdit: {
    position: "absolute" as const,
    right: 10,
    bottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.64)",
  },
  mediaEditText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800" as const,
  },
  mediaRemove: {
    position: "absolute" as const,
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  /* "Add more image/video" outline pill (reference) */
  addMoreBtn: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
    borderWidth: 1.5,
    borderColor: c.blue,
    borderRadius: 999,
    paddingVertical: 13,
  },
  addMoreText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.blue,
    letterSpacing: -0.2,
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
    fontSize: 14,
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
    fontSize: 14,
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
    fontSize: 12,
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
  /**
   * Docked under the top rail: a full-width chrome band rather than an inset
   * section. Drops the base style's top border (the rail already carries a
   * bottom hairline — two in a row reads as a seam) and separates itself from
   * the scrolling composer with its own bottom hairline instead.
   */
  gifTrayDocked: {
    marginTop: 0,
    marginHorizontal: 0,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderTopWidth: 0,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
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

  /* Bottom-sheet chrome */
  headerWrap: {
    paddingBottom: 8,
  },
  grabberWrap: {
    alignItems: "center" as const,
    paddingTop: 6,
    paddingBottom: 6,
  },
  grabber: {
    width: 38,
    height: 5,
    borderRadius: 999,
    backgroundColor: c.border,
  },

  /* Dock hint (shown when a type takes no media) */
  dockHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 8,
    minHeight: 48,
  },
  dockHintText: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  aiBtnLabel: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: "800" as const,
    color: c.muted3,
    marginTop: 1,
  },

  /* Upload progress bar (reference "Post Uploading") */
  uploadBar: {
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: c.blueSoft,
    gap: 8,
  },
  uploadRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  uploadLabel: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.blue,
  },
  uploadRight: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  uploadPct: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.blue,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  uploadTrack: {
    height: 4,
    borderRadius: 999,
    backgroundColor: c.card,
    overflow: "hidden" as const,
  },
  uploadFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: c.blue,
  },

  /* Forgiving error banner */
  errorBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.orange + "55",
    backgroundColor: c.softOrange,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600" as const,
    color: c.text,
  },
  retryBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    minWidth: 74,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: c.orange,
  },
  retryText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800" as const,
  },

  /* Footer — secondary actions + auto-save badge */
  footer: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 16,
    paddingTop: 8,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  savedPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  savedText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  discardBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    minHeight: 40,
    paddingHorizontal: 10,
  },
  discardText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },

  /* Bottom tool rail — rounded floating dock (reference) */
  // Top-mounted rail: it reads as one chrome block with the header, and the
  // hairline plus the rail's own downward shadow say the composer scrolls
  // beneath it. (Hairline separation is the house style — see lib/theme.ts.)
  dockWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  dock: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    paddingVertical: 4,
    paddingHorizontal: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    boxShadow: shadow(0, 3, 10, "#000", 0.06),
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
    lineHeight: 13,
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
  // Stacked like the other tools (icon over label) so "Enhance" never wraps.
  aiBtn: {
    minWidth: 58,
    minHeight: 48,
    paddingHorizontal: 6,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 2,
  },
  aiBtnOn: {
    backgroundColor: c.softPurple,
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
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
}));
