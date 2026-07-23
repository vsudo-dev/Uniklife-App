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
  media: PostMedia[];
  my_reaction?: ReactionKind | null;
  /** Per-kind counts (web reactionCounts) */
  reaction_counts?: ReactionCounts;
  /** People who reacted (web reactors) */
  reactors?: Reactor[];
  /** Live poll payload when kind is poll or post has post_polls row */
  poll?: Poll;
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
