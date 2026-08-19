/* Server-safe tab list — imported by both the server route (generateStaticParams
   / metadata) and the client SettingsShell. Kept out of the "use client" module
   so the server gets the real array, not a client-reference proxy. */
export const SETTINGS_TABS = [
  { slug: "", label: "General" },
  { slug: "billing", label: "Billing & plan" },
  { slug: "security", label: "Security" },
  { slug: "notifications", label: "Notifications" },
  { slug: "language", label: "Language & region" },
  { slug: "sync", label: "Sync & offline" },
] as const;
