/* ---------------------------------------------------------------------------
   Where the landing page layout lives.

   Two rows in `system_settings`, not one, and the split is the point:

     landing_page        the PUBLISHED layout. Anon can read it, because the
                         public homepage renders from it.
     landing_page_draft  work in progress. No public select policy, so only
                         platform staff can read it at all.

   One row holding both would have meant every unpublished headline, price
   experiment and half-finished rewrite was readable by anyone who queried the
   table — the homepage is anon-readable by necessity, and a draft is anon-
   readable by accident. Separating the keys makes the boundary a policy rather
   than a promise.

   Publishing copies the draft into the published key. Nothing else writes it,
   so what the public sees only ever changes on a deliberate act.

   Reads never throw: `fetchPublishedLanding` answers with the shipped page on
   any failure, because the alternative is a blank homepage on the domain's most
   important URL. See src/lib/landing.ts for why the default exists.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import { defaultLanding, normalizeLayout, type LandingLayout } from "@/lib/landing";

export const LANDING_KEY = "landing_page";
export const LANDING_DRAFT_KEY = "landing_page_draft";

export type LandingRecord = {
  layout: LandingLayout;
  updatedAt: string | null;
};

export type LandingWorkspace = {
  /** What the admin edits. Falls back to published, then to the shipped page. */
  draft: LandingLayout;
  /** What the public sees right now, or null if the page has never been published. */
  published: LandingLayout | null;
  publishedAt: string | null;
  draftUpdatedAt: string | null;
  error: string | null;
};

type SettingsRow = { value: unknown; updated_at?: string | null };

async function readKey(key: string): Promise<{ row: SettingsRow | null; error: string | null }> {
  if (!supabase) return { row: null, error: "Service unavailable" };
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value, updated_at")
      .eq("key", key)
      .maybeSingle();
    if (error) return { row: null, error: error.message };
    return { row: (data as SettingsRow) ?? null, error: null };
  } catch (e) {
    return { row: null, error: e instanceof Error ? e.message : "Read failed" };
  }
}

async function writeKey(key: string, value: unknown): Promise<{ error: string | null }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("system_settings").upsert(
    { key, value, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  return { error: error?.message ?? null };
}

/**
 * The layout the public homepage renders.
 *
 * Deliberately total: every failure path — no client, RLS refusal, network
 * error, unparseable JSON, a row that has never been written — returns the
 * shipped page rather than an error. A marketing page that 500s because a
 * settings query timed out is a worse outcome than one showing last week's copy.
 */
export async function fetchPublishedLanding(): Promise<LandingLayout> {
  const { row } = await readKey(LANDING_KEY);
  if (!row?.value) return defaultLanding();
  return normalizeLayout(row.value);
}

/** Everything the builder needs in one round trip. */
export async function fetchLandingWorkspace(): Promise<LandingWorkspace> {
  const [pub, draft] = await Promise.all([readKey(LANDING_KEY), readKey(LANDING_DRAFT_KEY)]);

  const error = draft.error ?? pub.error;
  const published = pub.row?.value ? normalizeLayout(pub.row.value) : null;

  // A first-time editor should open the builder on the page that is actually
  // live — or, if nothing has been published, on the page as it ships. Starting
  // them on an empty canvas would make "edit the landing page" mean "rebuild the
  // landing page", which is not the same job.
  const draftLayout = draft.row?.value
    ? normalizeLayout(draft.row.value)
    : (published ?? defaultLanding());

  return {
    draft: draftLayout,
    published,
    publishedAt: pub.row?.updated_at ?? null,
    draftUpdatedAt: draft.row?.updated_at ?? null,
    error,
  };
}

/** Save without changing what the public sees. */
export async function saveLandingDraft(layout: LandingLayout): Promise<{ error: string | null }> {
  return writeKey(LANDING_DRAFT_KEY, layout);
}

/**
 * Push the draft live.
 *
 * Writes the published key first: if the second write fails the draft is stale
 * by one save, which the builder shows and the editor can repeat. The reverse
 * order would leave the site live on old copy while the admin was told it had
 * shipped.
 */
export async function publishLanding(layout: LandingLayout): Promise<{ error: string | null }> {
  const live = await writeKey(LANDING_KEY, layout);
  if (live.error) return live;
  return writeKey(LANDING_DRAFT_KEY, layout);
}
