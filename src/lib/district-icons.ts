/**
 * Custom district icons for the business directory (migration 0253).
 *
 * One `system_settings` row, `directory_districts` → `{ icons: { name: url } }`,
 * edited in Admin → Business management → District icons. Mirrored in
 * mobile/lib/district-icons.ts — keep the two in step, including the size.
 */
import { supabase } from "@/lib/supabase/client";
import { resolveDistrict } from "@/lib/districts";

export const DISTRICT_SETTINGS_KEY = "directory_districts";

/**
 * The tile both apps draw a district icon in, in px/dp. One number so a custom
 * icon is the same size on web and in the app; the image fills it (cover).
 */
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

/** The key a district is stored under: its official name, or itself if unknown. */
export function districtKey(name: string): string {
  return resolveDistrict(name)?.name ?? name.trim();
}

export function districtIconFor(cfg: DistrictIconConfig | null | undefined, name: string): string | null {
  if (!cfg) return null;
  return cfg.icons[districtKey(name)] ?? cfg.icons[name] ?? null;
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

export async function saveDistrictIcons(next: DistrictIconConfig): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const value = parseDistrictIcons(next);
  const { error } = await supabase
    .from("system_settings")
    .upsert({ key: DISTRICT_SETTINGS_KEY, value }, { onConflict: "key" });
  return error ? { error: error.message } : {};
}
