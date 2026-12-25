
import React, { useEffect, useRef } from "react";

import {
  View,
  Text,
  Pressable,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";

import { Clock3, ShieldCheck } from "lucide-react-native";

// ============================================
// CONSTANTS
// ============================================

const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
const ROW_HEIGHT = 40;
const WHEEL_HEIGHT = 160;

// ============================================
// TYPES
// ============================================

type ExpireSelectorProps = {
  valueMinutes: number;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  isDark: boolean;
};

type WheelColumnProps = {
  label: string;
  value: number;
  max: number;
  isDark: boolean;
  disabled: boolean;
  onChange: (value: number) => void;
};

// ============================================
// WHEEL COLUMN
// ============================================

function WheelColumn({
  label,
  value,
  max,
  isDark,
  disabled,
  onChange,
}: WheelColumnProps) {
  const wheelRef = useRef<ScrollView>(null);

  const isInitialRender = useRef(true);

  // ============================================
  // SCROLL TO SELECTED VALUE
  // ============================================

  useEffect(() => {
    const timer = setTimeout(() => {
      wheelRef.current?.scrollTo({
        y: value * ROW_HEIGHT,
        animated: !isInitialRender.current,
      });

      isInitialRender.current = false;
    }, 50);

    return () => clearTimeout(timer);
  }, [value]);

  // ============================================
  // UPDATE FROM SCROLL
  // ============================================

  const updateFromScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>
  ) => {
    if (disabled) return;

    const scrollTop = event.nativeEvent.contentOffset.y;

    const nextValue = Math.min(
      max,
      Math.max(0, Math.round(scrollTop / ROW_HEIGHT))
    );

    if (nextValue !== value) {
      onChange(nextValue);
    }
  };

  // ============================================
  // UI
  // ============================================

  return (
    <View className="min-w-0 flex-1 items-center">

      {/* LABEL */}

      <Text
        className="mb-2 text-[10px] font-bold uppercase"
        style={{
          color: isDark ? "#AAA3BB" : "#706B80",
          letterSpacing: 2,
        }}
      >
        {label}
      </Text>

      {/* WHEEL */}

      <View className="relative w-full">

        <ScrollView
          ref={wheelRef}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          snapToInterval={ROW_HEIGHT}
          decelerationRate="fast"
          scrollEnabled={!disabled}
          onMomentumScrollEnd={updateFromScroll}
          onScrollEndDrag={updateFromScroll}
          getItemLayout={(_, index) => ({
            length: ROW_HEIGHT,
            offset: ROW_HEIGHT * index,
            index,
          })}
          className="w-full rounded-2xl border"
          style={{
            height: WHEEL_HEIGHT,
            borderColor: isDark ? "#302844" : "#E8E2F0",
            backgroundColor: isDark ? "#090714" : "#F8F7FC",
          }}
          contentContainerStyle={{
            paddingVertical: (WHEEL_HEIGHT - ROW_HEIGHT) / 2,
          }}
        >
          {Array.from({ length: max + 1 }, (_, option) => {
            const selected = value === option;

            return (
              <Pressable
                key={option}
                disabled={disabled}
                onPress={() => onChange(option)}
                className="w-full items-center justify-center"
                style={{
                  height: ROW_HEIGHT,
                  backgroundColor: selected
                    ? isDark
                      ? "rgba(48,40,68,0.7)"
                      : "#F1EDFA"
                    : "transparent",
                }}
              >
                <Text
                  className="text-lg font-semibold"
                  style={{
                    color: selected
                      ? isDark
                        ? "#F5F3FF"
                        : "#4C1D95"
                      : isDark
                        ? "#706B80"
                        : "#AAA3BB",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {String(option).padStart(2, "0")}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* SELECTED VALUE INDICATOR */}

        <View
          pointerEvents="none"
          className="absolute left-1 right-1 top-1/2 h-10 -translate-y-1/2 rounded-xl border"
          style={{
            borderColor: "rgba(167,139,250,0.4)",
          }}
        />

      </View>
    </View>
  );
}

// ============================================
// FORMAT DURATION
// ============================================

function formatDuration(totalMinutes: number) {
  const days = Math.floor(totalMinutes / 1440);

  const hours = Math.floor(
    (totalMinutes % 1440) / 60
  );

  const minutes = totalMinutes % 60;

  const parts: string[] = [];

  if (days > 0) {
    parts.push(
      `${days} ${days === 1 ? "day" : "days"}`
    );
  }

  if (hours > 0) {
    parts.push(
      `${hours} ${hours === 1 ? "hour" : "hours"}`
    );
  }

  if (minutes > 0) {
    parts.push(
      `${minutes} ${minutes === 1 ? "minute" : "minutes"}`
    );
  }

  return parts.join(", ");
}

// ============================================
// EXPIRE SELECTOR
// ============================================

export default function ExpireSelector({
  valueMinutes,
  onChange,
  disabled = false,
  isDark,
}: ExpireSelectorProps) {

  // ============================================
  // SAFE VALUE
  // ============================================

  const safeValue = Math.min(
    MAX_MINUTES,
    Math.max(MIN_MINUTES, valueMinutes)
  );

  const days = Math.floor(safeValue / 1440);

  const hours = Math.floor(
    (safeValue % 1440) / 60
  );

  const minutes = safeValue % 60;

  // ============================================
  // COLORS
  // ============================================

  const colors = {
    background: isDark ? "#151225" : "#FFFFFF",
    secondary: isDark ? "#090714" : "#F8F7FC",
    text: isDark ? "#F5F3FF" : "#191329",
    muted: isDark ? "#AAA3BB" : "#706B80",
    accent: isDark ? "#C4B5FD" : "#7C3AED",
    border: isDark ? "#302844" : "#E8E2F0",
    previewBorder: isDark ? "#302844" : "#DDD6FE",
  };

  // ============================================
  // UPDATE DURATION
  // ============================================

  const updateDuration = (
    unit: "days" | "hours" | "minutes",
    nextValue: number
  ) => {
    if (disabled) return;

    const nextDays =
      unit === "days" ? nextValue : days;

    const nextHours =
      unit === "hours" ? nextValue : hours;

    const nextMinutes =
      unit === "minutes" ? nextValue : minutes;

    const total =
      nextDays * 1440 +
      nextHours * 60 +
      nextMinutes;

    onChange(
      Math.min(
        MAX_MINUTES,
        Math.max(MIN_MINUTES, total)
      )
    );
  };

  // ============================================
  // UI
  // ============================================

  return (
    <View
      accessibilityLabel="Status expiration"
      className="w-full rounded-3xl border p-4"
      style={{
        backgroundColor: colors.background,
        borderColor: colors.border,
        opacity: disabled ? 0.6 : 1,
      }}
    >

      {/* =====================================
          HEADER
      ====================================== */}

      <View className="mb-5 flex-row items-center gap-3">

        {/* CLOCK ICON */}

        <View
          className="h-10 w-10 items-center justify-center rounded-2xl"
          style={{
            backgroundColor: isDark
              ? "#201A35"
              : "#F1EDFA",
          }}
        >
          <Clock3
            size={20}
            color={colors.accent}
          />
        </View>

        {/* TITLE */}

        <View className="min-w-0 flex-1">
          <Text
            className="text-sm font-bold"
            style={{ color: colors.text }}
          >
            Choose expiry
          </Text>

          <Text
            className="text-xs"
            style={{ color: colors.muted }}
          >
            Scroll each wheel to set how long it stays visible.
          </Text>
        </View>

        {/* SHIELD ICON */}

        <ShieldCheck
          size={20}
          color={colors.accent}
        />

      </View>

      {/* =====================================
          TIME WHEELS
      ====================================== */}

      <View className="flex-row gap-2">

        {/* DAYS */}

        <WheelColumn
          label="Days"
          value={days}
          max={7}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) =>
            updateDuration("days", value)
          }
        />

        {/* HOURS */}

        <WheelColumn
          label="Hours"
          value={hours}
          max={23}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) =>
            updateDuration("hours", value)
          }
        />

        {/* MINUTES */}

        <WheelColumn
          label="Minutes"
          value={minutes}
          max={59}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) =>
            updateDuration("minutes", value)
          }
        />

      </View>

      {/* =====================================
          DURATION PREVIEW
      ====================================== */}

      <View
        className="mt-5 rounded-2xl border p-4"
        style={{
          backgroundColor: colors.secondary,
          borderColor: colors.previewBorder,
        }}
      >
        <Text
          className="text-[10px] font-bold uppercase"
          style={{
            color: colors.accent,
            letterSpacing: 2,
          }}
        >
          Expires in
        </Text>

        <Text
          className="mt-1 text-lg font-bold"
          style={{ color: colors.text }}
        >
          {formatDuration(safeValue)}
        </Text>

        <Text
          className="mt-1 text-xs"
          style={{ color: colors.muted }}
        >
          Countdown begins when you share the status.
        </Text>
      </View>

      {/* =====================================
          MINIMUM AND MAXIMUM
      ====================================== */}

      <Text
        className="mt-4 text-[11px]"
        style={{ color: colors.muted }}
      >
        Minimum: 5 minutes. Maximum: 7 days.
      </Text>

    </View>
  );
}
