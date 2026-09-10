import { forwardRef, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { AppIcon, Eye, EyeOff } from "@/components/ui/app-icon";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Props = TextInputProps & {
  label: string;
  isPassword?: boolean;
  icon?: string;
  /** Optional: parent scrolls this field into view (once, no spam). */
  onFocusField?: () => void;
};

export const AuthField = forwardRef<TextInput, Props>(function AuthField(
  { label, isPassword, icon, style, onFocusField, ...rest },
  forwardedRef,
) {
  const { colors, isDark } = useTheme();
  const styles = useStyles();

  const inputRef = useRef<TextInput>(null);
  // Merge the internal ref (used to re-focus on show/hide) with the parent's
  // forwarded ref, so a previous field can focus() this one on "Next".
  const setInputRef = (node: TextInput | null) => {
    inputRef.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };
  const [focused, setFocused] = useState(false);
  const [show, setShow] = useState(false);
  const secure = !!isPassword && !show;
  const focusScale = useSharedValue(1);
  const boxMotion = useAnimatedStyle(() => ({
    transform: [{ scale: focusScale.value }],
  }));
  const leadingIcon = icon ?? (isPassword ? "lock-closed-outline" : "mail-outline");

  function toggleShow() {
    // Keep keyboard open when flipping secureTextEntry (avoids open/close glitch)
    setShow((v) => !v);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
      </View>

      <Animated.View style={[styles.box, focused && styles.boxFocus, boxMotion]}>
        <AppIcon
          name={leadingIcon}
          size={18}
          color={focused ? colors.blue : colors.muted}
          strokeWidth={2}
          style={styles.leadingIcon}
        />
        <TextInput
          ref={setInputRef}
          {...rest}
          secureTextEntry={secure}
          style={[styles.input, style]}
          placeholderTextColor={colors.muted}
          keyboardAppearance={isDark ? "dark" : "light"}
          onFocus={(e) => {
            setFocused(true);
            focusScale.value = withSpring(1.008, {
              damping: 22,
              stiffness: 300,
              mass: 0.55,
            });
            onFocusField?.();
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            focusScale.value = withSpring(1, {
              damping: 22,
              stiffness: 300,
              mass: 0.55,
            });
            rest.onBlur?.(e);
          }}
          underlineColorAndroid="transparent"
          // Stable autofill props — don't flip textContentType on show (causes keyboard glitch)
          {...(isPassword
            ? {
                textContentType: "password" as const,
                autoComplete: "password" as const,
                passwordRules: undefined,
              }
            : {})}
        />
        {isPassword ? (
          <Touchable
            onPress={toggleShow}
            hitSlop={10}
            style={styles.eye}
            accessibilityLabel={show ? "Hide password" : "Show password"}
          >
            {show ? (
              <EyeOff size={22} color={colors.blue} strokeWidth={2} />
            ) : (
              <Eye size={22} color={colors.muted} strokeWidth={2} />
            )}
          </Touchable>
        ) : null}
      </Animated.View>
    </View>
  );
});

const useStyles = createThemedStyles((colors) => ({
  wrap: { marginBottom: 14 },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  box: {
    minHeight: 54,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  boxFocus: {
    borderColor: colors.blue,
    backgroundColor: colors.surface,
  },
  leadingIcon: { marginRight: 8 },
  input: {
    flex: 1,
    minHeight: 52,
    paddingVertical: process.env.EXPO_OS === "ios" ? 14 : 10,
    paddingHorizontal: 0,
    margin: 0,
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: process.env.EXPO_OS === "android" ? "sans-serif" : undefined,
    fontWeight: process.env.EXPO_OS === "android" ? "normal" : "500",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  eye: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
}));
