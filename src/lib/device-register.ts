/* ---------------------------------------------------------------------------
   Web: capture this browser's OS + browser (and version where the platform
   exposes it) and store it against the current session via register_my_device,
   so the Devices list shows "Chrome · Windows 11" rather than a raw UA string.
   Best-effort — never throws, never blocks auth.
--------------------------------------------------------------------------- */
import { supabase } from "./supabase/client";

let lastRegisteredAt = 0;

type UAData = {
  platform?: string;
  platformVersion?: string;
  brands?: { brand: string; version: string }[];
  getHighEntropyValues?: (hints: string[]) => Promise<UAData>;
};

function browserName(ua: string): string {
  if (/\bEdg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/Chrome\//.test(ua) && !/Chromium/.test(ua)) return "Chrome";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return "Safari";
  return "Browser";
}

function parseFromUA(ua: string): {
  deviceName: string;
  osName: string;
  osVersion: string;
} {
  let osName = "Device";
  let osVersion = "";
  let deviceName = "Computer";

  if (/Windows NT/.test(ua)) {
    osName = "Windows";
    deviceName = "Windows PC";
    // NT 10.0 covers both Win10 and Win11; UA alone can't tell them apart.
    if (/Windows NT 10/.test(ua)) osVersion = "10/11";
  } else if (/iPhone/.test(ua)) {
    osName = "iOS";
    deviceName = "iPhone";
    osVersion = (ua.match(/OS (\d+[_.]\d+)/)?.[1] || "").replace(/_/g, ".");
  } else if (/iPad/.test(ua)) {
    osName = "iPadOS";
    deviceName = "iPad";
    osVersion = (ua.match(/OS (\d+[_.]\d+)/)?.[1] || "").replace(/_/g, ".");
  } else if (/Android/.test(ua)) {
    osName = "Android";
    deviceName = ua.match(/Android [\d.]+; ([^;)]+)/)?.[1]?.trim() || "Android device";
    osVersion = ua.match(/Android ([\d.]+)/)?.[1] || "";
  } else if (/Mac OS X/.test(ua)) {
    osName = "macOS";
    deviceName = "Mac";
    osVersion = (ua.match(/Mac OS X (\d+[_.]\d+(?:[_.]\d+)?)/)?.[1] || "").replace(/_/g, ".");
  } else if (/CrOS/.test(ua)) {
    osName = "ChromeOS";
    deviceName = "Chromebook";
  } else if (/Linux/.test(ua)) {
    osName = "Linux";
    deviceName = "Linux PC";
  }

  return { deviceName, osName, osVersion };
}

export async function registerThisDevice(force = false): Promise<void> {
  if (!supabase || typeof navigator === "undefined") return;
  const now = Date.now();
  if (!force && now - lastRegisteredAt < 5 * 60_000) return;

  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;

    const ua = navigator.userAgent || "";
    const base = parseFromUA(ua);
    const client = browserName(ua);

    // Chromium exposes precise OS + version via UA-Client-Hints.
    const uaData = (navigator as unknown as { userAgentData?: UAData }).userAgentData;
    if (uaData?.getHighEntropyValues) {
      try {
        const hi = (await (
          uaData as unknown as {
            getHighEntropyValues: (h: string[]) => Promise<UAData>;
          }
        ).getHighEntropyValues(["platform", "platformVersion"])) as UAData;
        if (hi.platform) {
          base.osName =
            hi.platform === "macOS" ? "macOS" : hi.platform === "Chrome OS" ? "ChromeOS" : hi.platform;
          if (base.osName === "Windows") base.deviceName = "Windows PC";
        }
        if (hi.platformVersion) {
          if (base.osName === "Windows") {
            // Win11 reports major >= 13; Win10 reports < 13.
            const major = parseInt(hi.platformVersion.split(".")[0] || "0", 10);
            base.osVersion = major >= 13 ? "11" : major > 0 ? "10" : base.osVersion;
          } else {
            base.osVersion = hi.platformVersion;
          }
        }
      } catch {
        /* fall back to UA parse */
      }
    }

    await supabase.rpc("register_my_device", {
      p_platform: "web",
      p_device_name: base.deviceName,
      p_os_name: base.osName,
      p_os_version: base.osVersion || null,
      p_client: client,
      p_app_version: null,
    });
    lastRegisteredAt = now;
  } catch {
    /* best-effort */
  }
}
