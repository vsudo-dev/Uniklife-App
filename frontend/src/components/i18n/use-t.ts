"use client";

import { t as translate } from "@/lib/i18n";
import { useStore } from "@/lib/store";

/* Returns a translator bound to the user's current locale.
   Usage: const t = useT();  <span>{t("Home")}</span> */
export function useT() {
  const locale = useStore((s) => s.locale);
  return (key: string) => translate(locale, key);
}
