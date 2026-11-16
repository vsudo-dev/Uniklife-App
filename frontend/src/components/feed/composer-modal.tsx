"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "@/components/ui/icons";
import {
  Award,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Package,
  PenSquare,
  Play,
  Plus,
  Smile,
  Trophy,
  UserPlus,
  Users,
  UsersRound,
  Vote,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { ImageCropEditor } from "@/components/media/image-crop-editor";
import {
  acceptFor,
  filesToDrafts,
  revokeDrafts,
  uploadPostMediaDrafts,
  type LocalMediaDraft,
} from "@/lib/media-upload";
import {
  canEditBusiness,
  listMyBusinesses,
  type MyBusiness,
} from "@/lib/business-profiles";
import { uploadProfileMedia } from "@/lib/profile-media";
import {
  closeComposer,
  editPost,
  getState,
  openCreateSheet,
  submitCreate,
  toast,
  useStore,
  type CreateType,
  type Visibility,
} from "@/lib/store";
import type { PostMediaItem } from "@/lib/mock";
import { confirmDialog } from "@/lib/confirm";
import { diffEdit, type EditSnapshot } from "@/lib/post-edit-diff";
import { useRouter } from "next/navigation";
import { useSurfaces } from "@/lib/surfaces";
import { handleRichPaste } from "@/lib/rich-paste";
import { FormatTextarea } from "@/components/feed/format-toolbar";
import { cn } from "@/lib/utils";

const VIS_OPTIONS: { id: Visibility; label: string; icon: LucideIcon }[] = [
  { id: "public", label: "Anyone", icon: Globe },
  { id: "connections", label: "Connections", icon: Users },
  { id: "communities", label: "Communities", icon: UsersRound },
  { id: "followers", label: "Followers", icon: UserPlus },
];

/** The mark shown beside the dialog title, per type. */
const TYPE_MARKS: Record<CreateType, { icon: LucideIcon; tint: string }> = {
  update: { icon: PenSquare, tint: "bg-brand/10 text-brand" },
  question: { icon: CircleHelp, tint: "bg-learn/10 text-learn" },
  achievement: { icon: Trophy, tint: "bg-gold/10 text-gold" },
  poll: { icon: Vote, tint: "bg-analytics/10 text-analytics" },
  requirement: { icon: ClipboardList, tint: "bg-market/10 text-market" },
  product: { icon: Package, tint: "bg-market/10 text-market" },
  event: { icon: CalendarPlus, tint: "bg-events/10 text-events" },
  community: { icon: UsersRound, tint: "bg-community/10 text-community" },
};

/** Plain language for each audience — the label alone does not tell anyone what it means. */
const AUDIENCE_HELP: Record<Visibility, string> = {
  public: "Anyone on Uniklife, and search engines",
  connections: "Only members you are connected with",
  communities: "Members of the communities you post to",
  followers: "People and businesses that follow you",
};

/**
 * What "Create a post" can create.
 *
 * Requirement, Product, Community and Event are gone: each writes to its own table and
 * has its own sheet, and leaving chips here offered two doors to the same room where one
 * of them was the wrong shape. They are reached from the + menu, the catalogue, the
 * communities page and the events page — wherever the person already is when they want
 * one.
 */
const TYPES: { id: CreateType; label: string; icon: LucideIcon; cls: string }[] = [
  { id: "update", label: "Update", icon: ImageIcon, cls: "text-brand" },
  { id: "poll", label: "Poll", icon: Vote, cls: "text-analytics" },
];

const TITLES: Record<CreateType, { title: string; sub: string }> = {
  update: { title: "Create a post", sub: "Share news, photos or a win with your network" },
  question: { title: "Ask a question", sub: "Get answers from verified operators" },
  requirement: { title: "Post a requirement", sub: "Say what you need — the network replies" },
  achievement: { title: "Celebrate an achievement", sub: "Milestones build trust in your network" },
  poll: { title: "Create a poll", sub: "Up to 6 options — take the market's pulse" },
  event: { title: "Host an event", sub: "Meetups, webinars and expos" },
  product: { title: "Add a product", sub: "List it in your business catalogue" },
  community: { title: "Post to communities", sub: "Choose where this goes — or start a new group" },
};

const GIF_PACK = [
  { id: "g1", label: "Celebration", url: "https://media.giphy.com/media/g9582DNuQppxC/giphy.gif" },
  { id: "g2", label: "Thumbs up", url: "https://media.giphy.com/media/111ebonMs90YLu/giphy.gif" },
  { id: "g3", label: "High five", url: "https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif" },
  { id: "g4", label: "Fire", url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif" },
  { id: "g5", label: "Clap", url: "https://media.giphy.com/media/7rj2ZgttXaw3e/giphy.gif" },
  { id: "g6", label: "Mind blown", url: "https://media.giphy.com/media/26u4cqiYI30juCOGY/giphy.gif" },
];


const EVENT_CATEGORIES = ["Meetup", "Webinar", "Conference", "Expo", "Networking", "Workshop"];
/* The industrial list this used to hold lived in three places and had no salon,
   no catering and no photography in it. It comes from the shared catalog now, the
   same one mobile reads, so the three cannot drift apart again. This composer has
   no Product/Service question of its own, so it offers both lists at once rather
   than guessing — the focused Requirement sheet is where the question is asked. */
const PRODUCT_IMAGE_MAX = 4;

export function ComposerModal() {
  const open = useStore((s) => s.composer.open);
  const type = useStore((s) => s.composer.type);
  const prefillCommunityId = useStore((s) => s.composer.communityId);
  const pick = useStore((s) => s.composer.pick);
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const communities = useStore((s) => s.communities);
  const joined = useStore((s) => s.joined);
  /* Communities is held back behind surface.communities: while it is off the
     composer offers no community audience, community picker or community type. */
  const { communities: communitiesOn } = useSurfaces();
  const joinedCommunities = communitiesOn
    ? communities.filter((c) => joined[c.id] || c.joined)
    : [];

  const router = useRouter();
  const [current, setCurrent] = useState<CreateType>(type);
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");

  /**
   * "Post as" — you, or one of your businesses.
   *
   * Only businesses you manage are offered (listMyBusinesses is already
   * role-filtered, and RLS enforces it server-side regardless). Defaults to you:
   * accidentally publishing a personal thought as a company is worse than the
   * reverse.
   */
  const [postAsBusinessId, setPostAsBusinessId] = useState<string | null>(null);
  const [postableBusinesses, setPostableBusinesses] = useState<MyBusiness[]>([]);
  useEffect(() => {
    let alive = true;
    void listMyBusinesses().then((rows) => {
      if (alive) setPostableBusinesses(rows.filter((b) => canEditBusiness(b.role)));
    });
    return () => {
      alive = false;
    };
  }, []);
  const postingAs = postableBusinesses.find((b) => b.id === postAsBusinessId) ?? null;

  const [qty, setQty] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [deadline, setDeadline] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [achievementLabel, setAchievementLabel] = useState("");

  const [eventStep, setEventStep] = useState(0);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [mode, setMode] = useState<"Online" | "In-person">("In-person");
  const [venue, setVenue] = useState("");
  const [price, setPrice] = useState("");
  const [capacity, setCapacity] = useState("");
  const [about, setAbout] = useState("");
  /** Optional community this event is posted into ("" = public event). */
  const [eventCommunityId, setEventCommunityId] = useState("");
  const [unit, setUnit] = useState("");
  const [moq, setMoq] = useState("");

  const [communityMode, setCommunityMode] = useState<"post" | "create">("post");
  const [communityScope, setCommunityScope] = useState<"all" | "selected" | "none">("all");
  const [selectedCommunityIds, setSelectedCommunityIds] = useState<string[]>([]);
  const [commName, setCommName] = useState("");
  const [commCategory, setCommCategory] = useState("");
  const [commBlurb, setCommBlurb] = useState("");

  const [media, setMedia] = useState<LocalMediaDraft[]>([]);
  const [remoteGifs, setRemoteGifs] = useState<{ id: string; url: string; label: string }[]>([]);
  const [showGifTray, setShowGifTray] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Product photos: pick → crop (same as DP/cover) before attach. */
  const [productCropFile, setProductCropFile] = useState<File | null>(null);
  const [productCropOpen, setProductCropOpen] = useState(false);
  const [productCropBusy, setProductCropBusy] = useState(false);

  /*
   * Edit mode — the same composer, pre-filled (LinkedIn / Facebook).
   *
   * `kept` is the media the post already has (shown as removable tiles ahead of
   * anything new); `editBase` is the snapshot the draft is compared against, so
   * Save stays off until something really changed and closing only asks
   * "Discard changes?" when there is something to lose.
   */
  const editId = useStore((s) => (s.composer.open ? s.composer.editId : undefined));
  const editingPost = useStore((s) => (editId ? s.posts.find((p) => p.id === editId) : undefined));
  const isEdit = !!editId;
  const [kept, setKept] = useState<PostMediaItem[]>([]);
  const [editBase, setEditBase] = useState<EditSnapshot | null>(null);
  const [pollQuestion, setPollQuestion] = useState("");
  /* A poll someone has voted on is read-only: changing it would change what
     they voted for. X does not allow it either. */
  const pollLocked =
    isEdit && !!editingPost?.poll && editingPost.poll.options.some((o) => o.votes > 0);

  const askingDiscardRef = useRef(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  /* Photo / Video from the + menu or the feed box open the composer and go
     straight to the picker — the tap that opened it still counts as the user
     gesture browsers require for a file dialog. */
  useEffect(() => {
    if (!open || !pick) return;
    const t = window.setTimeout(() => {
      (pick === "video" ? videoInputRef : imageInputRef).current?.click();
    }, 60);
    return () => window.clearTimeout(t);
  }, [open, pick]);
  const gifInputRef = useRef<HTMLInputElement>(null);
  const [reqDetailsOpen, setReqDetailsOpen] = useState(false);
  const docInputRef = useRef<HTMLInputElement>(null);
  const productImageRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCurrent(type === "community" && !communitiesOn ? "update" : type);
      setEventStep(0);
      // Opened from a community page — preselect it for community events.
      setEventCommunityId(type === "event" ? (prefillCommunityId ?? "") : "");
      if (type === "community") setCommunityMode("post");
      // Prefill requirement fields so requirements never post half-empty
      if (type === "requirement") {
        setCity((c) => c || profile.city || "");
        setCategory((c) => c || "General");
        setDeadline((d) => d || "7 days left");
      }
    }
  }, [open, type, profile.city, prefillCommunityId, communitiesOn]);

  // Pre-fill once per open — not on every store update, or typing would be overwritten.
  useEffect(() => {
    if (!open || !editId) return;
    const p = getState().posts.find((x) => x.id === editId);
    if (!p) return;
    const items = p.attachment?.type === "media" ? (p.attachment.items ?? []) : [];
    const locked = !!p.poll && p.poll.options.some((o) => o.votes > 0);
    setMedia([]);
    setRemoteGifs([]);
    setShowGifTray(false);
    setText(p.text || "");
    setVisibility(p.visibility ?? "public");
    setKept(items);
    if (p.poll) {
      setPollQuestion(p.poll.question);
      setPollOptions(p.poll.options.map((o) => o.label));
      setPollAllowMultiple(!!p.poll.allowMultiple);
    }
    setEditBase({
      text: p.text || "",
      visibility: p.visibility ?? "public",
      media: items.map((m) => m.url),
      poll:
        p.poll && !locked
          ? { question: p.poll.question, options: p.poll.options.map((o) => o.label) }
          : null,
    });
  }, [open, editId]);

  const clearMedia = useCallback(() => {
    revokeDrafts(media);
    setMedia([]);
    setRemoteGifs([]);
  }, [media]);

  function resetAll() {
    setText("");
    setVisibility("public");
    setQty("");
    setBudget("");
    setCity("");
    setCategory("");
    setDeadline("");
    setPollOptions(["", ""]);
    setPollAllowMultiple(false);
    setAchievementLabel("");
    setEventStep(0);
    setTitle("");
    setDate("");
    setTime("");
    setMode("In-person");
    setVenue("");
    setPrice("");
    setCapacity("");
    setAbout("");
    setEventCommunityId("");
    setUnit("");
    setMoq("");
    setCommunityMode("post");
    setCommunityScope("all");
    setSelectedCommunityIds([]);
    setCommName("");
    setCommCategory("");
    setCommBlurb("");
    setShowGifTray(false);
    setKept([]);
    setEditBase(null);
    setPollQuestion("");
    clearMedia();
  }

  function addFiles(files: FileList | File[] | null, opts?: { imagesOnly?: boolean; max?: number }) {
    if (!files || files.length === 0) return;
    const max = opts?.max ?? (current === "product" ? PRODUCT_IMAGE_MAX : 10);
    const remaining = max - media.length - (isEdit ? kept.length + remoteGifs.length : 0);
    if (remaining <= 0) {
      toast(current === "product" ? "Up to 4 product photos" : "Attachment limit reached", "info");
      return;
    }
    let list = Array.from(files).slice(0, remaining);
    if (opts?.imagesOnly || current === "product") {
      list = list.filter((f) => f.type.startsWith("image/"));
    }
    // Product catalogue: open crop editor (DP/cover UX) — one image at a time
    if (current === "product") {
      const first = list[0];
      if (!first) return;
      if (first.size > 12 * 1024 * 1024) {
        toast("Image is too large — keep under 12 MB", "danger");
        return;
      }
      setProductCropFile(first);
      setProductCropOpen(true);
      return;
    }
    const { drafts, errors } = filesToDrafts(list);
    if (errors.length) toast(errors[0], "danger");
    if (drafts.length) {
      setMedia((prev) => [...prev, ...drafts].slice(0, max));
      setShowGifTray(false);
    }
  }

  async function onProductCropApply(blob: Blob) {
    if (media.length >= PRODUCT_IMAGE_MAX) {
      toast("Up to 4 product photos", "info");
      return;
    }
    setProductCropBusy(true);
    try {
      const { url, error } = await uploadProfileMedia(
        blob,
        "product_photo",
        authUser?.id ?? null,
      );
      if (error || !url) {
        toast(error ?? "Upload failed", "danger");
        return;
      }
      // Build a draft that already has a remote URL (file is a stub for type)
      const file = new File([blob], `product-${Date.now()}.jpg`, {
        type: blob.type || "image/jpeg",
      });
      const draft: LocalMediaDraft = {
        id: `prod-${Date.now().toString(36)}`,
        file,
        kind: "image",
        previewUrl: url,
        name: file.name,
      };
      setMedia((prev) => [...prev, draft].slice(0, PRODUCT_IMAGE_MAX));
      setProductCropOpen(false);
      setProductCropFile(null);
      setShowGifTray(false);
    } finally {
      setProductCropBusy(false);
    }
  }

  function removeDraft(id: string) {
    setMedia((prev) => {
      const gone = prev.find((m) => m.id === id);
      if (gone) revokeDrafts([gone]);
      return prev.filter((m) => m.id !== id);
    });
  }

  function toggleCommunity(id: string) {
    setCommunityScope("selected");
    setSelectedCommunityIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  const totalMedia = media.length + remoteGifs.length;
  const supportsMedia =
    current === "update" ||
    current === "question" ||
    current === "achievement" ||
    current === "requirement" ||
    (current === "community" && communityMode === "post");

  const editDraft: EditSnapshot | null = editBase
    ? {
        text,
        visibility,
        media: [
          ...kept.map((m) => m.url),
          ...media.map((d) => `local:${d.id}`),
          ...remoteGifs.map((g) => g.url),
        ],
        poll: editBase.poll ? { question: pollQuestion, options: pollOptions } : null,
      }
    : null;
  const editChanges = editBase && editDraft ? diffEdit(editBase, editDraft) : null;

  function canSubmit(): boolean {
    if (isEdit) {
      if (!editChanges?.any) return false;
      if (current === "poll") {
        if (editBase?.poll) {
          const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
          return pollQuestion.trim().length > 0 && opts.length >= 2;
        }
        return true;
      }
      return text.trim().length > 0 || kept.length + totalMedia > 0;
    }
    if (current === "event") {
      if (eventStep < 2) return false;
      return title.trim().length > 0 && date.trim().length > 0;
    }
    if (current === "product") return title.trim().length > 0 && price.trim().length > 0;
    if (current === "poll") {
      const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
      return text.trim().length > 0 && opts.length >= 2;
    }
    if (current === "requirement") return text.trim().length > 0;
    if (current === "achievement") return achievementLabel.trim().length > 0 || text.trim().length > 0;
    if (current === "community") {
      if (communityMode === "create") return commName.trim().length > 0;
      return text.trim().length > 0 || totalMedia > 0;
    }
    return text.trim().length > 0 || totalMedia > 0;
  }

  async function saveEdit() {
    if (!editId || submitting || !canSubmit()) return;
    setSubmitting(true);
    try {
      let nextMedia: PostMediaItem[] | undefined;
      if (editChanges?.media) {
        // New files go through the same R2 storage gateway as a new post.
        const uploaded = await uploadPostMediaDrafts(media, authUser?.id ?? null);
        if (uploaded.some((u) => u.url.startsWith("blob:"))) {
          toast("A photo or video didn't upload — try again", "danger");
          return;
        }
        const gifItems = remoteGifs.map((g) => ({
          id: g.id,
          kind: "gif" as const,
          url: g.url,
          label: g.label,
        }));
        nextMedia = [...kept, ...uploaded, ...gifItems].slice(0, 10);
      }
      const ok = await editPost(editId, {
        text,
        visibility,
        media: nextMedia,
        poll: editChanges?.poll ? { question: pollQuestion, options: pollOptions } : undefined,
      });
      if (ok) {
        resetAll();
        closeComposer();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function submit() {
    if (isEdit) return saveEdit();
    if (submitting || !canSubmit()) return;
    setSubmitting(true);
    try {
      const max = current === "product" ? PRODUCT_IMAGE_MAX : 10;
      // Product photos are cropped+uploaded already (previewUrl is public)
      let uploaded: Awaited<ReturnType<typeof uploadPostMediaDrafts>> = [];
      if (current === "product") {
        uploaded = media.slice(0, max).map((d) => ({
          id: d.id,
          kind: d.kind,
          url: d.previewUrl,
          label: d.name,
        }));
      } else if (supportsMedia) {
        uploaded = await uploadPostMediaDrafts(media.slice(0, max), authUser?.id ?? null);
      }
      const gifItems = remoteGifs.map((g) => ({
        id: g.id,
        kind: "gif" as const,
        url: g.url,
        label: g.label,
      }));
      const allMedia = [...uploaded, ...gifItems].slice(0, max);

      await submitCreate({
        type: current,
        text:
          current === "event"
            ? about
            : current === "product"
              ? text
              : current === "community" && communityMode === "create"
                ? commBlurb || text
                : text,
        qty,
        budget,
        city,
        category:
          current === "event"
            ? category
            : current === "requirement"
              ? category
              : current === "community"
                ? commCategory
                : category,
        deadline,
        pollOptions,
        pollAllowMultiple: current === "poll" ? pollAllowMultiple : undefined,
        title: current === "event" || current === "product" ? title : undefined,
        date,
        time,
        mode,
        venue,
        price: current === "event" || current === "product" ? price : undefined,
        capacity,
        about,
        eventCommunityId: current === "event" ? eventCommunityId || undefined : undefined,
        unit,
        moq,
        name: communityMode === "create" ? commName : undefined,
        blurb: communityMode === "create" ? commBlurb : undefined,
        communityIds:
          current === "community" && communityMode === "post" ? selectedCommunityIds : [],
        communityScope:
          current === "community" && communityMode === "post" ? communityScope : "none",
        achievementLabel: current === "achievement" ? achievementLabel : undefined,
        visibility,
        postAsBusinessId,
        media: allMedia.length ? allMedia : undefined,
      });

      setMedia([]);
      setRemoteGifs([]);
      resetAll();
      closeComposer();
    } catch {
      toast("Could not post — try again", "danger");
    } finally {
      setSubmitting(false);
    }
  }

  /*
   * The profile leads, not the auth record.
   *
   * authUser.name is seeded from the identity provider, so a Google sign-in put that
   * Google account name here while the rest of the product showed the platform profile.
   * The profile is what the person set up on Uniklife and is what a post is published
   * under, so the composer must show that; auth is only the fallback before the profile
   * has loaded.
   */
  const displayName = profile.name || authUser?.name || "You";
  const meta = TITLES[current];
  /* The mark in the header follows the selected type, so the dialog always
     shows what it is about to make. */
  const typeMeta = TYPE_MARKS[current] ?? TYPE_MARKS.update;
  const TypeIcon = typeMeta.icon;

  async function onClose() {
    if (submitting) return;
    if (isEdit && editChanges?.any) {
      // Esc reaches this dialog and the confirm at once; ask only once.
      if (askingDiscardRef.current) return;
      askingDiscardRef.current = true;
      const discard = await confirmDialog({
        title: "Discard changes?",
        description: "Your edits to this post won't be saved.",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
        tone: "danger",
      });
      askingDiscardRef.current = false;
      if (!discard) return;
    }
    resetAll();
    closeComposer();
  }

  function renderEditBody() {
    const feedFields = (
      <FeedStyleFields
        text={text}
        setText={setText}
        placeholder={current === "poll" ? "Add some context (optional)" : "What do you want to say?"}
        dragging={dragging}
        setDragging={setDragging}
        onDropFiles={(f) => addFiles(f)}
        media={media}
        kept={kept}
        onRemoveKept={(url) => setKept((k) => k.filter((m) => m.url !== url))}
        remoteGifs={remoteGifs}
        onRemoveDraft={removeDraft}
        onRemoveGif={(id) => setRemoteGifs((g) => g.filter((x) => x.id !== id))}
        showGifTray={showGifTray}
        onPickGif={(g) => {
          setRemoteGifs((prev) => [...prev, { ...g, id: `${g.id}-${Date.now()}` }].slice(0, 10));
          setShowGifTray(false);
        }}
      />
    );
    if (current !== "poll") return feedFields;
    return (
      <div className="space-y-3.5">
        {feedFields}
        <div className="rounded-2xl border border-line bg-card-2/60 p-3.5">
          <p className="mb-2 text-xs font-semibold text-ink-2">Poll</p>
          {pollLocked || !editBase?.poll ? (
            <>
              <p className="text-[13px] font-semibold text-ink">{editingPost?.poll?.question}</p>
              <ul className="mt-2 space-y-1.5">
                {(editingPost?.poll?.options ?? []).map((o, i) => (
                  <li
                    key={o.id ?? i}
                    className="flex items-center justify-between rounded-xl border border-line bg-card px-3 py-2 text-[13px] text-ink-2"
                  >
                    <span className="truncate">{o.label}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-ink-3">
                      {o.votes} vote{o.votes === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] leading-snug text-ink-3">
                People have already voted, so the question and options can't change. You can still edit the text above.
              </p>
            </>
          ) : (
            <div className="space-y-2">
              <input
                className="input text-[15px]"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question…"
                aria-label="Poll question"
              />
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-[11px] font-bold text-ink-3">
                    {i + 1}
                  </span>
                  <input
                    className="input flex-1"
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[i] = e.target.value;
                      setPollOptions(next);
                    }}
                    placeholder={`Option ${i + 1}`}
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((o) => o.filter((_, j) => j !== i))}
                      className="icon-btn-sm size-9 text-ink-3"
                      aria-label="Remove option"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <button type="button" onClick={() => setPollOptions((o) => [...o, ""])} className={btn("soft", "sm", "w-full")}>
                  <Plus className="size-3.5" /> Add option
                </button>
              )}
              <p className="text-[11px] leading-snug text-ink-3">
                No votes yet, so the poll can still change. Once someone votes it locks.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderBody() {
    if (isEdit) return renderEditBody();
    switch (current) {
      case "update":
        return (
          <FeedStyleFields
            text={text}
            setText={setText}
            placeholder="What's happening with your business?"
            dragging={dragging}
            setDragging={setDragging}
            onDropFiles={(f) => addFiles(f)}
            media={media}
            remoteGifs={remoteGifs}
            onRemoveDraft={removeDraft}
            onRemoveGif={(id) => setRemoteGifs((g) => g.filter((x) => x.id !== id))}
            showGifTray={showGifTray}
            onPickGif={(g) => {
              setRemoteGifs((prev) => [...prev, { ...g, id: `${g.id}-${Date.now()}` }].slice(0, 10));
              setShowGifTray(false);
            }}
          />
        );

      case "question":
        return (
          <div className="space-y-3">
            <TypeBanner
              icon={CircleHelp}
              cls="bg-learn/10 text-learn border-learn/20"
              title="Ask your network"
              hint="Clear questions get faster answers from verified operators."
            />
            <FormatTextarea
              setValue={setText}
              className="input min-h-32 resize-none border-learn/25 bg-learn/[0.03] text-[15px] focus:border-learn/40"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
              placeholder="What do you want to ask the network?"
              autoFocus
            />
          </div>
        );

      case "requirement":
        return (
          <div className="space-y-3.5">
            <Field label="What do you need?">
              <FormatTextarea
                setValue={setText}
                className="input min-h-28 resize-none border-market/25 bg-market/[0.03] text-[15px]"
                value={text}
                onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
                placeholder="e.g. GOTS organic cotton fabric — 5,000 m/month with lab reports"
                autoFocus
              />
            </Field>
            {/* The header already says what this is, so the old banner that
                repeated it is gone, and the four detail fields fold behind one
                link: on a phone they filled the sheet before anyone had typed
                the need itself. They open on their own when any has a value. */}
            {!reqDetailsOpen && !(qty || budget || city || deadline) ? (
              <button
                type="button"
                onClick={() => setReqDetailsOpen(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline"
              >
                <Plus className="size-3.5" /> Add details
                <span className="font-medium text-ink-3">· quantity, budget, location, deadline</span>
              </button>
            ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Quantity" hint="Optional">
                <input
                  className="input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  placeholder="5,000 m / month"
                />
              </Field>
              <Field label="Budget" hint="Optional">
                <input
                  className="input"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="₹11–12L / month"
                />
              </Field>
              <Field label="Deliver to">
                <input
                  className="input"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                />
              </Field>
              <Field label="Closes in">
                <select
                  className="input"
                  value={deadline || "7 days left"}
                  onChange={(e) => setDeadline(e.target.value)}
                >
                  <option value="3 days left">3 days</option>
                  <option value="7 days left">7 days</option>
                  <option value="14 days left">14 days</option>
                  <option value="30 days left">30 days</option>
                </select>
              </Field>
            </div>
            )}
          </div>
        );

      case "achievement":
        return (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/15 via-card to-brand/5 p-4">
              <div className="flex items-center gap-2 text-gold">
                <Trophy className="size-5" />
                <p className="text-sm font-bold">Celebrate a milestone</p>
              </div>
              <div className="mt-3">
                <Field label="Headline">
                  <input
                    className="input border-gold/20 bg-card text-[15px] font-semibold"
                    value={achievementLabel}
                    onChange={(e) => setAchievementLabel(e.target.value)}
                    placeholder="e.g. Crossed 200 export shipments this quarter 🚀"
                    autoFocus
                  />
                </Field>
              </div>
              <div className="mt-3">
                <Field label="Story (optional)">
                  <FormatTextarea
                    setValue={setText}
                    className="input min-h-24 resize-none border-gold/15 bg-card/80"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
                    placeholder="Share the journey, partners, or what you learned…"
                  />
                </Field>
              </div>
            </div>
          </div>
        );

      case "poll":
        return (
          <div className="space-y-3.5">
            <TypeBanner
              icon={Vote}
              cls="bg-analytics/10 text-analytics border-analytics/20"
              title="Poll"
              hint="Add 2–6 options. Choose single or multi-select voting."
            />
            <Field label="Question">
              <textarea
                className="input min-h-20 resize-none text-[15px]"
                value={text}
                onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
                placeholder="Ask a question…"
                autoFocus
              />
            </Field>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-2">Options</p>
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card-2 text-[11px] font-bold text-ink-3">
                    {i + 1}
                  </span>
                  <input
                    className="input flex-1"
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[i] = e.target.value;
                      setPollOptions(next);
                    }}
                    placeholder={`Option ${i + 1}`}
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((o) => o.filter((_, j) => j !== i))}
                      className="icon-btn-sm size-9 text-ink-3"
                      aria-label="Remove option"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <button type="button" onClick={() => setPollOptions((o) => [...o, ""])} className={btn("soft", "sm", "w-full")}>
                  <Plus className="size-3.5" /> Add option
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-card-2/60 p-3.5">
              <p className="mb-2.5 text-xs font-semibold text-ink-2">Voting rules</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPollAllowMultiple(false)}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    !pollAllowMultiple
                      ? "border-brand/40 bg-brand/5 ring-1 ring-brand/15"
                      : "border-line bg-card hover:bg-card-2",
                  )}
                >
                  <p className="text-[13px] font-bold">Single choice</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-3">
                    One option only. Voters can change their vote later.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setPollAllowMultiple(true)}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    pollAllowMultiple
                      ? "border-brand/40 bg-brand/5 ring-1 ring-brand/15"
                      : "border-line bg-card hover:bg-card-2",
                  )}
                >
                  <p className="text-[13px] font-bold">Multiple choice</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-3">
                    Select several options. Tap again to uncheck.
                  </p>
                </button>
              </div>
            </div>
          </div>
        );

      case "event":
        return (
          <EventWizard
            step={eventStep}
            title={title}
            setTitle={setTitle}
            category={category}
            setCategory={setCategory}
            mode={mode}
            setMode={setMode}
            date={date}
            setDate={setDate}
            time={time}
            setTime={setTime}
            city={city}
            setCity={setCity}
            venue={venue}
            setVenue={setVenue}
            price={price}
            setPrice={setPrice}
            capacity={capacity}
            setCapacity={setCapacity}
            about={about}
            setAbout={setAbout}
            joinedCommunities={joinedCommunities}
            eventCommunityId={eventCommunityId}
            setEventCommunityId={setEventCommunityId}
          />
        );

      case "product":
        return (
          <div className="space-y-3.5">
            <TypeBanner
              icon={Package}
              cls="bg-market/10 text-market border-market/20"
              title="Catalogue listing"
              hint="Title and price required. Up to 4 product photos."
            />
            {/* Product photos — max 4 */}
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <p className="text-xs font-semibold text-ink-2">Photos</p>
                <p className="text-[11px] text-ink-3">
                  {media.length}/4 · first is cover · crop before upload
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: PRODUCT_IMAGE_MAX }).map((_, i) => {
                  const m = media[i];
                  if (m) {
                    return (
                      <div key={m.id} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-card-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={m.previewUrl} alt="" className="size-full object-cover" />
                        {i === 0 && (
                          <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            Cover
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeDraft(m.id)}
                          className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={`empty-${i}`}
                      type="button"
                      onClick={() => productImageRef.current?.click()}
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-card-2/50 transition hover:border-market/40"
                    >
                      <ImageIcon className="size-4 text-ink-3" />
                      <span className="text-[10px] font-semibold text-ink-3">{i === 0 ? "Add" : "+"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Product title *">
              <input
                className="input text-[15px]"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Brass CNC inserts (M6)"
                autoFocus
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Price *">
                <input className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₹18" />
              </Field>
              <Field label="Unit">
                <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="/pc" />
              </Field>
              <Field label="MOQ">
                <input className="input" value={moq} onChange={(e) => setMoq(e.target.value)} placeholder="MOQ 5,000" />
              </Field>
              <Field label="City">
                <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder={profile.city} />
              </Field>
            </div>
            <Field label="Description">
              <FormatTextarea
                setValue={setText}
                className="input min-h-24 resize-none"
                value={text}
                onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
                placeholder="Specs, materials, lead time, certifications…"
              />
            </Field>
          </div>
        );

      case "community":
        return (
          <div className="space-y-3.5">
            <CommunityPicker
              communities={joinedCommunities}
              scope={communityScope}
              setScope={setCommunityScope}
              selectedIds={selectedCommunityIds}
              onToggle={toggleCommunity}
            />
            <FormatTextarea
              setValue={setText}
              className="input min-h-28 resize-none text-[15px]"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
              placeholder="Share something with these communities…"
              autoFocus
            />
          </div>
        );

      default:
        return null;
    }
  }

  const showVisibility =
    current === "update" ||
    current === "question" ||
    current === "achievement" ||
    current === "poll" ||
    current === "requirement" ||
    current === "community";

  const ctaLabel = isEdit
    ? "Save"
    : current === "event"
      ? eventStep < 2
        ? "Continue"
        : "Create event"
      : current === "product"
        ? "Add product"
        : current === "requirement"
          ? "Post requirement"
          : current === "poll"
            ? "Post poll"
            : "Post";

  function footerPrimary() {
    if (current === "event" && eventStep < 2) {
      if (eventStep === 0 && !title.trim()) {
        toast("Add an event title", "info");
        return;
      }
      if (eventStep === 1 && !date.trim()) {
        toast("Add a date", "info");
        return;
      }
      setEventStep((s) => s + 1);
      return;
    }
    void submit();
  }

  return (
    <Modal
      open={open}
      onClose={() => void onClose()}
      title={isEdit ? "Edit post" : meta.title}
      sub={
        isEdit
          ? "Your post keeps its likes, comments and place in the feed"
          : meta.sub
      }
      /* The thing being made, shown beside the title — and a left edge the
         subtitle can align to. Colour follows the selected type, so switching
         to Question or Poll re-tints the mark. */
      icon={<TypeIcon className="size-[18px]" strokeWidth={2} />}
      iconClass={typeMeta.tint}
      size="lg"
      footer={
        <div className="flex w-full flex-col gap-3">
          {supportsMedia && (
            <div className="flex flex-wrap items-center gap-1 border-b border-line pb-2 sm:border-0 sm:pb-0">
              <MediaTool label="Photo" icon={ImageIcon} cls="text-brand" onClick={() => imageInputRef.current?.click()} />
              <MediaTool label="Video" icon={Film} cls="text-events" onClick={() => videoInputRef.current?.click()} />
              <MediaTool label="GIF" icon={Smile} cls="text-gold" active={showGifTray} onClick={() => setShowGifTray((v) => !v)} />
              <MediaTool label="Document" icon={FileText} cls="text-community" onClick={() => docInputRef.current?.click()} />
            </div>
          )}
          <div className="flex items-center gap-2">
            {current === "event" && eventStep > 0 && (
              <button
                type="button"
                onClick={() => setEventStep((s) => Math.max(0, s - 1))}
                className={btn("outline", "md")}
                disabled={submitting}
              >
                <ChevronLeft className="size-4" /> Back
              </button>
            )}
            <button
              type="button"
              onClick={footerPrimary}
              disabled={
                submitting ||
                (current === "event" && eventStep >= 2 ? !canSubmit() : current !== "event" && !canSubmit())
              }
              className={btn("primary", "md", "min-w-[8rem] flex-1 disabled:opacity-40 sm:flex-none")}
            >
              {submitting ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" /> {isEdit ? "Saving…" : "Posting…"}
                </span>
              ) : (
                <>
                  {ctaLabel}
                  {current === "event" && eventStep < 2 && <ChevronRight className="size-4" />}
                </>
              )}
            </button>
          </div>
        </div>
      }
    >
      <input ref={imageInputRef} type="file" accept={`${acceptFor("image")},${acceptFor("gif")}`} multiple className="hidden" onChange={(e) => { addFiles(e.target.files, { imagesOnly: true }); e.target.value = ""; }} />
      <input ref={videoInputRef} type="file" accept={acceptFor("video")} multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={gifInputRef} type="file" accept={acceptFor("gif")} multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input ref={docInputRef} type="file" accept={acceptFor("doc")} multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      <input
        ref={productImageRef}
        type="file"
        accept={acceptFor("image")}
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files, { imagesOnly: true, max: PRODUCT_IMAGE_MAX });
          e.target.value = "";
        }}
      />

      <ImageCropEditor
        open={productCropOpen}
        file={productCropFile}
        slot="product_photo"
        onClose={() => {
          if (productCropBusy) return;
          setProductCropOpen(false);
          setProductCropFile(null);
        }}
        onApply={onProductCropApply}
      />

      {/*
        A segmented row, not a strip of pills.

        The black-pill-on-grey-pills version gave four competing shapes and made
        the active tab the heaviest object on screen — heavier than Post. Hairline
        dividers group them as one control, and the selected tab carries a soft
        brand wash instead of maximum contrast: it reads as selected without
        outranking the primary action.
      */}
      {/* The post type is fixed once published — no type switcher in edit mode. */}
      {!isEdit && (
      <div className="-mx-1 mb-3.5 flex items-center gap-0 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TYPES.map((t) => {
          const Icon = t.icon;
          const active = current === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                /*
                 * Four of these are not "a post with extra fields".
                 *
                 * Requirement and Product write to their own tables and belong to a
                 * business; Community creates a group; an Event owns dates, a venue and
                 * ticketing. Rendering them inside this shell meant someone picking
                 * "Product" still faced a status box, an audience picker and a GIF
                 * button, and could post either as themselves — which is exactly what
                 * the business rule forbids. Each now opens where it belongs.
                 */
                if (t.id === "requirement" || t.id === "product" || t.id === "community") {
                  openCreateSheet(t.id);
                  return;
                }
                if (t.id === "event") {
                  // Events are hosted from the events page, which owns the whole form.
                  closeComposer();
                  router.push("/events?create=1");
                  return;
                }
                setCurrent(t.id);
                setEventStep(0);
              }}
              className={cn(
                "relative inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5",
                "text-[12.5px] font-semibold transition-colors",
                "not-first:before:absolute not-first:before:top-1/2 not-first:before:-left-px",
                "not-first:before:h-4 not-first:before:w-px not-first:before:-translate-y-1/2",
                "not-first:before:bg-line",
                active ? "bg-brand/10 text-brand before:hidden" : "text-ink-2 hover:bg-card-2 hover:text-ink",
              )}
            >
              <Icon className={cn("size-4", active ? "text-brand" : t.cls)} />
              {t.label}
            </button>
          );
        })}
      </div>
      )}

      <div className="mb-3 flex items-center gap-2.5">
        {/* Identity follows the Post-as choice, so the composer shows what the feed
            will show. Rounded-rect for a business, circle for a person. */}
        <Avatar
          name={postingAs ? postingAs.name : displayName}
          src={postingAs ? postingAs.logoUrl || undefined : profile.avatarUrl || undefined}
          size={40}
          className={postingAs ? "rounded-xl" : undefined}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold">
            {postingAs ? postingAs.name : displayName}
          </p>
          <p className="truncate text-[11px] text-ink-3">
            {postingAs
              ? "Posting as this business · followers will see it"
              : `${profile.company || profile.role} · Posting to your network`}
          </p>
        </div>

        {/*
          Audience sits with the byline, not under the box.

          Who a post reaches belongs to the same decision as who it comes from —
          both answer "how will this appear". Parked below the textarea as four
          pills, it read as a setting to configure after writing, and on a short
          modal it competed with Post for the last thing you look at. As a
          dropdown here it costs one line instead of two and states the current
          audience without being asked.
        */}
        {showVisibility && (
          <AudienceMenu value={visibility} onChange={setVisibility} />
        )}
      </div>

      {/* Post as — only rendered when there is a real choice to make. */}
      {!isEdit && postableBusinesses.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">
            Post as
          </span>
          <button
            type="button"
            onClick={() => setPostAsBusinessId(null)}
            aria-pressed={!postAsBusinessId}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[12px] font-bold transition",
              !postAsBusinessId
                ? "border-brand bg-brand/10 text-brand"
                : "border-line text-ink-2 hover:text-ink",
            )}
          >
            You
          </button>
          {postableBusinesses.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setPostAsBusinessId(b.id)}
              aria-pressed={postAsBusinessId === b.id}
              className={cn(
                "inline-flex max-w-[180px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-bold transition",
                postAsBusinessId === b.id
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-line text-ink-2 hover:text-ink",
              )}
            >
              <Avatar name={b.name} src={b.logoUrl || undefined} size={16} className="rounded-md" />
              <span className="truncate">{b.name}</span>
            </button>
          ))}
        </div>
      )}

      {renderBody()}
    </Modal>
  );
}

