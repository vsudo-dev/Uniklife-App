/**
 * Phone step counter for the tracker. iOS uses CMPedometer historical
 * totals (steps while the app was closed count). Android has no historical
 * API in expo-sensors, so we accumulate live sessions and keep the running
 * total in SecureStore. The member can still type a correction.
 */
import { Platform } from "react-native";
import { Pedometer } from "expo-sensors";
import * as SecureStore from "expo-secure-store";
import type { PedometerPermission, PedometerPort } from "@uniklife/tracker-core";

function startOfLocalDay(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isoDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function storeKey(date: string) {
  return `tracker-steps-${date}`;
}

async function readStored(date: string): Promise<number> {
  try {
    const v = await SecureStore.getItemAsync(storeKey(date));
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

async function writeStored(date: string, n: number) {
  try {
    await SecureStore.setItemAsync(storeKey(date), String(Math.max(0, Math.round(n))));
  } catch {
    /* ignore */
  }
}

function permOf(r: { granted?: boolean; status?: string; canAskAgain?: boolean }): PedometerPermission {
  const granted = r.granted === true || r.status === "granted";
  return { granted, canAsk: granted || r.canAskAgain !== false };
}

export function expoPedometerPort(): PedometerPort {
  return {
    async isAvailable() {
      try {
        return await Pedometer.isAvailableAsync();
      } catch {
        return false;
      }
    },
    async getPermission() {
      try {
        return permOf(await Pedometer.getPermissionsAsync());
      } catch {
        return { granted: false, canAsk: true };
      }
    },
    async requestPermission() {
      try {
        return permOf(await Pedometer.requestPermissionsAsync());
      } catch {
        return { granted: false, canAsk: false };
      }
    },
    async getTodaySteps() {
      try {
        const r = await Pedometer.getStepCountAsync(startOfLocalDay(), new Date());
        await writeStored(isoDate(), r.steps);
        return r.steps;
      } catch {
        if (Platform.OS === "android") return readStored(isoDate());
        return null;
      }
    },
    watch(cb) {
      const date = isoDate();
      let sub: { remove: () => void } | null = null;
      let cancelled = false;
      (async () => {
        let baseline = 0;
        try {
          const r = await Pedometer.getStepCountAsync(startOfLocalDay(), new Date());
          baseline = r.steps;
        } catch {
          baseline = await readStored(date);
        }
        if (cancelled) return;
        cb(baseline);
        sub = Pedometer.watchStepCount((ev) => {
          const total = baseline + ev.steps;
          void writeStored(date, total);
          cb(total);
        });
      })();
      return () => {
        cancelled = true;
        sub?.remove();
      };
    },
  };
}
