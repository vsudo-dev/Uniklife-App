import { useRef } from "react";
import { StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import { Touchable } from "@/components/ui/press";
import { useTheme } from "@/providers/theme-provider";

export interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: () => void;
  length?: number;
  label?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  length = 6,
  label,
  autoFocus = true,
  disabled = false,
  style,
}: OtpCodeInputProps) {
  const { colors } = useTheme();
  const inputRef = useRef<TextInput>(null);

  return (
    <View style={style}>
      {label ? (
        <Text style={[styles.label, { color: colors.muted }]}>
          {label.toUpperCase()}
        </Text>
      ) : null}
      <Touchable
        style={styles.otpRow}
        onPress={() => inputRef.current?.focus()}
        disabled={disabled}
        accessibilityLabel={`Enter the ${length}-digit code`}
      >
        {Array.from({ length }, (_, index) => {
          const character = value[index] ?? "";
          const active = index === value.length;
          return (
            <View
              key={index}
              style={[
                styles.otpCell,
                {
                  borderColor: character || active ? colors.blue : colors.border,
                  backgroundColor: active ? colors.blueSoft : colors.inputBg,
                },
              ]}
            >
              <Text style={[styles.otpCharacter, { color: colors.text }]}>
                {character}
              </Text>
            </View>
          );
        })}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={(text) => {
            const digits = text.replace(/\D/g, "").slice(0, length);
            onChange(digits);
            if (digits.length === length && onComplete) {
              onComplete();
            }
          }}
          onSubmitEditing={() => {
            if (value.length === length && onComplete) {
              onComplete();
            }
          }}
          editable={!disabled}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={length}
          autoFocus={autoFocus}
          caretHidden
          style={styles.otpHidden}
        />
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 8,
    marginHorizontal: 2,
  },
  otpRow: {
    position: "relative",
    flexDirection: "row",
    gap: 8,
  },
  otpCell: {
    flex: 1,
    minWidth: 0,
    height: 54,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  otpCharacter: {
    fontSize: 22,
    fontWeight: "900",
  },
  /**
   * The real code input, stretched invisibly across the whole row.
   * Covering the row means a tap on any cell IS a tap on the input,
   * so the keyboard opens reliably on both iOS and Android.
   */
  otpHidden: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    // Android will not route touches to an input it measures as having no text height.
    fontSize: 24,
  },
});

export default OtpCodeInput;
