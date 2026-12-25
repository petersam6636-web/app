
import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
} from "react-native";

interface LoadingProps {
  label?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export default function Loading({
  label = "Loading...",
  className = "",
  style,
}: LoadingProps) {
  const animations = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    const loops = animations.map((animation, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(animation, {
            toValue: 1,
            duration: 450,
            delay: index * 120,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(animation, {
            toValue: 0,
            duration: 450,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      )
    );

    loops.forEach((loop) => loop.start());

    return () => {
      loops.forEach((loop) => loop.stop());
    };
  }, [animations]);

  const heights = [28, 16, 36];

  return (
    <View
      className={`flex-1 w-full items-center justify-center gap-3 ${className}`}
      style={style}
    >
      <View className="h-9 flex-row items-end gap-1.5">
        {animations.map((animation, index) => (
          <Animated.View
            key={index}
            className="w-2 rounded-full bg-[#706B80] dark:bg-[#AAA3BB]"
            style={{
              height: animation.interpolate({
                inputRange: [0, 1],
                outputRange: [heights[index] * 0.45, heights[index]],
              }),
            }}
          />
        ))}
      </View>

      <Text className="text-sm text-[#706B80] dark:text-[#AAA3BB]">
        {label}
      </Text>
    </View>
  );
}
