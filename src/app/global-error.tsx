"use client";

/**
 * The last resort: an error thrown by the root layout itself.
 *
 * `error.tsx` cannot catch that one, because the layout it would render inside
 * is the thing that failed. This component replaces the whole document, so it
 * has to bring its own `<html>` and `<body>` — and it cannot rely on the app's
 * stylesheet having loaded either, which is why the styling is inline rather
 * than Tailwind classes. The colours are the same tokens `public/offline.html`
 * uses, for the same reason.
 *
 * Like `error.tsx`, it prints the digest and never `error.message`.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.25rem",
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          background: "#f5f5f7",
          color: "#0a0a0b",
          WebkitFontSmoothing: "antialiased",
        }}
      >
        <main
          style={{
            width: "min(100%, 24rem)",
            textAlign: "center",
            padding: "1.75rem 1.5rem",
            borderRadius: "1.25rem",
            border: "1px solid #e8e8ed",
            background: "#fff",
            boxShadow: "0 8px 28px -12px rgb(0 0 0 / 0.18)",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.01em" }}>
            Uniklife is temporarily unavailable
          </h1>
          <p style={{ margin: "0.75rem 0 0", fontSize: "0.95rem", lineHeight: 1.55, color: "#52525b" }}>
            Something failed while loading the app. Please reload in a moment.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              minHeight: "2.75rem",
              padding: "0 1.25rem",
              border: 0,
              borderRadius: "0.875rem",
              background: "#1d4ed8",
              color: "#fff",
              fontSize: "0.9rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {error.digest ? (
            <p style={{ margin: "1.5rem 0 0", fontSize: "0.75rem", color: "#8a8a93" }}>
              Reference for support:{" "}
              <span style={{ fontFamily: "ui-monospace, monospace" }}>{error.digest}</span>
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
