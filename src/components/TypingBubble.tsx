import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";

interface TypingBubbleProps {
  visible: boolean;
  isDark: boolean;
  label?: string | null;
}

export default function TypingBubble({
  visible,
  isDark,
  label,
}: TypingBubbleProps) {
  const [rendered, setRendered] = useState(visible);

  const containerOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const containerTranslateY = useRef(
    new Animated.Value(visible ? 0 : 8)
  ).current;

  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(containerTranslateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered) {
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 160,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(containerTranslateY, {
          toValue: 8,
          duration: 160,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [visible, rendered, containerOpacity, containerTranslateY]);

  useEffect(() => {
    if (!rendered) return;

    const createDotLoop = (value: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(value, {
            toValue: 1,
            duration: 300,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration: 320,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(Math.max(0, 360 - delay)),
        ])
      );

    const loop1 = createDotLoop(dot1, 0);
    const loop2 = createDotLoop(dot2, 140);
    const loop3 = createDotLoop(dot3, 280);

    loop1.start();
    loop2.start();
    loop3.start();

    return () => {
      loop1.stop();
      loop2.stop();
      loop3.stop();
      dot1.setValue(0);
      dot2.setValue(0);
      dot3.setValue(0);
    };
  }, [rendered, dot1, dot2, dot3]);

  if (!rendered) return null;

  const bubbleBg = isDark ? "#1C1730" : "#FFFFFF";
  const borderColor = isDark ? "#302844" : "#E8E2F0";
  const dotColor = isDark ? "#A78BFA" : "#7C3AED";
  const labelColor = isDark ? "#AAA3BB" : "#706B80";

  const renderDot = (anim: Animated.Value, key: string) => (
    <Animated.View
      key={key}
      style={{
        width: 7,
        height: 7,
        borderRadius: 999,
        backgroundColor: dotColor,
        opacity: anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0.35, 1],
        }),
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -4],
            }),
          },
          {
            scale: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.9, 1.15],
            }),
          },
        ],
      }}
    />
  );

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityLabel={label ? `${label} is typing` : "Typing"}
      style={{
        alignSelf: "flex-start",
        marginLeft: 12,
        marginBottom: 8,
        marginTop: 2,
        opacity: containerOpacity,
        transform: [{ translateY: containerTranslateY }],
      }}
    >
      <View
        className="flex-row items-center gap-2 rounded-2xl border px-3.5 py-2.5"
        style={{
          backgroundColor: bubbleBg,
          borderColor,
          borderBottomLeftRadius: 6,
          shadowColor: isDark ? "#000000" : "#7C3AED",
          shadowOpacity: isDark ? 0.25 : 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}
      >
        <View className="flex-row items-center gap-1.5">
          {renderDot(dot1, "dot-1")}
          {renderDot(dot2, "dot-2")}
          {renderDot(dot3, "dot-3")}
        </View>
        {label ? (
          <Text
            numberOfLines={1}
            className="text-[11px] font-medium"
            style={{ color: labelColor }}
          >
            {label}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}
