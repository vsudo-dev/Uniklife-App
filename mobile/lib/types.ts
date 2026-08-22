export type Profile = {
  id: string;
  name: string;
  handle?: string;
  role?: string;
  company?: string;
  city?: string;
  avatar_url?: string;
  verified?: boolean;
  trust_score?: number;
};

export type ReactionKind = "like" | "celebrate" | "support" | "insightful" | "interested";

export type ReactionCounts = Record<ReactionKind, number>;

export type Reactor = {
  userId: string;
  name: string;
  reaction: ReactionKind;
  avatarUrl?: string;
  role?: string;
  company?: string;
};

export type PostMedia = {
  id: string;
  kind: "image" | "video" | "doc" | "gif";
  url: string;
  label?: string;
  position: number;
};

export type PostKind = "update" | "question" | "requirement" | "achievement" | "poll" | string;

export type PollOption = {
  /** poll_options id when persisted */
  id?: string;
  label: string;
  votes: number;
};

export type Poll = {
  question: string;
  options: PollOption[];
  /** When true, voters may select several options (toggle on/off). */
  allowMultiple: boolean;
  /** Option indices the signed-in user currently has selected. */
  myVotes: number[];
};

export type FeedPost = {
  id: string;
  text: string;
  kind: PostKind;
  created_at: string;
  /** ISO timestamp of the last author edit (posts.edited_at). Null when never edited. */
  edited_at?: string | null;
  like_count: number;
  comment_count: number;
  share_count: number;
  author: Profile | null;
  author_id?: string;
  /**
   * Set when the post was published AS a business rather than as a person.
   *
   * author_id stays the real human who wrote it — that is what moderation and
   * deletion act on — while this drives the byline and the Following feed. Only a
   * manager of the business can set it (enforced by RLS, not by the client).
   */
  business_id?: string | null;
  /** Denormalised for the byline so the card needs no second query. */
  business?: { id: string; name: string; slug?: string; logoUrl?: string; verified?: boolean } | null;
  media: PostMedia[];
  my_reaction?: ReactionKind | null;
  /** Per-kind counts (web reactionCounts) */
  reaction_counts?: ReactionCounts;
  /** People who reacted (web reactors) */
  reactors?: Reactor[];
  /** Live poll payload when kind is poll or post has post_polls row */
  poll?: Poll;
  /**
   * What this post announces, when it announces something.
   *
   * `rfq` has existed since the start, which is why a requirement renders a real
   * card while a product or an event arrived as a bare line of text — posts had
   * no way to say what they were about. Migration 0147 added the links; these are
   * the hydrated rows behind them. All optional: an ordinary status update has
   * none of them.
   */
  event?: {
    id: string;
    title: string;
    slug?: string;
    startsAt?: string;
    venue?: string;
    city?: string;
    coverUrl?: string;
    mode?: string;
  };
  community?: {
    id: string;
    name: string;
    slug?: string;
    memberCount?: number;
    avatarUrl?: string;
  };
  /** Linked marketplace RFQ (web attachment.type === "rfq") */
  rfq?: {
    rfqId?: string;
    qty?: string;
    budget?: string;
    city?: string;
    responses?: number;
    category?: string;
    closes?: string;
    status?: string;
    /**
     * Who asked, and when.
     *
     * An RFQ card showed quantity, budget, city and a closing label but never the
     * buyer or the post time — so a supplier could not tell whose requirement it
     * was, or whether it was fresh, without opening it.
     */
    buyer?: { id: string; name: string; handle?: string; company?: string; avatarUrl?: string };
    postedAt?: string;
    /** ISO closes_at, so the UI can compute urgency rather than parse a label. */
    closesAt?: string | null;
  };
  /** Product listing attachment (catalogue / product-style feed card) */
  product?: {
    productId?: string;
    title: string;
    price: string;
    unit?: string;
    moq?: string;
    city?: string;
  };
};

export type FeedEvent = {
  id: string;
  title: string;
  host_name?: string;
  city?: string;
  mode?: string;
  starts_at?: string;
  cover_url?: string;
  attendee_count?: number;
  slug?: string;
};
