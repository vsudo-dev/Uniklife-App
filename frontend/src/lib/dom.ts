/* DOM helpers — shared lock/focus utilities so overlays never fight each other
   or leave body scroll / listeners behind after unmount (memory / UX leaks). */

let scrollLocks = 0;
let savedOverflow = "";
let savedPaddingRight = "";

/** Reference-counted body scroll lock. Safe when multiple modals/sheets stack. */
export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") return () => {};
  if (scrollLocks === 0) {
    const doc = document.documentElement;
    const scrollbar = window.innerWidth - doc.clientWidth;
    savedOverflow = document.body.style.overflow;
    savedPaddingRight = document.body.style.paddingRight;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) {
      document.body.style.paddingRight = `${scrollbar}px`;
    }
  }
  scrollLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLocks = Math.max(0, scrollLocks - 1);
    if (scrollLocks === 0) {
      document.body.style.overflow = savedOverflow;
      document.body.style.paddingRight = savedPaddingRight;
      savedOverflow = "";
      savedPaddingRight = "";
    }
  };
}

/** Bind Escape (and optional keys) while an overlay is open; always cleans up. */
export function onKeyWhileOpen(
  handler: (e: KeyboardEvent) => void,
): () => void {
  if (typeof document === "undefined") return () => {};
  document.addEventListener("keydown", handler);
  return () => document.removeEventListener("keydown", handler);
}
