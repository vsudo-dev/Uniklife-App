"use client";

/**
 * Speak instead of type.
 *
 * ── WHY THIS IS A HOOK AND NOT COPIED TWICE ───────────────────────────────
 * The mic now appears in the search field and in the Ask AI panel. The first
 * implementation lived inside the panel, and getting it right took a bug fix
 * that is not obvious from the outside: `stop()` does not cancel, it FINALISES
 * — so dismissing a panel mid-sentence delivered a late transcript that acted
 * on the page after it was gone. Copying that code would have copied the trap
 * to a second surface, where it would have to be found again.
 *
 * So: one lifecycle, correct once.
 *
 * `abort()` discards rather than finalising, handlers are detached on cancel,
 * and a generation counter means a callback from an abandoned session can tell
 * it is speaking for a listener nobody is waiting on. That last guard is
 * deliberate belt and braces — browsers differ on whether a queued event still
 * arrives after abort(), and correctness must not depend on which engine the
 * owner happens to have.
 *
 * `en-IN` because the vocabulary here is place names and Indian number words,
 * and the gap between models on "Vijayawada" and "lakh" is the gap between
 * usable and not. No fallback service: where Web Speech is missing, `available`
 * is false and the caller renders nothing rather than a button that fails.
 */

import { useCallback, useEffect, useRef, useState } from "react";

type SpeechResultEvent = {
  results: {
    length: number;
    [i: number]: { 0: { transcript: string }; isFinal: boolean };
  };
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  /** Distinct from stop(): discards anything pending instead of finalising it. */
  abort: () => void;
};

type WindowWithSpeech = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

function ctor() {
  if (typeof window === "undefined") return undefined;
  const w = window as WindowWithSpeech;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

export function useVoiceInput({
  onInterim,
  onFinal,
}: {
  /** Every partial transcript — for showing what is being heard. */
  onInterim: (text: string) => void;
  /** Once, when they stop speaking. Never fires after cancel. */
  onFinal: (text: string) => void;
}) {
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const generation = useRef(0);

  /* Checked after mount so the server and the first client render agree. */
  useEffect(() => setAvailable(!!ctor()), []);

  /* Callbacks live in refs so the recogniser never captures a stale closure —
     it outlives the render that created it. */
  const interimRef = useRef(onInterim);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    interimRef.current = onInterim;
    finalRef.current = onFinal;
  });

  const cancel = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    generation.current += 1;
    setListening(false);
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.abort();
    } catch {
      /* Some engines throw when it was never started. Nothing to recover. */
    }
  }, []);

  const start = useCallback(() => {
    const Ctor = ctor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;

    const mine = generation.current;
    const stale = () => mine !== generation.current;

    rec.onresult = (event) => {
      if (stale()) return;
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      interimRef.current(transcript);
      /* Only act once they have stopped speaking — running on every interim
         result would search against half a sentence. */
      if (event.results[event.results.length - 1].isFinal) {
        setListening(false);
        finalRef.current(transcript);
      }
    };
    rec.onerror = () => {
      if (!stale()) setListening(false);
    };
    rec.onend = () => {
      if (!stale()) setListening(false);
    };

    recRef.current = rec;
    setListening(true);
    rec.start();
  }, []);

  const toggle = useCallback(() => {
    if (listening) cancel();
    else start();
  }, [listening, cancel, start]);

  /* Leaving the screen cancels rather than submits. Closing something is never
     a request to act on it. */
  useEffect(() => () => cancel(), [cancel]);

  return { available, listening, toggle, cancel };
}
