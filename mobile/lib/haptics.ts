/**
 * Haptic feedback — per the expo-native-ui skill, fire conditionally on iOS
 * (Android system vibration is heavy-handed for chat micro-interactions).
 */
import * as Haptics from "expo-haptics";

type Kind = "light" | "medium" | "success" | "warning" | "error" | "selection";

export function haptic(kind: Kind = "light") {
  if (process.env.EXPO_OS !== "ios") return;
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
