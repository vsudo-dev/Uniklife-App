/* ---------------------------------------------------------------------------
   Capture this device's real name / OS version and store it against the current
   session (register_my_device RPC) so the Devices list can show "iPhone 15 Pro ·
   iOS 17.5" instead of a useless native User-Agent. Best-effort: never throws.
--------------------------------------------------------------------------- */
import * as Application from "expo-application";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";

let lastRegisteredAt = 0;

export async function registerThisDevice(force = false): Promise<void> {
  if (!supabase) return;
  // Throttle: token refresh can fire often; one write per ~5 min is plenty.
  const now = Date.now();
  if (!force && now - lastRegisteredAt < 5 * 60_000) return;

  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;

    const platform = Platform.OS; // "ios" | "android"
    const osName = Device.osName || (platform === "ios" ? "iOS" : "Android");
    const osVersion = Device.osVersion || String(Platform.Version ?? "");

    let deviceName =
      Device.modelName ||
      Device.deviceName ||
      (platform === "ios" ? "iPhone" : "Android device");
    // Android model names lack the brand ("SM-G991B" → "Samsung SM-G991B").
    if (
      platform === "android" &&
      Device.manufacturer &&
      !deviceName.toLowerCase().includes(Device.manufacturer.toLowerCase())
    ) {
      deviceName = `${Device.manufacturer} ${deviceName}`;
    }

    await supabase.rpc("register_my_device", {
      p_platform: platform,
      p_device_name: deviceName,
      p_os_name: osName,
      p_os_version: osVersion,
      p_client: "Uniklife app",
      p_app_version: Application.nativeApplicationVersion ?? null,
    });
    lastRegisteredAt = now;
  } catch {
    /* best-effort — never block auth on this */
  }
}
