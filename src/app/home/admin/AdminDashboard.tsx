import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import Svg, { Circle } from "react-native-svg";

import { useRouter } from "expo-router";

import {
  ArrowLeft,
  Activity,
  BellRing,
  CheckCheck,
  LogOut,
  Megaphone,
  Moon,
  Settings,
  Sun,
  Trash2,
  UsersRound,
  Wifi,
  WifiOff,
  X,
} from "lucide-react-native";

import ChatInput, {
  type ChatInputPayload,
} from "@/components/ChatInput";

import { playSentSound } from "@/components/playSound";

import BottomNavigation, {
  type BottomNavigationTab,
} from "@/components/BottomNavigation";

import { supabase } from "@/lib/supabase";

import {
  deleteAdminAnnouncements,
  getAdminDashboardSnapshot,
  publishAdminAnnouncement,
  type AdminAnnouncement,
  type AdminDashboardSnapshot,
} from "@/lib/admin-message-service";

import {
  getThemeSnapshot,
  setAppTheme,
  subscribeToTheme,
} from "@/lib/theme";

import type { ChatTheme } from "../chat.types";

type OptimisticAnnouncement = AdminAnnouncement;

interface AdminDashboardProps {
  authenticatedUserId: string;
  adminName: string;
  adminEmail: string | null;
  initialSnapshot: AdminDashboardSnapshot;
  initialTheme: ChatTheme;
}

function formatAnnouncementDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function MetricRing({
  percentage,
  isDark,
}: {
  percentage: number;
  isDark: boolean;
}) {
  const size = 76;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const safePercentage = Math.max(
    0,
    Math.min(100, percentage)
  );

  const strokeDashoffset =
    circumference - (safePercentage / 100) * circumference;

  return (
    <View
      className="items-center justify-center"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={isDark ? "#302844" : "#E8E2F0"}
          strokeWidth={strokeWidth}
          fill="none"
        />

        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#10B981"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
          fill="none"
        />
      </Svg>

      <View className="absolute inset-0 items-center justify-center">
        <Text className="text-xs font-bold text-[#191329] dark:text-[#F5F3FF]">
          {safePercentage}%
        </Text>
      </View>
    </View>
  );
}

