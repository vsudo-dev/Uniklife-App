/**
 * App language + region prefs — applied live when user picks a language.
 * Source of truth: AsyncStorage cache + cloud user_settings.locale.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  isLocaleId,
  isNativeLangId,
  t as translate,
  type LocaleId,
  type NativeLangId,
} from "@/lib/i18n";
import { loadUserSettings, patchUserSettings } from "@/lib/user-settings";
import { useSession } from "@/providers/session-provider";

const STORAGE_KEY = "ub-locale-v1";

type Stored = {
  locale: LocaleId;
  nativeLang: NativeLangId;
  currency: string;
  timezone: string;
};

type LocaleContextValue = {
  locale: LocaleId;
  nativeLang: NativeLangId;
  currency: string;
  timezone: string;
  ready: boolean;
  /** Translate UI chrome by English key */
  t: (key: string) => string;
  /** Apply app language immediately (+ persist local + cloud) */
  setLocale: (locale: LocaleId, opts?: { persistCloud?: boolean }) => Promise<void>;
  setNativeLang: (
    nativeLang: NativeLangId,
    opts?: { persistCloud?: boolean },
  ) => Promise<void>;
  setCurrency: (currency: string, opts?: { persistCloud?: boolean }) => Promise<void>;
  setTimezone: (timezone: string, opts?: { persistCloud?: boolean }) => Promise<void>;
  /** Hydrate from cloud user_settings (call after login / settings load) */
  applyFromSettings: (partial: {
    locale?: string;
    nativeLang?: string;
    currency?: string;
    timezone?: string;
  }) => void;
};

const Context = createContext<LocaleContextValue>({
  locale: "en",
  nativeLang: "te",
  currency: "INR",
  timezone: "Asia/Kolkata",
  ready: false,
  t: (k) => k,
  setLocale: async () => {},
  setNativeLang: async () => {},
  setCurrency: async () => {},
  setTimezone: async () => {},
  applyFromSettings: () => {},
});

async function readCache(): Promise<Partial<Stored> | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<Stored>;
  } catch {
    return null;
  }
}

async function writeCache(s: Stored) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [locale, setLocaleState] = useState<LocaleId>("en");
  const [nativeLang, setNativeState] = useState<NativeLangId>("te");
  const [currency, setCurrencyState] = useState("INR");
  const [timezone, setTimezoneState] = useState("Asia/Kolkata");
  const [ready, setReady] = useState(false);

  // Hydrate local cache first (instant UI), then cloud
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cached = await readCache();
      if (!cancelled && cached) {
        if (cached.locale && isLocaleId(cached.locale))
          setLocaleState(cached.locale);
        if (cached.nativeLang && isNativeLangId(cached.nativeLang))
          setNativeState(cached.nativeLang);
        if (cached.currency) setCurrencyState(cached.currency);
        if (cached.timezone) setTimezoneState(cached.timezone);
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // When session appears, pull cloud settings (source of truth across devices)
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const s = await loadUserSettings(userId);
      if (cancelled) return;
      if (s.locale && isLocaleId(s.locale)) setLocaleState(s.locale);
      if (s.nativeLang && isNativeLangId(s.nativeLang))
        setNativeState(s.nativeLang);
      if (s.currency) setCurrencyState(s.currency);
      if (s.timezone) setTimezoneState(s.timezone);
      await writeCache({
        locale: isLocaleId(s.locale) ? s.locale : "en",
        nativeLang: isNativeLangId(s.nativeLang) ? s.nativeLang : "te",
        currency: s.currency || "INR",
        timezone: s.timezone || "Asia/Kolkata",
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const persistLocal = useCallback(
    async (next: Partial<Stored> & { locale?: LocaleId; nativeLang?: NativeLangId }) => {
      const full: Stored = {
        locale: next.locale ?? locale,
        nativeLang: next.nativeLang ?? nativeLang,
        currency: next.currency ?? currency,
        timezone: next.timezone ?? timezone,
      };
      await writeCache(full);
    },
    [locale, nativeLang, currency, timezone],
  );

  const setLocale = useCallback(
    async (next: LocaleId, opts?: { persistCloud?: boolean }) => {
      setLocaleState(next);
      await persistLocal({ locale: next });
      if (opts?.persistCloud !== false && userId) {
        void patchUserSettings({ locale: next }, userId);
      }
    },
    [persistLocal, userId],
  );

  const setNativeLang = useCallback(
    async (next: NativeLangId, opts?: { persistCloud?: boolean }) => {
      setNativeState(next);
      await persistLocal({ nativeLang: next });
      if (opts?.persistCloud !== false && userId) {
        void patchUserSettings({ nativeLang: next }, userId);
      }
    },
    [persistLocal, userId],
  );

  const setCurrency = useCallback(
    async (next: string, opts?: { persistCloud?: boolean }) => {
      setCurrencyState(next);
      await persistLocal({ currency: next });
      if (opts?.persistCloud !== false && userId) {
        void patchUserSettings({ currency: next }, userId);
      }
    },
    [persistLocal, userId],
  );

  const setTimezone = useCallback(
    async (next: string, opts?: { persistCloud?: boolean }) => {
      setTimezoneState(next);
      await persistLocal({ timezone: next });
      if (opts?.persistCloud !== false && userId) {
        void patchUserSettings({ timezone: next }, userId);
      }
    },
    [persistLocal, userId],
  );

  const applyFromSettings = useCallback(
    (partial: {
      locale?: string;
      nativeLang?: string;
      currency?: string;
      timezone?: string;
    }) => {
      if (partial.locale && isLocaleId(partial.locale)) {
        setLocaleState(partial.locale);
      }
      if (partial.nativeLang && isNativeLangId(partial.nativeLang)) {
        setNativeState(partial.nativeLang);
      }
      if (partial.currency) setCurrencyState(partial.currency);
      if (partial.timezone) setTimezoneState(partial.timezone);
      void writeCache({
        locale:
          partial.locale && isLocaleId(partial.locale)
            ? partial.locale
            : locale,
        nativeLang:
          partial.nativeLang && isNativeLangId(partial.nativeLang)
            ? partial.nativeLang
            : nativeLang,
        currency: partial.currency || currency,
        timezone: partial.timezone || timezone,
      });
    },
    [locale, nativeLang, currency, timezone],
  );

  const t = useCallback((key: string) => translate(locale, key), [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      nativeLang,
      currency,
      timezone,
      ready,
      t,
      setLocale,
      setNativeLang,
      setCurrency,
      setTimezone,
      applyFromSettings,
    }),
    [
      locale,
      nativeLang,
      currency,
      timezone,
      ready,
      t,
      setLocale,
      setNativeLang,
      setCurrency,
      setTimezone,
      applyFromSettings,
    ],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useLocale() {
  return useContext(Context);
}

/** Translator bound to current app language. */
export function useT() {
  const { t } = useContext(Context);
  return t;
}
