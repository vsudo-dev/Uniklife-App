/* Server-safe list of the OLD settings tab slugs — imported by the server route
   (generateStaticParams / metadata) and the client SettingsShell. Settings is a
   single page now; these slugs survive only so /settings/<slug> links from
   emails, menus and bookmarks keep resolving and scroll to the right group.
   `sync` points at nothing: the Sync & offline section was removed. */
export const SETTINGS_TABS = [
  { slug: "", label: "Settings" },
  { slug: "notifications", label: "Notifications" },
  { slug: "language", label: "Language" },
  { slug: "sync", label: "Settings" },
] as const;

/** Old tab slug → anchor id on the single Settings page. */
export const SETTINGS_ANCHORS: Record<string, string> = {
  notifications: "notifications",
  language: "language",
};