function StatCard({
  label,
  value,
  percentage,
  detail,
  Icon,
  color,
  isDark,
}: {
  label: string;
  value: number;
  percentage: number;
  detail: string;
  Icon: any;
  color: string;
  isDark: boolean;
}) {
  return (
    <View
      className={`min-h-[180px] flex-1 rounded-2xl border p-4 ${
        isDark
          ? "border-[#302844] bg-[#151225]"
          : "border-[#E8E2F0] bg-white"
      }`}
      style={{ minWidth: "47%" }}
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-sm font-medium text-[#706B80] dark:text-[#AAA3BB]">
            {label}
          </Text>

          <Text className="mt-3 text-3xl font-bold text-[#191329] dark:text-[#F5F3FF]">
            {value.toLocaleString()}
          </Text>

          <Text className="mt-2 text-xs font-semibold text-[#706B80] dark:text-[#AAA3BB]">
            {percentage}% of 100%
          </Text>

          <Text className="mt-3 text-xs text-[#706B80] dark:text-[#AAA3BB]">
            {detail}
          </Text>
        </View>

        <View className="items-center gap-2">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-[#F1EDFA] dark:bg-[#201A35]">
            <Icon size={18} color={color} />
          </View>

          <MetricRing percentage={percentage} isDark={isDark} />
        </View>
      </View>
    </View>
  );
}

export default function AdminDashboard({
  authenticatedUserId,
  adminName,
  adminEmail,
  initialSnapshot,
  initialTheme,
}: AdminDashboardProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] =
    useState<BottomNavigationTab>("home");

  const [returnTab, setReturnTab] =
    useState<"home" | "settings">("home");

  const [theme, setTheme] = useState<ChatTheme>(initialTheme);

  const [snapshot, setSnapshot] =
    useState<AdminDashboardSnapshot>(initialSnapshot);

  const [dashboardError, setDashboardError] =
    useState<string | null>(null);

  const [announcementError, setAnnouncementError] =
    useState<string | null>(null);

  const [optimisticAnnouncements, setOptimisticAnnouncements] =
    useState<OptimisticAnnouncement[]>([]);

  const [hiddenAnnouncementIds, setHiddenAnnouncementIds] =
    useState<string[]>([]);

  const [isPublishing, setIsPublishing] = useState(false);

  const [isSelectingAnnouncements, setIsSelectingAnnouncements] =
    useState(false);

  const [selectedAnnouncementIds, setSelectedAnnouncementIds] =
    useState<string[]>([]);

  const [isDeletingAnnouncements, setIsDeletingAnnouncements] =
    useState(false);

  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] =
    useState(false);

  const [isSigningOut, setIsSigningOut] = useState(false);

  const [signOutError, setSignOutError] =
    useState<string | null>(null);

  const [announcementActionId, setAnnouncementActionId] =
    useState<string | null>(null);

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  // --------------------------------------------------
  // REFRESH DASHBOARD
  // --------------------------------------------------

  const refreshDashboard = useCallback(async () => {
    try {
      const nextSnapshot =
        await getAdminDashboardSnapshot(authenticatedUserId);

      setSnapshot(nextSnapshot);
      setDashboardError(null);
    } catch (error) {
      console.error(
        "Could not load the admin dashboard:",
        error
      );

      setDashboardError(errorText(error));
    }
  }, [authenticatedUserId]);

  // --------------------------------------------------
  // THEME
  // --------------------------------------------------

  useEffect(() => {
    const syncTheme = () => {
      setTheme(getThemeSnapshot());
    };

    syncTheme();

    return subscribeToTheme(syncTheme);
  }, []);

  // --------------------------------------------------
  // SUPABASE REALTIME
  // --------------------------------------------------

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
      }

      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void refreshDashboard();
      }, 180);
    };

    const channel = supabase
      .channel(`admin-dashboard:${authenticatedUserId}`)

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        scheduleRefresh
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_presence",
        },
        scheduleRefresh
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_groups",
        },
        scheduleRefresh
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_groups",
        },
        scheduleRefresh
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "admin_message",
        },
        scheduleRefresh
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "admin_message_users",
        },
        scheduleRefresh
      )

      .subscribe();

    return () => {
      if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
      }

      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, refreshDashboard]);

  // --------------------------------------------------
  // PUBLISH ANNOUNCEMENT
  // --------------------------------------------------

  const handlePublish = async (payload: ChatInputPayload) => {
    setAnnouncementError(null);
    setIsPublishing(true);

    const optimisticAnnouncement: OptimisticAnnouncement = {
      id: `pending-${Date.now()}`,

      content: payload.content.trim()
        ? payload.content
        : null,

      attachments: payload.attachments.map((file, index) => ({
        path: `pending/${index}/${file.name}`,
        name: file.name,
        content_type:
          file.type || "application/octet-stream",
        size: file.size ?? 0,
        url: file.uri,
      })),

      alignment: payload.text_alignment ?? "left",
      bold: payload.text_bold ?? false,
      italic: payload.text_italic ?? false,
      text_runs: payload.text_runs,
      created_at: new Date().toISOString(),
    };

    setOptimisticAnnouncements((current) => [
      ...current,
      optimisticAnnouncement,
    ]);

    try {
      const publishedAnnouncement =
        await publishAdminAnnouncement(
          authenticatedUserId,
          payload
        );

      void playSentSound().catch((error: unknown) => {
        console.error(
          "Could not play the sent-message sound:",
          error
        );
      });

      setSnapshot((current) => ({
        ...current,

        announcements: current.announcements + 1,

        unreadReceipts:
          current.unreadReceipts + current.registeredUsers,

        recentAnnouncements: [
          publishedAnnouncement,
          ...current.recentAnnouncements.filter(
            ({ id }) => id !== publishedAnnouncement.id
          ),
        ].slice(0, 5),
      }));

      setOptimisticAnnouncements((current) =>
        current.filter(
          ({ id }) => id !== optimisticAnnouncement.id
        )
      );
    } catch (error) {
      setOptimisticAnnouncements((current) =>
        current.filter(
          ({ id }) => id !== optimisticAnnouncement.id
        )
      );

      console.error(
        "Could not publish the announcement:",
        error
      );

      setAnnouncementError(errorText(error));

      throw error;
    } finally {
      setIsPublishing(false);
    }
  };

  // --------------------------------------------------
  // ANNOUNCEMENT SELECTION
  // --------------------------------------------------

  const toggleAnnouncementSelection = (
    announcementId: string
  ) => {
    setSelectedAnnouncementIds((current) =>
      current.includes(announcementId)
        ? current.filter((id) => id !== announcementId)
        : [...current, announcementId]
    );
  };

  const startAnnouncementSelection = (
    announcementId: string
  ) => {
    setAnnouncementActionId(null);
    setSelectedAnnouncementIds([announcementId]);
    setIsSelectingAnnouncements(true);
  };

  const clearAnnouncementLongPress = () => {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const beginAnnouncementLongPress = (
    announcementId: string
  ) => {
    if (
      isSelectingAnnouncements ||
      isDeletingAnnouncements
    ) {
      return;
    }

    clearAnnouncementLongPress();

    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      setAnnouncementActionId(announcementId);
    }, 700);
  };

  useEffect(() => {
    return () => {
      clearAnnouncementLongPress();
    };
  }, []);

  // --------------------------------------------------
  // DELETE ANNOUNCEMENTS
  // --------------------------------------------------

  const handleDeleteSelectedAnnouncements = async () => {
    if (
      selectedAnnouncementIds.length === 0 ||
      isDeletingAnnouncements
    ) {
      return;
    }

    const ids = [...selectedAnnouncementIds];

    setAnnouncementError(null);
    setIsDeletingAnnouncements(true);
    setIsDeleteConfirmationOpen(false);
    setIsSelectingAnnouncements(false);

    // Hide immediately while deleting.
    setHiddenAnnouncementIds((current) => [
      ...current,
      ...ids,
    ]);

    setSelectedAnnouncementIds([]);

    try {
      const result = await deleteAdminAnnouncements(
        authenticatedUserId,
        ids
      );

      setSnapshot((current) => ({
        ...current,

        announcements: Math.max(
          0,
          current.announcements - result.deletedIds.length
        ),

        recentAnnouncements:
          current.recentAnnouncements.filter(
            ({ id }) => !result.deletedIds.includes(id)
          ),
      }));

      if (result.attachmentCleanupError) {
        setAnnouncementError(
          `Announcements were deleted, but some attachments could not be removed: ${result.attachmentCleanupError}`
        );
      }
    } catch (error) {
      console.error(
        "Could not delete selected announcements:",
        error
      );

      setAnnouncementError(errorText(error));

      setHiddenAnnouncementIds((current) =>
        current.filter((id) => !ids.includes(id))
      );

      setSelectedAnnouncementIds(ids);
      setIsSelectingAnnouncements(true);
    } finally {
      setIsDeletingAnnouncements(false);
    }
  };

  // --------------------------------------------------
  // SIGN OUT
  // --------------------------------------------------

  const handleSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      router.replace("/");
    } catch (error) {
      console.error(
        "Could not sign out from the admin dashboard:",
        error
      );

      setSignOutError(errorText(error));
      setIsSigningOut(false);
    }
  };

  // --------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------

  const handleOpenUpdate = () => {
    if (activeTab !== "update") {
      setReturnTab(
        activeTab === "settings" ? "settings" : "home"
      );
    }

    setActiveTab("update");
  };

  const handleBackFromUpdate = () => {
    setActiveTab(returnTab);
  };

  // --------------------------------------------------
  // DERIVED VALUES
  // --------------------------------------------------

  const isDark = theme === "dark";

  const panelClass = isDark
    ? "border-[#302844] bg-[#151225]"
    : "border-[#E8E2F0] bg-white";

  const mutedText = isDark
    ? "text-[#AAA3BB]"
    : "text-[#706B80]";

  const stats = [
    {
      label: "Registered users",
      value: snapshot.registeredUsers,
      percentage: snapshot.registeredUsers > 0 ? 100 : 0,
      detail: "Profiles on the platform",
      Icon: UsersRound,
      color: "#7C3AED",
    },
    {
      label: "Online now",
      value: snapshot.onlineUsers,
      percentage: snapshot.registeredUsers
        ? Math.round(
            (snapshot.onlineUsers /
              snapshot.registeredUsers) *
              100
          )
        : 0,
      detail: "Seen in the last 90 seconds",
      Icon: Wifi,
      color: "#059669",
    },
    {
      label: "Offline",
      value: snapshot.offlineUsers,
      percentage: snapshot.registeredUsers
        ? Math.round(
            (snapshot.offlineUsers /
              snapshot.registeredUsers) *
              100
          )
        : 0,
      detail: "Registered users not recently active",
      Icon: WifiOff,
      color: "#64748B",
    },
    {
      label: "Conversation groups",
      value: snapshot.groups,
      percentage: snapshot.registeredUsers
        ? Math.min(
            100,
            Math.round(
              (snapshot.groups /
                snapshot.registeredUsers) *
                100
            )
          )
        : 0,
      detail: `${snapshot.groupMemberships} group memberships`,
      Icon: Activity,
      color: "#C026D3",
    },
    {
      label: "Announcements",
      value: snapshot.announcements,
      percentage: snapshot.registeredUsers
        ? Math.min(
            100,
            Math.round(
              (snapshot.announcements /
                snapshot.registeredUsers) *
                100
            )
          )
        : 0,
      detail: "Broadcast messages sent",
      Icon: Megaphone,
      color: "#9333EA",
    },
    {
      label: "Read receipts",
      value: snapshot.readReceipts,
      percentage:
        snapshot.readReceipts + snapshot.unreadReceipts > 0
          ? Math.round(
              (snapshot.readReceipts /
                (snapshot.readReceipts +
                  snapshot.unreadReceipts)) *
                100
            )
          : 0,
      detail: `${snapshot.unreadReceipts} still unread`,
      Icon: CheckCheck,
      color: "#2563EB",
    },
  ];

  const announcements = [
    ...snapshot.recentAnnouncements,
    ...optimisticAnnouncements,
  ]
    .filter(
      (announcement) =>
        !hiddenAnnouncementIds.includes(announcement.id)
    )
    .sort((left, right) =>
      left.created_at.localeCompare(right.created_at)
    );

  // --------------------------------------------------
  // REUSABLE ANNOUNCEMENT CARD
  // --------------------------------------------------

  const renderAnnouncement = (
    announcement: AdminAnnouncement
  ) => {
    const pending = announcement.id.startsWith("pending-");

    const selected = selectedAnnouncementIds.includes(
      announcement.id
    );

    return (
      <View
        key={announcement.id}
        className={`flex-row items-center justify-end gap-2 ${
          selected ? "rounded-2xl bg-[#F1EDFA] p-2 dark:bg-[#201A35]" : ""
        }`}
      >
        {isSelectingAnnouncements && !pending && (
          <Pressable
            onPress={() =>
              toggleAnnouncementSelection(announcement.id)
            }
            disabled={isDeletingAnnouncements}
            className="h-10 w-9 items-center justify-center"
          >
            <View
              className={`h-5 w-5 items-center justify-center rounded-full border-2 ${
                selected
                  ? "border-[#7C3AED] bg-[#7C3AED]"
                  : isDark
                    ? "border-[#8B7AA7] bg-[#151225]"
                    : "border-[#B8ACC9] bg-white"
              }`}
            >
              {selected && (
                <View className="h-2 w-2 rounded-full bg-white" />
              )}
            </View>
          </Pressable>
        )}

        <Pressable
          onPress={() => {
            if (isSelectingAnnouncements && !pending) {
              toggleAnnouncementSelection(announcement.id);
            } else if (announcementActionId === announcement.id) {
              setAnnouncementActionId(null);
            }
          }}
          onLongPress={() => {
            if (!pending) {
              beginAnnouncementLongPress(announcement.id);
            }
          }}
          delayLongPress={700}
          className="relative max-w-[88%] rounded-2xl rounded-br-md bg-emerald-600 px-4 py-3"
        >
          {announcementActionId === announcement.id && (
            <View className="mb-3 w-40 rounded-xl bg-white p-1.5 shadow-lg dark:bg-[#201A35]">
              <Pressable
                onPress={() =>
                  startAnnouncementSelection(announcement.id)
                }
                className="flex-row items-center gap-2 rounded-lg px-3 py-3"
              >
                <Trash2 size={16} color="#DC2626" />

                <Text className="text-sm font-medium text-red-600">
                  Delete
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setAnnouncementActionId(null)}
                className="rounded-lg px-3 py-3"
              >
                <Text className="text-sm text-[#706B80] dark:text-[#AAA3BB]">
                  Cancel
                </Text>
              </Pressable>
            </View>
          )}

          {announcement.content && (
            <Text
              className="text-sm leading-6 text-white"
              style={{
                textAlign: announcement.alignment as any,
                fontWeight: announcement.bold ? "700" : "400",
                fontStyle: announcement.italic
                  ? "italic"
                  : "normal",
              }}
            >
              {announcement.text_runs?.length
                ? announcement.text_runs.map((run, index) => (
                    <Text
                      key={`${announcement.id}-run-${index}`}
                      style={{
                        fontWeight: run.bold ? "700" : "400",
                        fontStyle: run.italic ? "italic" : "normal",
                      }}
                    >
                      {run.text}
                    </Text>
                  ))
                : announcement.content}
            </Text>
          )}

          {announcement.attachments.map((attachment) => {
            const isImage =
              attachment.content_type.startsWith("image/");

            return (
              <Pressable
                key={attachment.path}
                onPress={() => {
                  if (
                    attachment.url &&
                    /^https?:\/\//i.test(attachment.url)
                  ) {
                    void Linking.openURL(attachment.url);
                  }
                }}
                className="mt-2 overflow-hidden rounded-xl"
              >
                {isImage && attachment.url ? (
                  <Image
                    source={{ uri: attachment.url }}
                    resizeMode="contain"
                    style={{
                      width: 230,
                      height: 200,
                      borderRadius: 12,
                    }}
                  />
                ) : (
                  <View className="rounded-lg bg-white/15 px-3 py-3">
                    <Text
                      numberOfLines={2}
                      className="text-xs text-white"
                    >
                      {attachment.name}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}

          <View className="mt-2 flex-row items-center justify-end gap-1.5">
            <Text className="text-[10px] text-emerald-100/80">
              {pending
                ? "Sending..."
                : formatAnnouncementDate(
                    announcement.created_at
                  )}
            </Text>

            {!pending && (
              <CheckCheck size={14} color="#D1FAE5" />
            )}
          </View>
        </Pressable>
      </View>
    );
  };

  // --------------------------------------------------
  // MAIN UI
  // --------------------------------------------------

  return (
    <View
      className={`flex-1 ${
        isDark ? "bg-[#090714]" : "bg-[#F8F7FC]"
      }`}
    >
      {/* MAIN HEADER */}

      {activeTab !== "update" && (
        <View
          className={`border-b px-4 py-3 ${
            isDark
              ? "border-[#302844] bg-[#090714]"
              : "border-[#E8E2F0] bg-white"
          }`}
        >
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => router.push("/home/admin" as any)}
              className="flex-row items-center gap-3"
            >
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-violet-100 dark:bg-[#201A35]">
                <Activity size={22} color="#7C3AED" />
              </View>

              <View>
                <Text className="text-sm font-bold text-[#191329] dark:text-[#F5F3FF]">
                  ServeNext Admin
                </Text>

                <Text className={`text-xs ${mutedText}`}>
                  Platform overview
                </Text>
              </View>
            </Pressable>

            <View className="flex-row items-center gap-2">
              <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F1EDFA] dark:bg-[#201A35]">
                <Text className="font-bold text-[#6D28D9] dark:text-[#C4B5FD]">
                  {adminName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            </View>
          </View>

          {/* Mobile navigation */}

          <View className="mt-4 flex-row gap-2">
            {(
              [
                ["home", "Overview"],
                ["update", "Announcements"],
                ["settings", "Settings"],
              ] as const
            ).map(([tab, label]) => (
              <Pressable
                key={tab}
                onPress={() =>
                  tab === "update"
                    ? handleOpenUpdate()
                    : setActiveTab(tab)
                }
                className={`flex-1 items-center rounded-xl px-2 py-2.5 ${
                  activeTab === tab
                    ? "bg-[#F1EDFA] dark:bg-[#201A35]"
                    : ""
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    activeTab === tab
                      ? "text-[#6D28D9] dark:text-[#C4B5FD]"
                      : mutedText
                  }`}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* DASHBOARD CONTENT */}

      {activeTab === "home" && (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            padding: 16,
            paddingBottom: 110,
            gap: 24,
          }}
          showsVerticalScrollIndicator={false}
        >
          {dashboardError && (
            <View className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30">
              <Text className="text-sm text-red-800 dark:text-red-200">
                Could not load dashboard data: {dashboardError}
              </Text>
            </View>
          )}

          {/* HERO */}

          <View className="overflow-hidden rounded-[28px] bg-[#7C3AED] p-6">
            <View className="self-start flex-row items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-2">
              <Activity size={14} color="white" />

              <Text className="text-xs font-semibold text-white">
                ADMIN CONTROL CENTER
              </Text>
            </View>

            <Text className="mt-5 text-3xl font-bold text-white">
              Welcome back, Solomon Arthur
            </Text>

            <Text className="mt-3 text-sm leading-6 text-white/80">
              A clear view of your community, conversations,
              and announcements. Keep everyone informed from
              one place.
            </Text>

            <Pressable
              onPress={handleOpenUpdate}
              className="mt-6 self-start flex-row items-center gap-2 rounded-xl bg-white px-4 py-3 active:bg-violet-100"
            >
              <Megaphone size={17} color="#6D28D9" />

              <Text className="text-sm font-bold text-[#6D28D9]">
                Create announcement
              </Text>
            </Pressable>
          </View>

          {/* STATISTICS */}

          <View>
            <Text className="text-xs font-bold uppercase tracking-widest text-[#7C3AED] dark:text-[#A78BFA]">
              Community insights
            </Text>

            <Text className="mt-1 text-xl font-bold text-[#191329] dark:text-[#F5F3FF]">
              At a glance
            </Text>

            <View className="mt-4 flex-row flex-wrap gap-3">
              {stats.map((stat) => (
                <StatCard
                  key={stat.label}
                  {...stat}
                  isDark={isDark}
                />
              ))}
            </View>
          </View>

          {/* ANNOUNCEMENT ACTION */}

          <View
            className={`rounded-2xl border p-5 ${panelClass}`}
          >
            <View className="flex-row items-start gap-3">
              <View className="h-11 w-11 items-center justify-center rounded-2xl bg-[#F1EDFA] dark:bg-[#201A35]">
                <Megaphone size={20} color="#7C3AED" />
              </View>

              <View className="flex-1">
                <Text className="font-bold text-[#191329] dark:text-[#F5F3FF]">
                  Keep your community in the loop
                </Text>

                <Text className={`mt-1 text-sm leading-5 ${mutedText}`}>
                  Publish a message that appears in each
                  member&apos;s Announcements chat.
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleOpenUpdate}
              className="mt-5 items-center rounded-xl bg-[#7C3AED] px-4 py-3"
            >
              <Text className="text-sm font-semibold text-white">
                Open announcement studio
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      {/* ANNOUNCEMENT STUDIO */}

      {activeTab === "update" && (
        <View className="flex-1">
          {/* CHAT HEADER */}

          <View
            className={`border-b px-4 py-4 ${
              isDark
                ? "border-[#302844] bg-[#090714]"
                : "border-[#E8E2F0] bg-white"
            }`}
          >
            {isSelectingAnnouncements ? (
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={() => {
                    setIsSelectingAnnouncements(false);
                    setSelectedAnnouncementIds([]);
                  }}
                  disabled={isDeletingAnnouncements}
                  className="h-10 w-10 items-center justify-center rounded-full"
                >
                  <X
                    size={21}
                    color={isDark ? "#F5F3FF" : "#191329"}
                  />
                </Pressable>

                <Text className="flex-1 text-base font-bold text-[#191329] dark:text-[#F5F3FF]">
                  {selectedAnnouncementIds.length} selected
                </Text>

                <Pressable
                  onPress={() =>
                    setIsDeleteConfirmationOpen(true)
                  }
                  disabled={
                    selectedAnnouncementIds.length === 0 ||
                    isDeletingAnnouncements
                  }
                  className="flex-row items-center gap-2 rounded-full bg-red-600 px-3 py-2.5"
                >
                  <Trash2 size={17} color="white" />

                  <Text className="text-xs font-bold text-white">
                    Delete ({selectedAnnouncementIds.length})
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={handleBackFromUpdate}
                  className="h-10 w-10 items-center justify-center rounded-full"
                >
                  <ArrowLeft
                    size={21}
                    color={isDark ? "#F5F3FF" : "#191329"}
                  />
                </Pressable>

                <View className="h-11 w-11 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900">
                  <UsersRound
                    size={20}
                    color={isDark ? "#A7F3D0" : "#065F46"}
                  />
                </View>

                <View className="flex-1">
                  <Text className="text-sm font-bold text-[#191329] dark:text-[#F5F3FF]">
                    All members
                  </Text>

                  <Text className={`mt-0.5 text-xs ${mutedText}`}>
                    Community announcement chat
                  </Text>
                </View>

                <Text className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                  {snapshot.registeredUsers} recipients
                </Text>
              </View>
            )}
          </View>

          {/* MESSAGES */}

          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingVertical: 22,
              gap: 14,
            }}
            showsVerticalScrollIndicator={false}
          >
            <View className="self-center rounded-full bg-white px-4 py-2 dark:bg-[#151225]">
              <Text className="text-[11px] text-slate-400">
                Community announcements
              </Text>
            </View>

            {announcementError && (
              <View className="rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/30">
                <Text className="text-sm text-red-800 dark:text-red-200">
                  {announcementError}
                </Text>
              </View>
            )}

            {announcements.map(renderAnnouncement)}

            {announcements.length === 0 && (
              <View className="items-center py-16">
                <View className="mb-3 h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-[#151225]">
                  <BellRing
                    size={24}
                    color="#059669"
                  />
                </View>

                <Text className="text-sm font-medium text-[#706B80] dark:text-[#AAA3BB]">
                  No announcements yet
                </Text>

                <Text className="mt-1 text-xs text-[#706B80] dark:text-[#AAA3BB]">
                  Messages will appear here after you send one.
                </Text>
              </View>
            )}
          </ScrollView>

          {/* CHAT INPUT */}

          <View className="shrink-0">
            <ChatInput
              theme={theme}
              placeholder="Write a message"
              isSending={isPublishing}
              onSend={handlePublish}
              onSendError={(error) =>
                setAnnouncementError(errorText(error))
              }
            />
          </View>
        </View>
      )}

      {/* SETTINGS */}

      {activeTab === "settings" && (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            padding: 16,
            paddingBottom: 110,
          }}
        >
          <View
            className={`rounded-3xl border p-6 ${panelClass}`}
          >
            <View className="mb-6 flex-row items-center gap-3">
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-[#F1EDFA] dark:bg-[#201A35]">
                <Settings size={22} color="#7C3AED" />
              </View>

              <View className="flex-1">
                <Text className="text-2xl font-bold text-[#191329] dark:text-[#F5F3FF]">
                  Admin settings
                </Text>

                <Text className={`mt-1 text-sm ${mutedText}`}>
                  Manage this dashboard&apos;s appearance and session.
                </Text>
              </View>
            </View>

            {/* APPEARANCE */}

            <View className="flex-row items-center justify-between border-t border-[#E8E2F0] py-5 dark:border-[#302844]">
              <View className="flex-row items-center gap-3">
                {isDark ? (
                  <Moon size={19} color="#C4B5FD" />
                ) : (
                  <Sun size={19} color="#7C3AED" />
                )}

                <View>
                  <Text className="text-sm font-semibold text-[#191329] dark:text-[#F5F3FF]">
                    Appearance
                  </Text>

                  <Text className={`mt-1 text-xs ${mutedText}`}>
                    {isDark ? "Dark theme" : "Light theme"}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  setAppTheme(isDark ? "light" : "dark")
                }
                className="rounded-xl border border-[#7C3AED]/30 px-3 py-2"
              >
                <Text className="text-xs font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">
                  Switch to {isDark ? "light" : "dark"}
                </Text>
              </Pressable>
            </View>

            {/* ACCOUNT */}

            <View className="flex-row flex-wrap items-center justify-between gap-4 border-t border-[#E8E2F0] pt-5 dark:border-[#302844]">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-[#191329] dark:text-[#F5F3FF]">
                  {adminName}
                </Text>

                <Text className={`mt-1 text-xs ${mutedText}`}>
                  {adminEmail}
                </Text>
              </View>

              <Pressable
                onPress={() => void handleSignOut()}
                disabled={isSigningOut}
                className="flex-row items-center gap-2 rounded-xl bg-red-600 px-4 py-3"
              >
                {isSigningOut ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <LogOut size={16} color="white" />
                )}

                <Text className="text-sm font-semibold text-white">
                  {isSigningOut ? "Signing out..." : "Sign out"}
                </Text>
              </Pressable>
            </View>

            {signOutError && (
              <Text className="mt-4 text-sm text-red-600 dark:text-red-300">
                {signOutError}
              </Text>
            )}
          </View>
        </ScrollView>
      )}

      {/* BOTTOM NAVIGATION */}

      {activeTab !== "update" && (
        <BottomNavigation
          activeTab={activeTab}
          onHomeClick={() => setActiveTab("home")}
          onUpdateClick={handleOpenUpdate}
          onSettingsClick={() => setActiveTab("settings")}
        />
      )}

      {/* DELETE CONFIRMATION MODAL */}

      <Modal
        visible={isDeleteConfirmationOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() =>
          setIsDeleteConfirmationOpen(false)
        }
      >
        <View className="flex-1 items-center justify-center bg-black/60 px-5">
          <View
            className={`w-full max-w-md rounded-2xl border p-5 ${
              isDark
                ? "border-[#302844] bg-[#151225]"
                : "border-[#E8E2F0] bg-white"
            }`}
          >
            <View className="flex-row items-start gap-3">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/50">
                <Trash2 size={19} color="#DC2626" />
              </View>

              <View className="flex-1">
                <Text className="text-base font-bold text-[#191329] dark:text-[#F5F3FF]">
                  Delete selected announcements?
                </Text>

                <Text className={`mt-2 text-sm leading-6 ${mutedText}`}>
                  This removes {selectedAnnouncementIds.length} announcement
                  {selectedAnnouncementIds.length === 1 ? "" : "s"} from
                  every member&apos;s announcement chat. This cannot be undone.
                </Text>
              </View>
            </View>

            <View className="mt-6 flex-row justify-end gap-3">
              <Pressable
                onPress={() =>
                  setIsDeleteConfirmationOpen(false)
                }
                disabled={isDeletingAnnouncements}
                className={`rounded-xl border px-4 py-3 ${
                  isDark
                    ? "border-[#493B68]"
                    : "border-[#E8E2F0]"
                }`}
              >
                <Text className="text-sm font-semibold text-[#706B80] dark:text-[#F5F3FF]">
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  void handleDeleteSelectedAnnouncements()
                }
                disabled={isDeletingAnnouncements}
                className="flex-row items-center gap-2 rounded-xl bg-red-600 px-4 py-3"
              >
                {isDeletingAnnouncements ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Trash2 size={16} color="white" />
                )}

                <Text className="text-sm font-semibold text-white">
                  Delete
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}