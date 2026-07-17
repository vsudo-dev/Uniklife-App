"use client";

import dynamic from "next/dynamic";

/** Root-level PWA bootstrap (auth + app shells). ssr:false keeps SW off the server render. */
const PwaProvider = dynamic(
  () => import("@/components/pwa/pwa-provider").then((m) => m.PwaProvider),
  { ssr: false },
);

export function PwaRoot() {
  return <PwaProvider />;
}
