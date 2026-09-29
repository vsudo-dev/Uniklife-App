/**
 * A sheet layer drawn inside the app's own root view, above the tab bar.
 *
 * React Native's <Modal> opens a separate Android window, and on current
 * Android builds that window stops above the navigation area even with
 * navigationBarTranslucent — so a bottom sheet ended a bar short and the
 * floating tab bar showed, undimmed, underneath it. The root view is
 * edge-to-edge, so anything drawn here reaches the real bottom of the screen.
 *
 * Usage mirrors <Modal visible onRequestClose>. The host must sit inside the
 * providers its content reads (theme, session), just around the navigator.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import { BackHandler, StyleSheet, View } from "react-native";

type Setter = (id: string, node: ReactNode | null) => void;
const OverlayCtx = createContext<Setter | null>(null);

export function RootOverlayHost({ children }: { children: ReactNode }) {
  const [nodes, setNodes] = useState<Record<string, ReactNode>>({});
  const set = useCallback<Setter>((id, node) => {
    setNodes((prev) => {
      if (node == null) {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: node };
    });
  }, []);
  return (
    <OverlayCtx.Provider value={set}>
      {children}
      {Object.entries(nodes).map(([id, node]) => (
        <View key={id} style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {node}
        </View>
      ))}
    </OverlayCtx.Provider>
  );
}

export function RootOverlay({
  visible,
  onRequestClose,
  children,
}: {
  visible: boolean;
  onRequestClose: () => void;
  children: ReactNode;
}) {
  const set = useContext(OverlayCtx);
  const id = useId();

  // Re-publish on every render so the sheet's content stays live.
  useEffect(() => {
    set?.(id, visible ? children : null);
  });
  useEffect(() => () => set?.(id, null), [set, id]);

  // <Modal onRequestClose> handled the Android back button; keep that.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onRequestClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onRequestClose]);

  return null;
}
