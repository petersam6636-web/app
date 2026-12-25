
import React from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";

import {
  ArrowLeft,
  ArrowUpRight,
  Plus,
  Sparkles,
} from "lucide-react-native";

export type StatusAttachment = {
  kind: "media" | "music" | "style";
  bucket?: string;
  path?: string;
  name?: string;
  type?: string;
  size?: number;
  background?: string;
  signedUrl?: string;
};

export type StatusItem = {
  id: string;
  user_id: string;
  attachments: StatusAttachment[];
  content: string | null;
  created_at: string;
  expire_at: string;
};

export type StatusGroup = {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  statuses: StatusItem[];
  hasUnseen: boolean;
};

export type StatusPerson = {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
};

type StatusHomeProps = {
  currentUser: StatusPerson;
  groups: StatusGroup[];
  loading: boolean;
  isDark: boolean;
  onBack?: () => void;
  onAddStatus: () => void;
  onOpenStatus: (userId: string) => void;
  onRefresh: () => void;
};

function getInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "U";
}

function relativeTime(dateString: string) {
  const difference = Math.max(
    0,
    Date.now() - new Date(dateString).getTime()
  );

  const minutes = Math.floor(difference / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return "Yesterday";

  return `${days}d ago`;
}

function getLatestStatus(group: StatusGroup) {
  return group.statuses[group.statuses.length - 1];
}

function Avatar({
  name,
  image,
  isDark,
  size = "normal",
}: {
  name: string;
  image: string | null;
  isDark: boolean;
  size?: "normal" | "large";
}) {
  const dimension = size === "large" ? 76 : 58;

  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-full ${
        isDark ? "bg-[#302448]" : "bg-[#DDD6FE]"
      }`}
      style={{
        width: dimension,
        height: dimension,
      }}
    >
      {image ? (
        <Image
          source={{ uri: image }}
          accessibilityLabel={name}
          resizeMode="cover"
          className="h-full w-full"
        />
      ) : (
        <Text
          className={`text-lg font-bold ${
            isDark ? "text-white" : "text-[#4C1D95]"
          }`}
        >
          {getInitial(name)}
        </Text>
      )}
    </View>
  );
}

function StatusHome({
  currentUser,
  groups,
  loading,
  isDark,
  onBack,
  onAddStatus,
  onOpenStatus,
  onRefresh,
}: StatusHomeProps) {
  const ownGroup = groups.find(
    (group) => group.user_id === currentUser.user_id
  );

  const ownHasStatus = Boolean(ownGroup?.statuses.length);

  const members = groups
    .filter(
      (group) =>
        group.user_id !== currentUser.user_id &&
        group.statuses.length > 0
    )
    .sort((a, b) => {
      const first = getLatestStatus(a);
      const second = getLatestStatus(b);

      return (
        new Date(second.created_at).getTime() -
        new Date(first.created_at).getTime()
      );
    });

  const colors = {
    background: isDark ? "#090714" : "#F8F7FC",
    card: isDark ? "#151225" : "#FFFFFF",
    border: isDark ? "#302844" : "#E8E2F0",
    heading: isDark ? "#FFFFFF" : "#191329",
    text: isDark ? "#AAA3BB" : "#706B80",
    muted: isDark ? "#77718B" : "#706B80",
    purple: "#7C3AED",
    lightPurple: "#A78BFA",
  };

  return (
    <View
      className="flex-1"
      style={{ backgroundColor: colors.background }}
    >
      {/* Header */}
      <View
        className="flex-row items-center gap-4 border-b px-4 py-4"
        style={{
          backgroundColor: colors.background,
          borderColor: colors.border,
          minHeight: 76,
        }}
      >
        {onBack && (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back to conversations"
            className="h-10 w-10 items-center justify-center rounded-xl"
            style={{
              backgroundColor: isDark ? "#FFFFFF08" : "#F1EDFA",
            }}
          >
            <ArrowLeft
              size={19}
              color={isDark ? "#CBD5E1" : "#7C3AED"}
            />
          </Pressable>
        )}

        <View className="flex-1">
          <Text
            className="text-lg font-bold"
            style={{ color: colors.heading }}
          >
            Status
          </Text>

          <Text
            className="mt-0.5 text-xs"
            style={{ color: colors.muted }}
          >
            Share moments. Stay connected.
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 24,
          paddingBottom: 40,
        }}
      >
        {/* Your own status */}
        <View
          className="mb-8 overflow-hidden rounded-[28px] border p-5"
          style={{
            backgroundColor: isDark ? "#151225" : "#FFFFFF",
            borderColor: colors.border,
          }}
        >
          <View className="gap-5">
            <View className="flex-row items-center gap-4">
              {/* Own avatar */}
              <Pressable
                onPress={() =>
                  ownHasStatus
                    ? onOpenStatus(currentUser.user_id)
                    : onAddStatus()
                }
                accessibilityRole="button"
                accessibilityLabel={
                  ownHasStatus
                    ? "Open your status"
                    : "Add your first status"
                }
                className="relative rounded-full border-[3px] p-[3px]"
                style={{
                  borderColor: ownHasStatus
                    ? "#A78BFA"
                    : isDark
                      ? "#7C3AED"
                      : "#C4B5FD",
                }}
              >
                <Avatar
                  name={currentUser.full_name}
                  image={currentUser.avatar_url}
                  isDark={isDark}
                  size="large"
                />

                {!ownHasStatus && (
                  <View
                    className="absolute bottom-0 right-0 h-7 w-7 items-center justify-center rounded-full border-[3px]"
                    style={{
                      backgroundColor: "#7C3AED",
                      borderColor: colors.card,
                    }}
                  >
                    <Plus size={16} color="#FFFFFF" strokeWidth={3} />
                  </View>
                )}
              </Pressable>

              {/* Own status information */}
              <View className="min-w-0 flex-1">
                <Text
                  className="text-[10px] font-bold uppercase tracking-[2px]"
                  style={{ color: colors.lightPurple }}
                >
                  Your status
                </Text>

                <Text
                  numberOfLines={1}
                  className="mt-1 text-lg font-bold"
                  style={{ color: colors.heading }}
                >
                  {currentUser.full_name}
                </Text>

                <Text
                  className="mt-1 text-xs"
                  style={{ color: colors.text }}
                >
                  {ownHasStatus
                    ? `${ownGroup?.statuses.length ?? 0} active updates`
                    : "Share your first moment"}
                </Text>
              </View>
            </View>

            {/* Add status button */}
            <Pressable
              onPress={onAddStatus}
              accessibilityRole="button"
              className="min-h-12 flex-row items-center justify-center gap-2 rounded-2xl px-5 py-3 active:opacity-80"
              style={{ backgroundColor: "#7C3AED" }}
            >
              <Plus size={18} color="#FFFFFF" />

              <Text className="text-sm font-bold text-white">
                Add status
              </Text>
            </Pressable>
          </View>

          <View
            className="mt-5 border-t pt-4"
            style={{ borderColor: colors.border }}
          >
            <Text
              className="text-xs leading-5"
              style={{ color: colors.text }}
            >
              Add photos, videos or a text update. Choose how
              long your moment stays available.
            </Text>
          </View>
        </View>

        {/* Members heading */}
        <View className="mb-4 flex-row items-center justify-between">
          <View className="flex-1">
            <Text
              className="text-lg font-bold"
              style={{ color: colors.heading }}
            >
              Recent updates
            </Text>

            <Text
              className="mt-1 text-xs"
              style={{ color: colors.text }}
            >
              Status updates from your linked members
            </Text>
          </View>

          <View
            className="rounded-full border px-3 py-1.5"
            style={{
              borderColor: colors.border,
              backgroundColor: isDark ? "#FFFFFF08" : "#FFFFFF",
            }}
          >
            <Text
              className="text-[11px] font-semibold"
              style={{ color: colors.text }}
            >
              {members.length}{" "}
              {members.length === 1 ? "person" : "people"}
            </Text>
          </View>
        </View>

        {/* Loading skeletons */}
        {loading && groups.length === 0 ? (
          <View className="flex-row flex-wrap gap-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <View
                key={index}
                className="h-36 rounded-3xl border"
                style={{
                  width: "48%",
                  backgroundColor: isDark ? "#FFFFFF08" : "#FFFFFF",
                  borderColor: colors.border,
                }}
              >
                <ActivityIndicator
                  color="#7C3AED"
                  className="mt-12"
                />
              </View>
            ))}
          </View>
        ) : members.length === 0 ? (
          /* Empty state */
          <View
            className="items-center rounded-[28px] border border-dashed px-5 py-12"
            style={{
              borderColor: isDark ? "#302844" : "#D8CDEA",
              backgroundColor: isDark ? "#FFFFFF04" : "#FFFFFF",
            }}
          >
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-[#7C3AED]/10">
              <Sparkles size={25} color="#7C3AED" />
            </View>

            <Text
              className="mt-4 text-base font-bold"
              style={{ color: colors.heading }}
            >
              No updates yet
            </Text>

            <Text
              className="mx-auto mt-2 text-center text-sm leading-6"
              style={{ color: colors.text }}
            >
              When your linked members share new moments,
              their updates will appear here.
            </Text>

            <Pressable
              onPress={onRefresh}
              accessibilityRole="button"
              className="mt-5 flex-row items-center gap-2 py-2 active:opacity-60"
            >
              <Text
                className="text-sm font-semibold"
                style={{ color: colors.lightPurple }}
              >
                Check again
              </Text>

              <ArrowUpRight size={15} color={colors.lightPurple} />
            </Pressable>
          </View>
        ) : (
          /* Members grid */
          <View className="flex-row flex-wrap gap-3">
            {members.map((group) => {
              const latest = getLatestStatus(group);

              return (
                <Pressable
                  key={group.user_id}
                  onPress={() => onOpenStatus(group.user_id)}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${group.full_name}'s status`}
                  className="min-h-[190px] flex-col justify-between overflow-hidden rounded-[26px] border p-4 active:opacity-80"
                  style={{
                    width: "48%",
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  }}
                >
                  {/* Avatar and unseen indicator */}
                  <View className="w-full flex-row items-start justify-between">
                    <View
                      className="rounded-full border-[2px] p-[3px]"
                      style={{
                        borderColor: group.hasUnseen
                          ? "#A78BFA"
                          : isDark
                            ? "#55466F"
                            : "#D8CDEA",
                      }}
                    >
                      <Avatar
                        name={group.full_name}
                        image={group.avatar_url}
                        isDark={isDark}
                      />
                    </View>

                    <View
                      className="mt-1 h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: group.hasUnseen
                          ? "#A78BFA"
                          : isDark
                            ? "#475569"
                            : "#D8CDEA",
                      }}
                    />
                  </View>

                  {/* Member information */}
                  <View className="w-full">
                    <Text
                      numberOfLines={1}
                      className="text-sm font-bold"
                      style={{ color: colors.heading }}
                    >
                      {group.full_name}
                    </Text>

                    <View className="mt-1 flex-row items-center justify-between gap-2">
                      <Text
                        className="text-[11px]"
                        style={{ color: colors.muted }}
                      >
                        {relativeTime(latest.created_at)}
                      </Text>

                      <Text
                        className="text-[10px]"
                        style={{ color: colors.muted }}
                      >
                        {group.statuses.length} updates
                      </Text>
                    </View>

                    {/* Status progress indicator */}
                    <View
                      className="mt-4 h-1 overflow-hidden rounded-full"
                      style={{
                        backgroundColor: isDark ? "#FFFFFF10" : "#F1EDFA",
                      }}
                    >
                      <View
                        className="h-full rounded-full"
                        style={{
                          width: group.hasUnseen ? "100%" : "33%",
                          backgroundColor: group.hasUnseen
                            ? "#7C3AED"
                            : isDark
                              ? "#475569"
                              : "#C4B5FD",
                        }}
                      />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Bottom information */}
        <View
          className="mt-8 flex-row items-center gap-3 rounded-2xl border p-4"
          style={{
            backgroundColor: isDark ? "#FFFFFF05" : "#FFFFFF",
            borderColor: colors.border,
          }}
        >
          <View className="h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10">
            <Sparkles size={16} color="#7C3AED" />
          </View>

          <Text
            className="flex-1 text-xs leading-5"
            style={{ color: colors.text }}
          >
            Your active status updates are grouped together.
            Each update keeps its own expiration time.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

export default StatusHome;
