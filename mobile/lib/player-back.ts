/**
 * Hardware-back interceptors for overlays drawn INSIDE the lesson player
 * (settings panel). They are plain Views, not Modals, so nothing routes the
 * Android back button to them: inline, BackHandler would pop the screen; in
 * full screen the player sits in a <Modal>, whose onRequestClose swallows back
 * before any BackHandler listener runs. Both paths ask here first.
 */
const stack: (() => void)[] = [];

/** Register a closer; returns the unregister function. Newest wins. */
export function pushPlayerBack(close: () => void): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Close the top overlay if there is one. True when back was consumed. */
export function consumePlayerBack(): boolean {
  const close = stack[stack.length - 1];
  if (!close) return false;
  close();
  return true;
}
