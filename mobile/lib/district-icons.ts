/**
 * Custom district icons for the business directory (migration 0253).
 * Mirror of frontend/src/lib/district-icons.ts — same key, same shape, same size.
 */
import { supabase } from "@/lib/supabase";
import { resolveDistrict } from "@/lib/districts";

export const DISTRICT_SETTINGS_KEY = "directory_districts";

/** Same tile as the web (36 × 36, radius 10); the image fills it. */
export const DISTRICT_ICON_SIZE = 36;
export const DISTRICT_ICON_RADIUS = 10;

export type DistrictIconConfig = { icons: Record<string, string> };

export function parseDistrictIcons(raw: unknown): DistrictIconConfig {
  const icons: Record<string, string> = {};
  const src = (raw as { icons?: unknown } | null)?.icons;
  if (src && typeof src === "object") {
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      if (typeof v === "string" && /^https:\/\//i.test(v.trim())) icons[k] = v.trim();
    }
  }
  return { icons };
}

export function districtIconFor(cfg: DistrictIconConfig | null | undefined, name: string): string | null {
  if (!cfg) return null;
  const key = resolveDistrict(name)?.name ?? name.trim();
  return cfg.icons[key] ?? cfg.icons[name] ?? null;
}

export async function fetchDistrictIcons(): Promise<DistrictIconConfig> {
  if (!supabase) return { icons: {} };
  const { data } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", DISTRICT_SETTINGS_KEY)
    .maybeSingle();
  return parseDistrictIcons(data?.value);
}
