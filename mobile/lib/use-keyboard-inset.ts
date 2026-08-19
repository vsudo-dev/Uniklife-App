/**
 * How far a bottom sheet must lift so the keyboard does not sit on top of it.
 *
 * WHY THIS EXISTS AT ALL
 *
 * `app.json` sets `softwareKeyboardLayoutMode: "resize"`, which handles ordinary
 * screens: the window shrinks, the ScrollView reflows, the field stays visible.
 * A `Modal` does not get that. On Android a Modal is its own window, the resize
 * never reaches it, and `KeyboardAvoidingView` inside one measures a parent that
 * never changed height — so it computes an offset of zero and does nothing. The
 * result is the bug people actually report: you tap a field in a sheet, the
 * keyboard comes up, and the field you are typing into is behind it.
 *
 * Every sheet in the app was relying on that broken KeyboardAvoidingView (or on
 * nothing), so every one of them buried its own input. This hook is the fix that
 * was already proven in edit-post-sheet, lifted out so there is one copy.
 *
 * HOW TO USE IT
 *
 *   const kb = useKeyboardInset();
 *   <View style={[s.sheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : safeBottom }]}>
 *
 * `marginBottom` rather than `translateY`: the sheet is anchored to the bottom,
 * so shrinking the gap beneath it moves it up AND keeps its shadow and rounded
 * top edge where they belong. The bottom safe-area padding is dropped while the
 * keyboard is up, because the keyboard already covers the home indicator — and
 * paying for both leaves a visible dead band above the keys.
 *
 * iOS uses the *Will* events so the lift runs with the keyboard rather than a
 * frame behind it; Android only ever fires the *Did* pair.
 */
import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvt, (e) =>
      setInset(e.endCoordinates?.height ?? 0),
    );
    const onHide = Keyboard.addListener(hideEvt, () => setInset(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  return inset;
}
