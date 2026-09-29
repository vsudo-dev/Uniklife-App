/**
 * Post composer — LinkedIn / X / Facebook, for a trade network.
 *
 * Those apps all share one shape: a close and a Post pill, your face, a
 * quiet audience control, a large empty writing area, and attach tools
 * pinned above the keyboard. Uniklife keeps its own options (Update,
 * Question, Win, Poll, photo, video, GIF, post-as-business) but they
 * sit in that shape rather than in a fake sheet with a grabber, a card,
 * and a tool rail above the text.
 *
 * Requirement / Product / Event / Community still open this screen
 * focused — those extra fields live under the text, they do not become
 * the requirement-form's choice cards.
 */
import { useSurfaces } from "@/lib/surfaces";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shadow } from "@/lib/shadow";
import { useMe } from "@/lib/me";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import {
  AppIcon,
  X,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Check,
  Building2,
  Sliders,
  Trash2,
  Plus,
  PlusCircle,
  Video,
  Play,
} from "@/components/ui/app-icon";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { CompleteProfileSheet } from "@/components/complete-profile-sheet";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { FONT, LINE, TYPE } from "@/lib/design";
import { EMPTY_GATE, fetchPostGate, isGateError, type PostGate } from "@/lib/post-gate";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { canEditBusiness, listMyBusinesses } from "@/lib/business-profiles";
import { key } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { MediaEditor } from "@/components/composer/media-editor";
import { FormatBar } from "@/components/composer/format-bar";
import {
  CREATE_TYPES,
  ctaLabel,
  EVENT_CATEGORIES,
  FRAME_STYLES,
  GIF_PACK,
  newMediaId,
  placeholderFor,
  typeMeta,
  VIS_OPTIONS,
  type ComposerMedia,
  type CreateKind,
  type Visibility,
} from "@/lib/composer";
import { savePostPoll } from "@/lib/feed";
import { useSession } from "@/providers/session-provider";
import { supabase } from "@/lib/supabase";
import { compressImageAsync } from "@/lib/image-compress";
import { uploadFileViaGateway } from "@/lib/storage-upload";
import { haptic } from "@/lib/haptics";
import { storage } from "@/lib/storage";
import { createEventRow, deleteEventRemote } from "@/lib/events";
import { FEATURE, blockedReasonAll, checkFeature } from "@/lib/entitlements";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastInfo, toastRetry, toastError, toastSuccess } from "@/lib/feedback";
import { diffEdit, type EditSnapshot } from "@/lib/post-edit-diff";
import { emitPostEdited, loadPostForEdit, savePostEdit, type EditablePost } from "@/lib/post-edit";

/**
 * What the post composer offers on its own.
 *
 * Community and Event are reached from where they belong — the communities tab,
 * the events tab — and open this screen focused on just that one thing. Listing
 * them here as chips would put two doors on the same room.
 */
/** Less-used kinds, tucked behind the dock's single "More" button. */
const MORE_TYPES: CreateKind[] = ["question", "achievement", "event"];

/** Opened for one of these, the screen shows that form and nothing else. */
const FOCUSED_KINDS = new Set<CreateKind>(["community", "event"]);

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
  event: [FEATURE.eventsCreate],
  community: [FEATURE.communitiesCreate],
};

/**
 * Which surface switch each kind needs, when it needs one. Kept apart from
 * CREATE_FEATURE because the two are enforced differently — see the note at the
 * gate itself. Mirrors CREATE_SURFACE in the web store.
 */
const CREATE_SURFACE: Partial<Record<CreateKind, { keys: string[]; noun: string }>> = {};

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
  city: string;
  category: string;
  date: string;
  time: string;
  mode: "Online" | "In-person";
  venue: string;
  pollOptions: string[];
  pollAllowMultiple: boolean;
};

/** True when the draft carries anything worth keeping. */
function draftHasContent(d: ComposerDraft): boolean {
  return !!(
    d.text.trim() ||
    d.achievementLabel.trim() ||
    d.title.trim() ||
    d.pollOptions.some((o) => o.trim())
  );
}

