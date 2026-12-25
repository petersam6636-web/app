
import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  Animated,
  Easing,
} from "react-native";

type LoadingBarsProps = {
  label?: string;
};

export default function LoadingBars({
  label = "Loading...",
}: LoadingBarsProps) {
  const animations = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    const loops = animations.map((animation, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 150),
          Animated.timing(animation, {
            toValue: 1,
            duration: 400,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(animation, {
            toValue: 0,
            duration: 400,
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

  const heights = [8, 12, 16];

  return (
    <View
      className="flex-row items-center gap-2"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      <View className="h-4 flex-row items-center gap-0.5">
        {animations.map((animation, index) => (
          <Animated.View
            key={index}
            className="w-1 rounded-full bg-violet-600 dark:bg-violet-400"
            style={{
              height: animation.interpolate({
                inputRange: [0, 1],
                outputRange: [heights[index] * 0.5, heights[index]],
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
