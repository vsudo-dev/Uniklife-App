export type Profile = {
  id: string;
  name: string;
  role?: string;
  company?: string;
  city?: string;
  avatar_url?: string;
  verified?: boolean;
  trust_score?: number;
};

export type ReactionKind = "like" | "celebrate" | "support" | "insightful" | "interested";

export type PostMedia = {
  id: string;
  kind: "image" | "video" | "doc" | "gif";
  url: string;
  label?: string;
  position: number;
};

export type PostKind = "update" | "question" | "requirement" | "achievement" | "poll" | string;

export type PollOption = {
  /** Supabase poll_options.id when persisted */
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
  like_count: number;
  comment_count: number;
  share_count: number;
  author: Profile | null;
  author_id?: string;
  media: PostMedia[];
  my_reaction?: ReactionKind | null;
  /** Live poll payload when kind is poll or post has post_polls row */
  poll?: Poll;
  /** Parsed RFQ-ish fields from requirement posts when available */
  rfq?: { qty?: string; budget?: string; city?: string };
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