/**
 * Who can see this — a menu, in the byline row.
 *
 * Shows the current choice on the trigger, so the answer is visible without
 * opening anything. Each option carries a line of plain language about who that
 * actually reaches: "Connections" means nothing on its own, and the difference
 * between followers and connections is exactly the kind of thing people guess
 * wrong and then regret.
 */
function AudienceMenu({
  value,
  onChange,
}: {
  value: Visibility;
  onChange: (v: Visibility) => void;
}) {
  const [open, setOpen] = useState(false);
  /** Row under the pointer/focus — drives the one help line at the foot. */
  const [hint, setHint] = useState<Visibility | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);

  /*
    Portaled to <body>, positioned from the trigger's rect.

    The modal body scrolls (`overflow-y-auto`), and an absolutely positioned
    child of a scrolling box is clipped by it and drifts away from its trigger
    as the box scrolls — which is exactly what happened: the menu escaped the
    modal's right edge, grew its own scrollbar and detached from the button.
    Fixed coordinates take it out of that box entirely; the collision handling
    below keeps it inside the viewport instead.

    Same approach as the business switcher, for the same reason.
  */
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const width = 208; // matches the fixed width below
      const height = menuRef.current?.offsetHeight ?? 190;
      const gap = 6;
      const margin = 8;

      // Right-aligned to the trigger, then pulled back inside the viewport.
      let left = r.right - width;
      if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
      if (left < margin) left = margin;

      // Flip above when there is no room below and more room above.
      const below = window.innerHeight - r.bottom - gap;
      const above = r.top - gap;
      const up = below < height && above > below;

      setPos({ top: up ? r.top - gap - height : r.bottom + gap, left, up });
    };
    place();
    // Re-place on scroll (the modal body scrolls under it) and on resize.
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    }
    /*
      Escape closes the menu, and only the menu.

      The dialog listens for Escape on `document` too, so without this the key
      would dismiss the whole composer and take the draft with it — the worst
      possible outcome for a key people press to back out of a menu. Capture
      phase runs before the dialog's bubble-phase listener, and
      stopImmediatePropagation keeps it from ever seeing the event.
    */
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const { communities: communitiesOn } = useSurfaces();
  const options = VIS_OPTIONS.filter((o) => o.id !== "communities" || communitiesOn);
  const current = options.find((o) => o.id === value) ?? options[0];
  const CurrentIcon = current.icon;

  return (
    <div ref={ref} className="shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Who can see this: ${current.label}`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5",
          "text-[12px] font-semibold transition-colors",
          "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
          open
            ? "border-brand/40 bg-brand/10 text-brand"
            : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
        )}
      >
        <CurrentIcon className="size-3.5 shrink-0" />
        <span className="hidden sm:inline">{current.label}</span>
        <ChevronDown
          className={cn("size-3 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>

      {open && typeof document !== "undefined" &&
        createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label="Who can see this"
          style={{
            position: "fixed",
            top: pos?.top ?? -9999,
            left: pos?.left ?? -9999,
            width: 208,
            // Hidden until measured, so it never flashes at the wrong place.
            visibility: pos ? "visible" : "hidden",
          }}
          className={cn(
            /*
              Above the modal, not behind it.

              The dialog shell is z-[95] (z-[100] when nested). Portaling to
              <body> escapes the modal's overflow — which was the point — but it
              also drops the menu into the page's stacking order, where anything
              below the dialog's layer is simply covered by it. It opened, it
              just could not be seen.
            */
            "z-[110] overflow-hidden",
            "rounded-xl border border-line bg-card p-1 shadow-lift",
            "animate-[rise_0.12s_var(--ease-emphasized)_both]",
          )}
        >
          {/*
            One line per option, and the explanation only for the one in play.

            Four labels each carrying a description made a 270px panel that read
            as a settings page. Stripping the descriptions entirely would be
            worse — "Connections" and "Followers" are exactly what people guess
            wrong — so the help moved to a single line at the foot, describing
            whatever the pointer or selection is on. Short menu, no lost meaning.
          */}
          {options.map((o) => {
            const Icon = o.icon;
            const active = o.id === value;
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setHint(o.id)}
                onFocus={() => setHint(o.id)}
                onMouseLeave={() => setHint(null)}
                onBlur={() => setHint(null)}
                onClick={() => {
                  onChange(o.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                  active ? "text-brand" : "text-ink hover:bg-card-2",
                )}
              >
                <Icon className={cn("size-4 shrink-0", active ? "text-brand" : "text-ink-3")} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{o.label}</span>
                {active && <Check className="size-3.5 shrink-0" strokeWidth={2.5} />}
              </button>
            );
          })}
          <p className="mt-1 border-t border-line px-2 pt-1.5 pb-0.5 text-[11px] leading-snug text-ink-3">
            {AUDIENCE_HELP[hint ?? value]}
          </p>
        </div>,
        document.body,
      )}
    </div>
  );
}

