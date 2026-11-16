import { redirect } from "next/navigation";

/**
 * The old feed address.
 *
 * The feed moved to `/` when the marketing homepage was removed — the platform
 * is served from a subdomain now, so the root is the product. This stays as a
 * redirect rather than being deleted because `/home` is written into places
 * that are not ours to edit: notification emails already sent, the mobile app's
 * deep-link handler, and whatever anyone has bookmarked.
 *
 * THE QUERY STRING IS CARRIED ACROSS, and that is the whole reason this is not
 * a one-liner. `redirect("/")` drops it, and the flags that arrive here are not
 * decoration: `?welcome_paid=1` is what shows the post-payment welcome, and
 * `?personalize=1` is what resumes an interrupted onboarding. A payment link
 * that still says /home would have landed on a silent feed.
 */
export default async function HomeRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((v) => query.append(key, v));
    else if (value != null) query.set(key, value);
  }
  const search = query.toString();
  redirect(search ? `/?${search}` : "/");
}