function parseKind(raw: string | string[] | undefined): CreateKind | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v) return null;
  const key = v.toLowerCase().trim();
  // Aliases from feed shortcuts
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
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { session, me } = useSession();
  const userId = session?.user?.id ?? null;
  const params = useLocalSearchParams<{ kind?: string; media?: string; edit?: string }>();
  /**
   * Edit mode — ?edit=<postId> opens this same composer pre-filled with one of
   * your own posts (LinkedIn / Facebook): Save instead of Post, the type fixed,
   * no draft auto-save, and "Discard changes?" on the way out.
   */
  const editId = typeof params.edit === "string" && params.edit ? params.edit : null;
  const isEdit = !!editId;
  /* Communities is opt-in (lib/surfaces.ts): while it is off, ?kind=community
     falls back to a plain post and the "Communities" audience is not offered. */
  const communitiesOn = useSurfaces().communities;
  const parseKindGated = (raw: string | string[] | undefined): CreateKind | null => {
    const k = parseKind(raw);
    return k === "community" && !communitiesOn ? null : k;
  };
  const visOptions = VIS_OPTIONS.filter((o) => o.id !== "communities" || communitiesOn);
  /**
   * Arrived here FOR a requirement, product, community or event.
   *
   * Read from the route rather than from state so it survives the screen's own kind
   * changes: the chips are hidden, so nothing can move you off the thing you came for.
   */
  const focusedKind = (() => {
    const k = parseKindGated(params.kind);
    return k && FOCUSED_KINDS.has(k) ? k : null;
  })();
  const displayName = useMe().name;

  const [kind, setKind] = useState<CreateKind>("update");
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  /* A restored draft can carry "communities" visibility from before the
     section was hidden. The picker no longer offers it, so without this the
     post would go out to an audience the member cannot see or choose. */
  useEffect(() => {
    if (!communitiesOn && visibility === "communities") setVisibility("public");
  }, [communitiesOn, visibility]);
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
  const [showMore, setShowMore] = useState(false);
  const [showPostAs, setShowPostAs] = useState(false);
  /** Synchronous double-submit guard — `saving` is state, so two fast taps both
   *  read it as false before the next render lands. */
  const publishingRef = useRef(false);
  /* Body input + its selection, for the Bold / Italic / list / # bar. */
  const bodyRef = useRef<TextInput>(null);
  const [bodySel, setBodySel] = useState({ start: 0, end: 0 });
  const kb = useKeyboardInset();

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
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [mode, setMode] = useState<"Online" | "In-person">("In-person");
  const [venue, setVenue] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = media.find((m) => m.id === editingId) ?? null;

  // ── Auto-save drafts ─────────────────────────────────────────────────────
  // Restore any saved draft on first open (a deep-link kind/media intent wins).
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (params.kind || params.media || params.edit) return;
    const d = storage.get<ComposerDraft | null>(DRAFT_KEY, null);
    if (!d || !draftHasContent(d)) return;
    setKind(d.kind ?? "update");
    setText(d.text ?? "");
    setVisibility(d.visibility ?? "public");
    setAchievementLabel(d.achievementLabel ?? "");
    setTitle(d.title ?? "");
    setCity(d.city ?? "");
    setCategory(d.category ?? "");
    setDate(d.date ?? "");
    setTime(d.time ?? "");
    setMode(d.mode ?? "In-person");
    setVenue(d.venue ?? "");
    setPollOptions(Array.isArray(d.pollOptions) && d.pollOptions.length >= 2 ? d.pollOptions : ["", ""]);
    setPollAllowMultiple(!!d.pollAllowMultiple);
    setDraftSaved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the draft (debounced) so closing the composer never loses work.
  useEffect(() => {
    if (!hydratedRef.current || isEdit) return;
    const draft: ComposerDraft = {
      kind, text, visibility, achievementLabel, title, city,
      category, date, time, mode, venue,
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
    kind, text, visibility, achievementLabel, title, city,
    category, date, time, mode, venue,
    pollOptions, pollAllowMultiple,
  ]);

  const [editPost, setEditPost] = useState<EditablePost | null>(null);
  const [editBase, setEditBase] = useState<EditSnapshot | null>(null);
  const [pollQuestion, setPollQuestion] = useState("");
  /* A poll someone voted on is read-only — changing it would change what they
     voted for (X does not allow it either). The text around it stays editable. */
  const pollLocked = !!editPost?.poll && editPost.poll.options.some((o) => o.votes > 0);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    void loadPostForEdit(editId).then((p) => {
      if (!active) return;
      if (!p || !userId || p.author_id !== userId) {
        toastError("Can't edit this post", "You can only edit your own posts.");
        router.back();
        return;
      }
      const k: CreateKind =
        p.kind === "poll" || p.kind === "question" || p.kind === "achievement" ? p.kind : "update";
      const items: ComposerMedia[] = (p.media ?? []).map((m) => ({
        id: `remote-${m.id}`,
        uri: m.url,
        kind: m.kind === "video" ? "video" : m.kind === "gif" ? "gif" : "image",
        fileName: m.label,
      }));
      const locked = !!p.poll && p.poll.options.some((o) => o.votes > 0);
      setKind(k);
      setText(p.text);
      setVisibility(p.visibility);
      setMedia(items);
      if (p.poll) {
        setPollQuestion(p.poll.question);
        setPollOptions(p.poll.options.map((o) => o.label));
        setPollAllowMultiple(!!p.poll.allowMultiple);
      }
      setEditPost(p);
      setEditBase({
        text: p.text,
        visibility: p.visibility,
        media: items.map((m) => m.uri),
        poll:
          p.poll && !locked
            ? { question: p.poll.question, options: p.poll.options.map((o) => o.label) }
            : null,
      });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, userId]);

  const editChanges =
    editBase && isEdit
      ? diffEdit(editBase, {
          text,
          visibility,
          media: media.map((m) => m.uri),
          poll: editBase.poll ? { question: pollQuestion, options: pollOptions } : null,
        })
      : null;

  const meta = typeMeta(kind);

  const supportsMedia =
    kind === "update" ||
    kind === "question" ||
    kind === "achievement" ||
    kind === "community";

  const filledOpts = useMemo(
    () => pollOptions.map((o) => o.trim()).filter(Boolean),
    [pollOptions],
  );

  const charLimit = kind === "poll" ? 280 : 2000;
  const canPublish = useMemo(() => {
    if (text.length > charLimit) return false;
    if (isEdit) {
      if (!editChanges?.any) return false;
      if (kind === "poll") {
        if (!editBase?.poll) return true;
        const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
        return !!(pollQuestion.trim() && opts.length >= 2);
      }
      return !!(text.trim() || media.length);
    }
    if (kind === "poll") return !!(text.trim() && filledOpts.length >= 2);
    if (kind === "achievement") return !!(achievementLabel.trim() || text.trim());
    if (kind === "event") return !!(title.trim() && date.trim());
    return !!(text.trim() || media.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, text, charLimit, filledOpts, achievementLabel, title, date, media.length, isEdit, editChanges?.any, pollQuestion, pollOptions, editBase]);

  const charLen = text.length;
  const charWarn = charLen > charLimit * 0.9;

  const pickMedia = useCallback(async (modePick: "image" | "video" | "mixed" = "mixed") => {
    setShowMore(false);
    /* No permission request: launchImageLibraryAsync uses the Android photo
       picker, which grants access to the chosen items only. Asking for
       READ_MEDIA_IMAGES here would be a Play policy violation, and since that
       permission is no longer in the manifest the request would just deny and
       block the picker. */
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
      const nextKind = parseKindGated(params.kind);
      const mediaIntent = parseMediaIntent(params.media);
      const intentKey = `${nextKind ?? ""}|${mediaIntent ?? ""}|${String(params.kind ?? "")}|${String(params.media ?? "")}`;

      if (!nextKind && !mediaIntent) {
        return;
      }
      // Same deep-link already applied — never re-open the picker on a re-focus
      // (coming back from another screen used to launch it a second time).
      if (handledIntentKey.current === intentKey) return;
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
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.kind, params.media, pickMedia, communitiesOn]),
  );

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
    setKind(k);
    setShowGif(false);
    setShowMore(false);
    if (k === "poll" && pollOptions.length < 2) {
      setPollOptions(["", ""]);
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
    const up = await uploadMediaFile(item);
    const { error: mediaError } = await supabase.from("post_media").insert({
      post_id: postId,
      kind: up.kind,
      url: up.url,
      label: up.label,
      position,
    });
    if (mediaError) throw mediaError;
  }

  /** Upload one picked file to R2 through the storage gateway; no DB write. */
  async function uploadMediaFile(
    item: ComposerMedia,
  ): Promise<{ url: string; kind: "image" | "video"; label: string | null }> {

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
    return { url, kind: dbKind, label: item.fileName || item.filter || null };
  }

  async function publish() {
    if (!canPublish || publishingRef.current) return;
    publishingRef.current = true;
    setSaving(true);
    try {
      if (isEdit) await saveEditInner();
      else await publishInner();
    } finally {
      publishingRef.current = false;
      setSaving(false);
      setProgress(0);
    }
  }

  /**
   * Save an edit: upload only NEW files (http URIs are already on R2), then
   * write the post. Likes, comments and the original time are untouched.
   */
  async function saveEditInner() {
    if (!editId || !editPost || !editChanges) return;
    try {
      let finalMedia: { kind: "image" | "video"; url: string; label: string | null }[] | undefined;
      if (editChanges.media) {
        finalMedia = [];
        const fresh = media.filter((m) => !m.uri.startsWith("http")).length || 1;
        let done = 0;
        for (const m of media.slice(0, 10)) {
          if (m.uri.startsWith("http")) {
            finalMedia.push({
              kind: m.kind === "video" ? "video" : "image",
              url: m.uri,
              label: m.fileName ?? null,
            });
          } else {
            finalMedia.push(await uploadMediaFile(m));
            done += 1;
            setProgress(0.1 + (done / fresh) * 0.7);
          }
        }
      }
      setProgress(0.85);
      const res = await savePostEdit({
        postId: editId,
        text,
        visibility,
        contentChanged: editChanges.content,
        media: finalMedia,
        poll: editChanges.poll ? { question: pollQuestion, options: pollOptions } : undefined,
      });
      if (res.error) throw new Error(res.error);
      setProgress(1);

      const labels = pollOptions.map((o) => o.trim()).filter(Boolean);
      emitPostEdited(editId, {
        text: text.trim(),
        editedAt: editChanges.content ? (res.editedAt ?? new Date().toISOString()) : (editPost.edited_at ?? null),
        media: finalMedia
          ? finalMedia.map((m, i) => ({
              id: `${editId}-m${i}`,
              kind: m.kind,
              url: m.url,
              label: m.label ?? undefined,
              position: i,
            }))
          : editPost.media,
        poll:
          editPost.poll && editChanges.poll
            ? {
                ...editPost.poll,
                question: pollQuestion.trim(),
                options: labels.map((label) => ({ label, votes: 0 })),
                myVotes: [],
              }
            : editPost.poll,
      });
      haptic("success");
      toastSuccess("Post updated");
      router.back();
    } catch (error) {
      haptic("error");
      const reason = error instanceof Error ? error.message : "";
      toastRetry(
        "Couldn’t save",
        reason ? `Your changes weren't saved — ${reason.replace(/\.$/, "")}.` : "Your changes weren't saved.",
        () => void publish(),
      );
    }
  }

  async function publishInner() {
    /* Media only rides along on kinds that carry it — a poll or event with
       leftover photos from an earlier kind must not upload or gate on them. */
    const postMedia = supportsMedia ? media : [];

    /* Ask before spending their effort: checking here means someone with an
       unfinished profile learns before they write, not after they hit Post. */
    const current = await fetchPostGate();
    setGate(current);
    if (current.checked && !current.complete) {
      haptic("warning");
      setGateOpen(true);
      return;
    }
    // Rows written so far, so a failure part-way can take them back out —
    // otherwise Retry published a second copy next to a half-made first one.
    let createdPostId: string | null = null;
    let createdEventId: string | null = null;
    const client = supabase;
    if (!client) {
      toastRetry(
        "Couldn’t publish",
        "You’re offline. Check your connection.",
        () => void publish(),
      );
      return;
    }
    setProgress(0.08);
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
          toastRetry(
            "Couldn’t publish",
            `${surface.noun} isn't available right now.`,
            () => void publish(),
          );
          return;
        }
      }

      const gateFeatures = [
        ...(CREATE_FEATURE[kind] ?? []),
        // Attachments carry their own flags, deduped so three photos ask once.
        ...new Set(postMedia.map((m) => MEDIA_FEATURE[m.kind === "video" ? "video" : "image"])),
      ].filter(Boolean);
      if (gateFeatures.length) {
        const blocked = await blockedReasonAll(gateFeatures);
        if (blocked) {
          toastRetry("Couldn’t publish", blocked, () => void publish());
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
      let eventId: string | undefined;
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
        });
        if (ev.error || !ev.eventId) {
          throw new Error(ev.error || "Could not create the event");
        }
        eventId = ev.eventId;
        createdEventId = ev.eventId;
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

      if (!body && postMedia.length) body = " ";

      const postKind = kind === "event" || kind === "community" ? "update" : kind;

      const { data: post, error } = await client
        .from("posts")
        .insert({
          author_id: user.id,
          kind: postKind,
          text: body || " ",
          visibility,
          /*
            post_kind has no event member, so an event announcement stores as
            "update". Without a link the feed had no way to tell one from a
            status update, and rendered both as plain text. 0147 added the links;
            the composer creates the event row already, so it just has to record
            which one.
          */
          event_id: eventId ?? null,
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
      createdPostId = post.id;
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

      for (let i = 0; i < postMedia.length; i++) {
        await uploadOne(user.id, post.id, postMedia[i], i);
        setProgress(0.28 + ((i + 1) / postMedia.length) * 0.68);
      }
      setProgress(1);

      haptic("success");
      toastInfo("Posted", "Your post is live.");
      resetDraft();
      router.replace("/(tabs)/home");
    } catch (error) {
      haptic("error");
      // Undo the partial publish (best effort; RLS lets authors delete their own).
      if (createdPostId) await client.from("posts").delete().eq("id", createdPostId);
      if (createdEventId) await deleteEventRemote(createdEventId);
      const reason = error instanceof Error ? error.message : "";
      // A blocked post is not a failure to retry — it is a form to finish. The
      // draft is kept either way.
      if (isGateError(reason)) {
        const latest = await fetchPostGate();
        setGate(latest);
        setGateOpen(true);
        return;
      }
      // Never blame the user: explain gently, keep their draft, offer Retry.
      toastRetry(
        "Couldn’t publish",
        reason
          ? `We couldn't post this just now — ${reason.replace(/\.$/, "")}. Your draft is safe.`
          : "We couldn't post this just now, but your draft is safe.",
        () => void publish(),
      );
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
    setCity("");
    setCategory("");
    setTitle("");
    setDate("");
    setTime("");
    setMode("In-person");
    setVenue("");
    setEditingId(null);
    setPostAsBusinessId(null);
    setShowMore(false);
    setShowVis(false);
    setShowPostAs(false);
    setDraftSaved(false);
    storage.remove(DRAFT_KEY);
  }

  function discardDraft() {
    Alert.alert("Discard this post?", "Your text and attachments will be cleared.", [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          resetDraft();
          toastInfo("Draft cleared", "Start fresh whenever you're ready.");
        },
      },
    ]);
  }

  /**
   * Leave the composer. Text is auto-saved as a draft, but picked media is not
   * (local URIs go stale), so leaving with attachments asks first.
   */
  function close() {
    if (saving) return;
    if (isEdit) {
      const back = () => (router.canGoBack() ? router.back() : router.navigate("/(tabs)/home"));
      if (!editChanges?.any) return back();
      Alert.alert("Discard changes?", "Your edits to this post won't be saved.", [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: back },
      ]);
      return;
    }
    const leave = () => router.navigate("/(tabs)/home");
    if (!media.length) return leave();
    Alert.alert("Leave this post?", "Your text is saved as a draft, but attached photos and videos will be removed.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: leave },
    ]);
  }
  const closeRef = useRef(close);
  closeRef.current = close;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        closeRef.current();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  const vis = visOptions.find((v) => v.id === visibility) ?? visOptions[0];
  const singleMedia = media.length === 1;
  const showMedia = supportsMedia && media.length > 0;
  const hasBelowContent = showMedia || showGif || kind !== "update";
  const bodyMinHeight = hasBelowContent ? 90 : kb > 0 ? 90 : 160;
  const pct = Math.max(6, Math.round(progress * 100));
  const identityName = postingAs ? postingAs.name : displayName;
  const canSwitchIdentity = !isEdit && postableBusinesses.length > 0;

  return (
    <Animated.View
      style={styles.page}
      entering={SlideInDown.springify().damping(22).mass(0.55)}
    >
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 8) }]}>
        <Touchable
          onPress={close}
          hitSlop={14}
          style={styles.closeHit}
          accessibilityLabel="Close"
        >
          <X size={26} color={colors.text} strokeWidth={2.4} />
        </Touchable>

        <Text style={styles.topTitle} numberOfLines={1}>
          {isEdit ? "Edit post" : focusedKind ? ctaLabel(focusedKind) : ""}
        </Text>

        <Touchable
          disabled={saving || !canPublish}
          haptics="medium"
          onPress={publish}
          style={[styles.postBtn, (!canPublish || saving) && styles.postBtnOff]}
          accessibilityLabel={isEdit ? "Save" : ctaLabel(kind)}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.postBtnText}>{isEdit ? "Save" : ctaLabel(kind)}</Text>
          )}
        </Touchable>
      </View>

      {/* Upload progress — reference "Post Uploading" bar, in our brand blue. */}
      {saving ? (
        <Animated.View entering={FadeIn.duration(160)} style={styles.uploadBar}>
          <View style={styles.uploadRow}>
            <Text style={styles.uploadLabel}>{isEdit ? "Saving changes" : "Post uploading"}</Text>
            <View style={styles.uploadRight}>
              <Text style={styles.uploadPct}>{pct}%</Text>
              <ArrowUp size={13} color={colors.blue} strokeWidth={2.4} />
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

      <View style={{ flex: 1 }}>
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          style={{ flex: 1 }}
          bounces
        >
          <View style={styles.identity}>
            <Touchable
              onPress={() => {
                if (!canSwitchIdentity) return;
                setShowPostAs((v) => !v);
                setShowVis(false);
                setShowMore(false);
              }}
              disabled={!canSwitchIdentity}
              accessibilityLabel={
                canSwitchIdentity ? "Choose who you post as" : identityName
              }
              style={styles.identityHit}
            >
              <Avatar
                name={identityName}
                uri={postingAs ? postingAs.logoUrl || undefined : me?.avatarUrl}
                size={48}
                rounded={!!postingAs}
              />
              <View style={styles.identityCopy}>
                <View style={styles.identityNameRow}>
                  <Text style={styles.authorName} numberOfLines={1}>
                    {identityName}
                  </Text>
                  {canSwitchIdentity ? (
                    showPostAs ? (
                      <ChevronUp size={16} color={colors.muted} strokeWidth={2.4} />
                    ) : (
                      <ChevronDown size={16} color={colors.muted} strokeWidth={2.4} />
                    )
                  ) : null}
                </View>
                <Text style={styles.identityHint} numberOfLines={1}>
                  {isEdit
                    ? "Likes, comments and its place in the feed stay"
                    : postingAs
                      ? "Posting as this business"
                      : "Posting as you"}
                </Text>
              </View>
            </Touchable>

            <View style={styles.pillRow}>
              <Touchable
                haptics="selection"
                scaleTo={0.94}
                accessibilityLabel={`Audience: ${vis.label}`}
                onPress={() => {
                  setShowVis((v) => !v);
                  setShowMore(false);
                  setShowPostAs(false);
                }}
                style={styles.audience}
              >
                <AppIcon name={vis.icon} size={13} color={colors.muted} strokeWidth={2} />
                <Text style={styles.audienceText}>{vis.label}</Text>
                <ChevronDown size={12} color={colors.muted} strokeWidth={2.4} />
              </Touchable>

              {/* Current non-default kind, with one tap back to a plain update. */}
              {!focusedKind && !isEdit && kind !== "update" ? (
                <Touchable
                  haptics="selection"
                  scaleTo={0.94}
                  accessibilityLabel={`${meta.label} — tap to switch back to a plain post`}
                  onPress={() => selectKind("update")}
                  style={styles.audience}
                >
                  <AppIcon name={meta.icon} size={13} color={meta.accent} strokeWidth={2} />
                  <Text style={[styles.audienceText, { color: colors.text }]} numberOfLines={1}>
                    {meta.label}
                  </Text>
                  <X size={12} color={colors.muted} strokeWidth={2.4} />
                </Touchable>
              ) : null}
            </View>
          </View>


            {showPostAs && canSwitchIdentity ? (
              <Animated.View entering={FadeIn.duration(120)} style={styles.visMenu}>
                  <Touchable
                    onPress={() => {
                      setPostAsBusinessId(null);
                      setShowPostAs(false);
                    }}
                    style={[styles.visItem, !postAsBusinessId && styles.visItemOn]}
                    haptics="selection"
                    selected={!postAsBusinessId}
                    accessibilityLabel="Post as yourself"
                  >
                    <Avatar name={displayName} uri={me?.avatarUrl} size={22} />
                    <Text style={[styles.visItemText, !postAsBusinessId && { color: colors.blue }]}>
                      You
                    </Text>
                    {!postAsBusinessId ? (
                      <Check size={16} color={colors.blue} strokeWidth={2.4} />
                    ) : null}
                  </Touchable>
                {postableBusinesses.map((b) => {
                  const on = postAsBusinessId === b.id;
                  return (
                    <Touchable
                      key={b.id}
                      onPress={() => {
                        setPostAsBusinessId(b.id);
                        setShowPostAs(false);
                      }}
                      style={[styles.visItem, on && styles.visItemOn]}
                      haptics="selection"
                      selected={on}
                      accessibilityLabel={`Post as ${b.name}`}
                    >
                      <Avatar name={b.name} uri={b.logoUrl || undefined} size={22} rounded />
                      <Text style={[styles.visItemText, on && { color: colors.blue }]} numberOfLines={1}>
                        {b.name}
                      </Text>
                      {on ? <Check size={16} color={colors.blue} strokeWidth={2.4} /> : null}
                    </Touchable>
                  );
                })}
              </Animated.View>
            ) : null}

            {showVis ? (
              <Animated.View entering={FadeIn.duration(120)} style={styles.visMenu}>
                {visOptions.map((o) => {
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
                      <AppIcon
                        name={o.icon}
                        size={16}
                        color={on ? colors.blue : colors.muted}
                        strokeWidth={2}
                      />
                      <Text style={[styles.visItemText, on && { color: colors.blue }]}>
                        {o.label}
                      </Text>
                      {on ? (
                        <Check size={16} color={colors.blue} strokeWidth={2.4} />
                      ) : null}
                    </Touchable>
                  );
                })}
              </Animated.View>
            ) : null}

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
              {kind === "event" && (
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Event title"
                  placeholderTextColor={colors.muted3}
                  style={styles.headline}
                />
              )}

              {/* Main body — fills the card so it never looks empty. */}
              <FormatBar inputRef={bodyRef} value={text} setValue={setText} selection={bodySel} />
              <TextInput
                ref={bodyRef}
                onSelectionChange={(e) => setBodySel(e.nativeEvent.selection)}
                multiline
                value={text}
                onChangeText={setText}
                placeholder={isEdit && kind === "poll" ? "Add some context (optional)" : placeholderFor(kind)}
                placeholderTextColor={colors.muted3}
                style={[styles.body, { minHeight: bodyMinHeight }]}
                textAlignVertical="top"
                maxLength={charLimit}
                autoFocus
              />

              {/* Media — reference-style 2-up grid inside the card */}
              {showMedia && (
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
                            <Play size={12} color="#fff" fill="#fff" />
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
                            <Sliders size={17} color="#fff" strokeWidth={2} />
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
                          <X size={16} color="#fff" strokeWidth={2.4} />
                        </Touchable>
                      </Animated.View>
                    );
                  })}
                </View>
              )}

              {/* "Add more image/video" outline pill (reference) */}
              {showMedia && media.length < 10 && (
                <Touchable onPress={() => pickMedia("mixed")} style={styles.addMoreBtn}>
                  <Text style={styles.addMoreText}>Add more image/video</Text>
                  <Plus size={17} color={colors.blue} strokeWidth={2.4} />
                </Touchable>
              )}

          {/* Poll — edit mode: editable until the first vote, then read-only. */}
          {isEdit && kind === "poll" && editPost?.poll ? (
            <Animated.View entering={FadeInDown.duration(160)} style={styles.block}>
              <Text style={styles.blockLabel}>Poll</Text>
              {pollLocked || !editBase?.poll ? (
                <>
                  <Text style={styles.editPollQ}>{editPost.poll.question}</Text>
                  {editPost.poll.options.map((o, i) => (
                    <View key={o.id ?? i} style={styles.editPollRow}>
                      <Text style={styles.editPollText} numberOfLines={1}>
                        {o.label}
                      </Text>
                      <Text style={styles.editPollVotes}>
                        {o.votes} vote{o.votes === 1 ? "" : "s"}
                      </Text>
                    </View>
                  ))}
                  <Text style={styles.editPollNote}>
                    People have already voted, so the question and options can’t change. You can still edit the text above.
                  </Text>
                </>
              ) : (
                <>
                  <TextInput
                    value={pollQuestion}
                    onChangeText={setPollQuestion}
                    placeholder="Ask a question…"
                    placeholderTextColor={colors.muted3}
                    style={[styles.pollInput, styles.editPollQInput]}
                    accessibilityLabel="Poll question"
                  />
                  {pollOptions.map((opt, i) => (
                    <View key={i} style={styles.pollRow}>
                      <View style={styles.pollLetter}>
                        <Text style={styles.pollLetterText}>{String.fromCharCode(65 + i)}</Text>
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
                          <X size={18} color={colors.muted} strokeWidth={2.4} />
                        </Touchable>
                      ) : (
                        <View style={{ width: 32 }} />
                      )}
                    </View>
                  ))}
                  {pollOptions.length < 6 && (
                    <Touchable onPress={() => setPollOptions((o) => [...o, ""])} style={styles.addRow}>
                      <PlusCircle size={18} color={colors.blue} strokeWidth={2} />
                      <Text style={styles.addRowText}>Add option</Text>
                    </Touchable>
                  )}
                  <Text style={styles.editPollNote}>
                    No votes yet, so the poll can still change. Once someone votes it locks.
                  </Text>
                </>
              )}
            </Animated.View>
          ) : null}

          {/* Poll */}
          {kind === "poll" && !isEdit && (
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
                      <X size={18} color={colors.muted} strokeWidth={2.4} />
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
                  <PlusCircle size={18} color={colors.blue} strokeWidth={2} />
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
                  <Building2
                    size={14}
                    color={mode === "In-person" ? colors.text : colors.muted}
                    strokeWidth={2}
                  />
                  <Text style={[styles.segText, mode === "In-person" && styles.segTextOn]}>
                    In person
                  </Text>
                </Touchable>
                <Touchable
                  onPress={() => setMode("Online")}
                  style={[styles.segItem, mode === "Online" && styles.segOn]}
                >
                  <Video
                    size={14}
                    color={mode === "Online" ? colors.text : colors.muted}
                    strokeWidth={2}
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

          <View style={{ height: 12 }} />
        </ScrollView>

        {showGif ? (
          <Animated.View
            entering={FadeInDown.duration(140)}
            exiting={FadeOut.duration(100)}
            style={styles.gifTray}
          >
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
        ) : null}

        {showMore && !focusedKind ? (
          <Animated.View entering={FadeInDown.duration(140)} style={[styles.visMenu, styles.moreMenu]}>
            {supportsMedia ? (
              <Touchable
                haptics="selection"
                accessibilityLabel="GIF"
                onPress={() => {
                  Keyboard.dismiss();
                  setShowMore(false);
                  setShowGif((v) => !v);
                }}
                style={styles.visItem}
              >
                <AppIcon name="happy-outline" size={16} color={colors.muted} strokeWidth={2} />
                <Text style={[styles.visItemText, { flex: 1 }]}>GIF</Text>
              </Touchable>
            ) : null}
            {MORE_TYPES.map((id) => {
              const t = typeMeta(id);
              const on = kind === id;
              return (
                <Touchable
                  key={id}
                  haptics="selection"
                  selected={on}
                  accessibilityLabel={t.label}
                  onPress={() => selectKind(on ? "update" : id)}
                  style={[styles.visItem, on && styles.visItemOn]}
                >
                  <AppIcon name={t.icon} size={16} color={on ? t.accent : colors.muted} strokeWidth={2} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.visItemText, on && { color: t.accent }]} numberOfLines={1}>
                      {t.label}
                    </Text>
                    <Text style={styles.visItemSub} numberOfLines={1}>
                      {t.sub}
                    </Text>
                  </View>
                  {on ? <Check size={16} color={t.accent} strokeWidth={2.4} /> : null}
                </Touchable>
              );
            })}
          </Animated.View>
        ) : null}

        {/* Bottom bar */}
        <View style={[styles.dock, { paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.dockTools}>
            {supportsMedia && (
              <>
                <Tool
                  icon="image-outline"
                  label="Add photos"
                  active={media.some((m) => m.kind === "image")}
                  onPress={() => pickMedia("image")}
                />
                <Tool
                  icon="videocam-outline"
                  label="Add video"
                  active={media.some((m) => m.kind === "video")}
                  onPress={() => pickMedia("video")}
                />
              </>
            )}
            {focusedKind || isEdit ? null : (
              <>
                <Tool
                  icon="stats-chart-outline"
                  label="Poll"
                  active={kind === "poll"}
                  onPress={() => selectKind(kind === "poll" ? "update" : "poll")}
                />
                <Tool
                  icon="ellipsis-horizontal"
                  label="More options"
                  active={showMore}
                  onPress={() => {
                    setShowMore((v) => !v);
                    setShowVis(false);
                    setShowPostAs(false);
                  }}
                />
              </>
            )}
          </View>

          <View style={styles.dockRight}>
            {charLen > 0 && charLimit - charLen < 80 ? (
              <Text
                style={[
                  styles.charCount,
                  charWarn && { color: colors.orange },
                  charLen >= charLimit && { color: colors.danger },
                ]}
              >
                {charLimit - charLen}
              </Text>
            ) : draftSaved && !isEdit ? (
              <Text style={styles.savedText}>Saved</Text>
            ) : null}
            {!isEdit && (draftSaved || media.length > 0) ? (
              <Touchable
                onPress={discardDraft}
                hitSlop={8}
                scaleTo={0.94}
                haptics="warning"
                disabled={saving}
                accessibilityLabel="Discard draft"
                style={styles.discardBtn}
              >
                <Trash2 size={18} color={colors.muted} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>
        </View>
      </View>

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
  icon: string;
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
      <AppIcon
        name={icon}
        size={22}
        color={active ? colors.blue : colors.muted}
        strokeWidth={2}
      />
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
  icon: string;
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
        <AppIcon name={icon} size={13} color={colors.muted} strokeWidth={2} />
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

  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 8,
    paddingBottom: 8,
    backgroundColor: c.surface,
  },
  closeHit: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topTitle: {
    flex: 1,
    textAlign: "center" as const,
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.3,
  },
  postBtn: {
    backgroundColor: c.blue,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    minWidth: 72,
    minHeight: 36,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  postBtnOff: {
    opacity: 0.38,
  },
  postBtnText: {
    color: "#fff",
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.semibold,
    letterSpacing: -0.2,
  },

  scroll: {
    paddingBottom: 16,
    paddingHorizontal: 16,
    flexGrow: 1,
  },

  identity: {
    gap: 10,
    paddingTop: 8,
    paddingBottom: 8,
  },
  identityHit: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
  },
  identityCopy: { flex: 1, minWidth: 0 },
  identityNameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  identityHint: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    color: c.muted,
    marginTop: 1,
  },
  pillRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    paddingLeft: 60,
  },

  /* Post as — you or one of your businesses */

  authorName: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    fontFamily: FONT.semibold,
    color: c.text,
    letterSpacing: -0.25,
  },
  audience: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: c.card,
  },
  audienceText: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
    color: c.muted,
  },

  visMenu: {
    marginBottom: 10,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    overflow: "hidden" as const,
    boxShadow: shadow(0, 8, 20, "#111827", 0.08),
  },
  moreMenu: {
    marginHorizontal: 12,
    marginTop: 6,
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
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
    color: c.text,
  },
  visItemSub: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    color: c.muted,
    marginTop: 1,
  },

  /* Keeps the row's rhythm where a divider is suppressed next to the selected
     tab, so chips do not shift as the selection moves. */

  headline: {
    marginTop: 6,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.5,
    paddingVertical: 4,
  },
  body: {
    marginTop: 2,
    minHeight: 160,
    fontSize: 18,
    lineHeight: 26,
    fontFamily: FONT.regular,
    color: c.text,
    letterSpacing: -0.2,
    paddingVertical: 8,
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
    gap: 10,
    paddingTop: 14,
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
  /* Edit mode poll */
  editPollQInput: {
    flex: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    backgroundColor: c.inputBg,
  },
  editPollQ: { fontSize: 15, fontWeight: "700" as const, color: c.text },
  editPollRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 44,
    backgroundColor: c.inputBg,
  },
  editPollText: { flex: 1, fontSize: 14, color: c.text },
  editPollVotes: { fontSize: 12, color: c.muted, fontWeight: "600" as const },
  editPollNote: { fontSize: 12, lineHeight: 17, color: c.muted },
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
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
    gap: 8,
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


  savedText: {
    fontSize: 12,
    fontFamily: FONT.medium,
    color: c.muted,
  },
  discardBtn: {
    width: 40,
    height: 40,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 20,
  },

  dock: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    backgroundColor: c.surface,
  },
  dockTools: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    flex: 1,
  },
  dockRight: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  toolBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  toolBtnOn: {
    backgroundColor: c.blueSoft,
  },

  charCount: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted3,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
}));