function TypeBanner({
  icon: Icon,
  cls,
  title,
  hint,
}: {
  icon: LucideIcon;
  cls: string;
  title: string;
  hint: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 rounded-2xl border p-3", cls)}>
      <Icon className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{hint}</p>
      </div>
    </div>
  );
}

function FeedStyleFields({
  text,
  setText,
  placeholder,
  dragging,
  setDragging,
  onDropFiles,
  media,
  kept = [],
  onRemoveKept,
  remoteGifs,
  onRemoveDraft,
  onRemoveGif,
  showGifTray,
  onPickGif,
}: {
  text: string;
  setText: (v: string) => void;
  placeholder: string;
  dragging: boolean;
  setDragging: (v: boolean) => void;
  onDropFiles: (f: FileList | null) => void;
  media: LocalMediaDraft[];
  /** Edit mode: media the post already has, shown first and removable. */
  kept?: PostMediaItem[];
  onRemoveKept?: (url: string) => void;
  remoteGifs: { id: string; url: string; label: string }[];
  onRemoveDraft: (id: string) => void;
  onRemoveGif: (id: string) => void;
  showGifTray: boolean;
  onPickGif: (g: (typeof GIF_PACK)[number]) => void;
}) {
  const total = kept.length + media.length + remoteGifs.length;
  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onDropFiles(e.dataTransfer.files);
        }}
        className={cn("rounded-2xl transition", dragging && "ring-2 ring-brand/40")}
      >
        <FormatTextarea
          setValue={setText}
          className="input min-h-32 resize-none border-0 bg-transparent text-[16px] shadow-none focus:ring-0 sm:text-[15px]"
          value={text}
          onChange={(e) => setText(e.target.value)}
              onPaste={(e) => handleRichPaste(e, setText)}
          placeholder={placeholder}
          autoFocus
        />
        {dragging && (
          <p className="pb-2 text-center text-xs font-semibold text-brand">Drop photos or videos</p>
        )}
      </div>

      {total > 0 && (
        <div className="relative overflow-hidden rounded-xl border border-line bg-card-2">
          {total > 1 && (
            <span className="absolute top-2 right-2 z-[1] rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
              {total} photos
            </span>
          )}
          <div
            className={cn(
              "flex snap-x snap-mandatory overflow-x-auto scroll-smooth",
              "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
              total === 1 ? "" : "gap-0",
            )}
          >
            {kept.map((m, i) => (
              <div
                key={`kept-${m.url}`}
                className={cn(
                  "relative shrink-0 snap-center overflow-hidden bg-card-2",
                  total === 1
                    ? "aspect-[16/10] w-full max-h-64"
                    : "aspect-[4/5] w-[min(100%,18rem)] sm:aspect-[16/10] sm:w-full sm:min-w-full sm:max-h-72",
                )}
              >
                {m.kind === "video" ? (
                  <video src={m.url} poster={m.thumb} className="size-full object-cover" muted playsInline preload="metadata" />
                ) : m.kind === "doc" ? (
                  <div className="flex size-full flex-col items-center justify-center gap-2 px-4">
                    <FileText className="size-9 text-ink-3" />
                    <p className="max-w-full truncate text-[12px] font-semibold text-ink">{m.label || "Document"}</p>
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.url} alt={m.label || ""} className="size-full object-cover" />
                )}
                {total > 1 && (
                  <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    {i + 1}/{total}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveKept?.(m.url)}
                  aria-label="Remove from post"
                  className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {media.map((m, i) => (
              <div
                key={m.id}
                className={cn(
                  "relative shrink-0 snap-center overflow-hidden bg-card-2",
                  total === 1
                    ? "aspect-[16/10] w-full max-h-64"
                    : "aspect-[4/5] w-[min(100%,18rem)] sm:aspect-[16/10] sm:w-full sm:min-w-full sm:max-h-72",
                )}
              >
                {m.kind === "video" ? (
                  <video src={m.previewUrl} className="size-full object-cover" muted playsInline preload="metadata" />
                ) : m.kind === "doc" ? (
                  <div className="flex size-full flex-col items-center justify-center gap-2 px-4">
                    <FileText className="size-9 text-ink-3" />
                    <p className="max-w-full truncate text-[12px] font-semibold text-ink">
                      {m.name}
                    </p>
                    <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">
                      {m.name.split(".").pop()}
                    </p>
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.previewUrl} alt="" className="size-full object-cover" />
                )}
                {m.kind === "video" && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <Play className="size-8 text-white drop-shadow" />
                  </span>
                )}
                {total > 1 && (
                  <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    {kept.length + i + 1}/{total}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveDraft(m.id)}
                  className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {remoteGifs.map((g, gi) => (
              <div
                key={g.id}
                className={cn(
                  "relative shrink-0 snap-center overflow-hidden",
                  total === 1
                    ? "aspect-[16/10] w-full max-h-64"
                    : "aspect-[4/5] w-[min(100%,18rem)] sm:aspect-[16/10] sm:w-full sm:min-w-full sm:max-h-72",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.url} alt={g.label} className="size-full object-cover" />
                <span className="absolute bottom-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  GIF · {kept.length + media.length + gi + 1}/{total}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveGif(g.id)}
                  className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
          {total > 1 && (
            <p className="border-t border-line bg-card-2/80 px-3 py-1.5 text-center text-[11px] text-ink-3">
              Swipe to preview · up to 10 photos, videos or GIFs
            </p>
          )}
        </div>
      )}

      {showGifTray && (
        <div className="rounded-2xl border border-line bg-card-2 p-3">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {GIF_PACK.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onPickGif(g)}
                className="aspect-square overflow-hidden rounded-xl border border-line"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.url} alt={g.label} className="size-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function EventWizard(props: {
  step: number;
  title: string;
  setTitle: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  mode: "Online" | "In-person";
  setMode: (v: "Online" | "In-person") => void;
  date: string;
  setDate: (v: string) => void;
  time: string;
  setTime: (v: string) => void;
  city: string;
  setCity: (v: string) => void;
  venue: string;
  setVenue: (v: string) => void;
  price: string;
  setPrice: (v: string) => void;
  capacity: string;
  setCapacity: (v: string) => void;
  about: string;
  setAbout: (v: string) => void;
  /** Communities the author belongs to — an event can be posted into one. */
  joinedCommunities: { id: string; name: string }[];
  eventCommunityId: string;
  setEventCommunityId: (v: string) => void;
}) {
  const {
    step, title, setTitle, category, setCategory, mode, setMode,
    date, setDate, time, setTime, city, setCity, venue, setVenue,
    price, setPrice, capacity, setCapacity, about, setAbout,
    joinedCommunities, eventCommunityId, setEventCommunityId,
  } = props;

  const steps = ["Basics", "When & where", "Details"];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {steps.map((label, i) => (
          <div key={label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div className={cn("flex h-1.5 w-full rounded-full transition", i <= step ? "bg-events" : "bg-card-2")} />
            <span className={cn("text-[10px] font-semibold", i === step ? "text-events" : "text-ink-3")}>
              {label}
            </span>
          </div>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-3.5">
          <TypeBanner
            icon={CalendarPlus}
            cls="bg-events/10 text-events border-events/20"
            title="Step 1 · The essentials"
            hint="Name it, pick a format, choose a category."
          />
          <Field label="Event title *">
            <input
              className="input text-[15px]"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Textile Sourcing Meetup"
              autoFocus
            />
          </Field>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-2">Format</p>
            <div className="flex gap-2">
              {(["In-person", "Online"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={btn(mode === m ? "events" : "outline", "sm", "flex-1")}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Field label="Category">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Select…</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          {joinedCommunities.length > 0 && (
            <Field
              label="Post to community"
              hint="Optional — members see it on the community's Events tab"
            >
              <select
                className="input"
                value={eventCommunityId}
                onChange={(e) => setEventCommunityId(e.target.value)}
              >
                <option value="">Everyone (public event)</option>
                {joinedCommunities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3.5">
          <TypeBanner
            icon={CalendarPlus}
            cls="bg-events/10 text-events border-events/20"
            title="Step 2 · When & where"
            hint="Date is required. Venue for in-person events."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Date *">
              <input
                className="input"
                type="date"
                value={/^\d{4}-\d{2}-\d{2}/.test(date) ? date : ""}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Time">
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          {mode === "In-person" && (
            <>
              <Field label="City">
                <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai" />
              </Field>
              <Field label="Venue">
                <input className="input" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Convention centre, floor…" />
              </Field>
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3.5">
          <TypeBanner
            icon={Award}
            cls="bg-events/10 text-events border-events/20"
            title="Step 3 · Tickets & story"
            hint="Optional — you can publish without these."
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price">
              <input className="input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Free or ₹999" />
            </Field>
            <Field label="Capacity">
              <input className="input" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="200" />
            </Field>
          </div>
          <Field label="About the event">
            <FormatTextarea
              setValue={setAbout}
              className="input min-h-28 resize-none"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Who should attend, agenda highlights, speakers…"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function CommunityPicker({
  communities,
  scope,
  setScope,
  selectedIds,
  onToggle,
  compact,
}: {
  communities: { id: string; name: string }[];
  scope: "all" | "selected" | "none";
  setScope: (s: "all" | "selected" | "none") => void;
  selectedIds: string[];
  onToggle: (id: string) => void;
  compact?: boolean;
}) {
  if (communities.length === 0) {
    return (
      <p className="rounded-xl bg-card-2 px-3 py-2.5 text-[12px] text-ink-3">
        You're not in any communities yet — join one to post there.
      </p>
    );
  }

  return (
    <div className={cn("space-y-2", compact && "rounded-xl border border-line p-3")}>
      <p className="text-xs font-semibold text-ink-2">
        {compact ? "Also post to communities" : "Post to"}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setScope("all")}
          className={cn(
            "pill gap-1 font-semibold",
            scope === "all" ? "bg-community text-white" : "bg-card-2 text-ink-2",
          )}
        >
          {scope === "all" && <Check className="size-3" />}
          All joined ({communities.length})
        </button>
        <button
          type="button"
          onClick={() => setScope("none")}
          className={cn(
            "pill font-semibold",
            scope === "none" ? "bg-ink text-bg" : "bg-card-2 text-ink-2",
          )}
        >
          Network only
        </button>
      </div>
      <div className="flex max-h-36 flex-col gap-1 overflow-y-auto scroll-panel">
        {communities.map((c) => {
          const on = scope === "all" || selectedIds.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onToggle(c.id)}
              className={cn(
                "flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] transition",
                on ? "bg-community/10 text-ink" : "text-ink-2 hover:bg-card-2",
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-md border",
                  on ? "border-community bg-community text-white" : "border-line",
                )}
              >
                {on && <Check className="size-3" />}
              </span>
              <span className="min-w-0 truncate font-medium">{c.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MediaTool({
  label,
  icon: Icon,
  cls,
  onClick,
  active,
}: {
  label: string;
  icon: LucideIcon;
  cls: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={cn(
        "flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition hover:bg-card-2",
        active ? "bg-card-2 text-ink" : "text-ink-2 hover:text-ink",
      )}
    >
      <Icon className={cn("size-4 shrink-0", cls)} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
