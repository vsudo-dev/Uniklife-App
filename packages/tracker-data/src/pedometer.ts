"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTracker } from "./provider";
import { useEnrollment } from "./enrollment";
import { useSteps } from "./habits";

export type PedometerStatus = "off" | "unavailable" | "denied" | "ask" | "live";

/**
 * Keeps `daily_steps` in step with the phone's counter for *today* only.
 *
 * Writes are debounced so a live watch does not hit the database on every
 * step. We never lower a value the member (or another device) already stored.
 */
export function usePedometerSync(day?: number) {
  const { config } = useTracker();
  const en = useEnrollment();
  const steps = useSteps(day);
  const port = config.ports.pedometer;
  const enabled = Boolean(config.features.pedometer && port);
  const isToday = steps.dayNo === en.todayDay;
  const [status, setStatus] = useState<PedometerStatus>(enabled ? "ask" : "off");

  const countRef = useRef(steps.count);
  countRef.current = steps.count;
  const setRef = useRef(steps.set);
  setRef.current = steps.set;
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback((n: number) => {
    if (n <= countRef.current) return;
    void setRef.current(n);
  }, []);

  const queue = useCallback(
    (n: number) => {
      pending.current = n;
      if (timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        const v = pending.current;
        pending.current = null;
        if (v != null) flush(v);
      }, 8000);
    },
    [flush],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current != null) flush(pending.current);
    };
  }, [flush]);

  useEffect(() => {
    if (!enabled || !port || !isToday) {
      setStatus(enabled ? "ask" : "off");
      return;
    }
    let off: (() => void) | undefined;
    let alive = true;
    (async () => {
      try {
        const available = await port.isAvailable();
        if (!alive) return;
        if (!available) {
          setStatus("unavailable");
          return;
        }
        const perm = await port.getPermission();
        if (!alive) return;
        if (!perm.granted) {
          setStatus(perm.canAsk ? "ask" : "denied");
          return;
        }
        setStatus("live");
        const today = await port.getTodaySteps();
        if (!alive) return;
        if (today != null) flush(today);
        off = port.watch((n) => {
          if (n >= steps.goal && n > countRef.current) flush(n);
          else queue(n);
        });
      } catch {
        if (alive) setStatus("unavailable");
      }
    })();
    return () => {
      alive = false;
      off?.();
    };
    // steps.goal is stable per day; count is read via ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, port, isToday, steps.dayNo, steps.goal, flush, queue]);

  const request = useCallback(async () => {
    if (!port) return false;
    const perm = await port.requestPermission();
    setStatus(perm.granted ? "live" : perm.canAsk ? "ask" : "denied");
    if (perm.granted) {
      const today = await port.getTodaySteps();
      if (today != null) flush(today);
    }
    return perm.granted;
  }, [port, flush]);

  return {
    ...steps,
    auto: enabled && isToday,
    status: enabled && isToday ? status : "off",
    request,
  };
}
