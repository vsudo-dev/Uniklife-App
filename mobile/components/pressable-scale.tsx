import { Pressable, type PressableProps } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import type { ReactNode } from "react";
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function PressableScale({ children, style, ...props }: PressableProps & { children: ReactNode }) { const scale = useSharedValue(1); const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] })); return <AnimatedPressable {...props} style={[style, animated]} onPressIn={(e) => { scale.value = withSpring(.96); props.onPressIn?.(e); }} onPressOut={(e) => { scale.value = withSpring(1); props.onPressOut?.(e); }}>{children}</AnimatedPressable>; }
