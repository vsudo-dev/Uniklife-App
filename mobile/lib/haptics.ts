/**
 * Haptic feedback for delightful micro-interactions. Fires on iOS and Android
 * (expo-haptics uses each platform's native haptic engine — Android's modern
 * HapticFeedback, not the old buzzy vibrator). Skipped on web.
 */
import * as Haptics from "expo-haptics";

type Kind = "light" | "medium" | "success" | "warning" | "error" | "selection";

export function haptic(kind: Kind = "light") {
  if (process.env.EXPO_OS === "web") return;
  switch (kind) {
    case "light":
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      break;
    case "medium":
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      break;
    case "success":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      break;
    case "warning":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      break;
    case "error":
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      break;
    case "selection":
      void Haptics.selectionAsync();
      break;
  }
}
