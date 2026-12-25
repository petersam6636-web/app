
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  Image,
  Modal,
  ActivityIndicator,
  ScrollView,
  StatusBar,
} from "react-native";

import {
  Search,
  Plus,
  MessageCircle,
  Users,
  Headphones,
  Megaphone,
  MoreVertical,
  RefreshCw,
  Settings,
  X,
  Trash2,
  Check,
  Ban,
} from "lucide-react-native";

/* =========================================================
   TYPES

   These types are temporarily inside this component so
   you can use it before adding your separate chat.types.ts.
========================================================= */

export type ChatTheme = "dark" | "light";

export interface ChatUser {
  id?: string;
  name?: string;
  email?: string | null;
  avatar_url?: string | null;
}

export interface ChatListItem {
  id: string;
  title: string;
  subtitle?: string | null;
  kind: "member" | "group" | "support" | "announcement";
  avatarUrl?: string | null;
  preview?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  phoneNumber?: string | null;
  membersCount?: number;
  onlineMembersCount?: number;
}

interface LeftPanelProps {
  currentUser: ChatUser;

  chats: ChatListItem[];

  selectedChatId: string | null;

  theme: ChatTheme;

  isLoading?: boolean;

  error?: string | null;

  activityError?: string | null;

  unreadError?: string | null;

  onSelectChat: (chatId: string) => void;

  onBlockMembers?: (memberIds: string[]) => Promise<void>;

  onBlockGroups?: (groupIds: string[]) => Promise<void>;

  onDeleteGroups?: (groupIds: string[]) => Promise<void>;

  onNewChat?: () => void;

  onNewGroup?: () => void;

  onOpenSettings?: () => void;

  onOpenUpdate?: () => void;

  onRefreshMembers?: () => Promise<void>;

  isRefreshingMembers?: boolean;

  onOverlayVisibilityChange?: (open: boolean) => void;
}

type ChatFilter = "all" | "members" | "groups";

/* =========================================================
   HELPERS
========================================================= */

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function formatChatTime(value?: string | null): string {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();

  const sameDay =
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear();

  if (sameDay) {
    return date.toLocaleTimeString("en-GH", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString("en-GH", {
    day: "numeric",
    month: "short",
  });
}

/* =========================================================
   COLORS
========================================================= */

const COLORS = {
  purple: "#7C3AED",
  purpleDark: "#6D28D9",
  darkBackground: "#090714",
  darkCard: "#151225",
  darkModal: "#201A35",
  darkBorder: "#302844",
  darkText: "#F5F3FF",
  darkMuted: "#AAA3BB",
  lightBackground: "#FFFFFF",
  lightCard: "#F1EDFA",
  lightModal: "#FFFFFF",
  lightBorder: "#E8E2F0",
  lightText: "#191329",
  lightMuted: "#706B80",
  green: "#10B981",
  red: "#DC2626",
};

/* =========================================================
   AVATAR
========================================================= */

function Avatar({
  name,
  url,
  online,
  size = "normal",
  isDark,
}: {
  name: string;
  url?: string | null;
  online?: boolean;
  size?: "normal" | "small" | "large";
  isDark: boolean;
}) {
  const dimension =
    size === "large"
      ? 80
      : size === "small"
        ? 40
        : 48;

  return (
    <View
      style={{
        width: dimension,
        height: dimension,
        borderRadius: 999,
        backgroundColor: isDark ? "#302844" : "#D1FAE5",
        alignItems: "center",
        justifyContent: "center",
        overflow: "visible",
      }}
    >
      {url ? (
        <Image
          source={{ uri: url }}
          resizeMode="cover"
          style={{
            width: dimension,
            height: dimension,
            borderRadius: 999,
          }}
        />
      ) : (
        <Text
          style={{
            color: isDark ? "#C4B5FD" : "#047857",
            fontSize: size === "large" ? 22 : 14,
            fontWeight: "800",
          }}
        >
          {getInitials(name)}
        </Text>
      )}

      {online && (
        <View
          style={{
            position: "absolute",
            right: 0,
            bottom: 0,
            width: 13,
            height: 13,
            borderRadius: 20,
            backgroundColor: "#10B981",
            borderWidth: 2,
            borderColor: isDark ? "#151225" : "#FFFFFF",
          }}
        />
      )}
    </View>
  );
}

/* =========================================================
   SMALL REUSABLE COMPONENTS
========================================================= */

function IconButton({
  children,
  onPress,
  disabled,
  isDark,
}: {
  children: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  isDark: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="h-10 w-10 items-center justify-center rounded-xl"
      style={{
        backgroundColor: "transparent",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {children}
    </Pressable>
  );
}

function ActionButton({
  title,
  onPress,
  backgroundColor,
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  backgroundColor: string;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      className="min-h-11 items-center justify-center rounded-xl px-4 py-3"
      style={{
        backgroundColor,
        opacity: disabled || loading ? 0.5 : 1,
      }}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Text className="text-sm font-bold text-white">
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/* =========================================================
   LEFT PANEL
========================================================= */

export default function LeftPanel({
  currentUser,
  chats,
  selectedChatId,
  theme,
  isLoading = false,
  error,
  activityError,
  unreadError,
  onSelectChat,
  onBlockMembers,
  onBlockGroups,
  onDeleteGroups,
  onNewChat,
  onNewGroup,
  onOpenSettings,
  onOpenUpdate,
  onRefreshMembers,
  isRefreshingMembers = false,
  onOverlayVisibilityChange,
}: LeftPanelProps) {
  // Kept in the props for compatibility with the parent chat page.
  void currentUser;

  const isDark = theme === "dark";

  const [search, setSearch] = useState("");

  const [chatFilter, setChatFilter] =
    useState<ChatFilter>("all");

  const [menuOpen, setMenuOpen] = useState(false);

  const [profileChat, setProfileChat] =
    useState<ChatListItem | null>(null);

  const [expandedPhoto, setExpandedPhoto] = useState<{
    url: string;
    name: string;
  } | null>(null);

  const [selectionKind, setSelectionKind] =
    useState<"member" | "group" | null>(null);

  const [selectedEntityIds, setSelectedEntityIds] =
    useState<string[]>([]);

  const [isBlockConfirmationOpen, setIsBlockConfirmationOpen] =
    useState(false);

  const [
    isGroupDeleteConfirmationOpen,
    setIsGroupDeleteConfirmationOpen,
  ] = useState(false);

  const [isApplyingSelection, setIsApplyingSelection] =
    useState(false);

  const [blockMembersError, setBlockMembersError] =
    useState<string | null>(null);

  /* =======================================================
     OVERLAY VISIBILITY
  ======================================================= */

  useEffect(() => {
    onOverlayVisibilityChange?.(
      Boolean(
        profileChat ||
          expandedPhoto ||
          isBlockConfirmationOpen ||
          isGroupDeleteConfirmationOpen
      )
    );
  }, [
    profileChat,
    expandedPhoto,
    isBlockConfirmationOpen,
    isGroupDeleteConfirmationOpen,
    onOverlayVisibilityChange,
  ]);

  useEffect(() => {
    return () => {
      onOverlayVisibilityChange?.(false);
    };
  }, [onOverlayVisibilityChange]);

  /* =======================================================
     FILTER CHATS
  ======================================================= */

  const filteredChats = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return chats.filter((chat) => {
      const matchesFilter =
        chatFilter === "all" ||
        (chatFilter === "members" && chat.kind === "member") ||
        (chatFilter === "groups" && chat.kind === "group");

      const matchesSearch =
        chat.title.toLowerCase().includes(normalizedSearch) ||
        (chat.subtitle ?? "")
          .toLowerCase()
          .includes(normalizedSearch);

      return matchesFilter && matchesSearch;
    });
  }, [chats, search, chatFilter]);

  /* =======================================================
     PROFILE INFORMATION
  ======================================================= */

  const profileStatus = profileChat
    ? profileChat.kind === "group"
      ? typeof profileChat.onlineMembersCount === "number"
        ? `${profileChat.onlineMembersCount} online · ${
            profileChat.membersCount ?? 0
          } members`
        : `${profileChat.membersCount ?? 0} members`
      : profileChat.isOnline
        ? "Online now"
        : profileChat.lastSeenAt
          ? `Last seen ${formatChatTime(profileChat.lastSeenAt)}`
          : "Offline"
    : "";

  const profileAvatarUrl = profileChat?.avatarUrl;

  /* =======================================================
     SELECTION
  ======================================================= */

  const toggleEntitySelection = (entityId: string) => {
    setSelectedEntityIds((current) =>
      current.includes(entityId)
        ? current.filter((id) => id !== entityId)
        : [...current, entityId]
    );
  };

  const cancelMemberSelection = () => {
    setSelectionKind(null);
    setSelectedEntityIds([]);
    setIsBlockConfirmationOpen(false);
    setIsGroupDeleteConfirmationOpen(false);
    setBlockMembersError(null);
  };

  const startChatLongPress = (chat: ChatListItem) => {
    if (
      (chat.kind !== "member" && chat.kind !== "group") ||
      selectionKind
    ) {
      return;
    }

    setSelectionKind(chat.kind);
    setSelectedEntityIds([chat.id]);
    setBlockMembersError(null);
  };

  /* =======================================================
     BLOCK MEMBERS / GROUPS
  ======================================================= */

  const confirmBlockSelection = async () => {
    const onBlock =
      selectionKind === "member"
        ? onBlockMembers
        : onBlockGroups;

    if (
      !onBlock ||
      selectedEntityIds.length === 0 ||
      isApplyingSelection
    ) {
      return;
    }

    const ids = [...selectedEntityIds];

    setIsApplyingSelection(true);
    setBlockMembersError(null);

    try {
      await onBlock(ids);

      setIsBlockConfirmationOpen(false);
      cancelMemberSelection();
    } catch (err) {
      console.error("Could not block selected chats:", err);

      setBlockMembersError(
        err instanceof Error
          ? err.message
          : "The selected chats could not be blocked."
      );
    } finally {
      setIsApplyingSelection(false);
    }
  };

  /* =======================================================
     DELETE GROUPS FROM ACCOUNT
  ======================================================= */

  const confirmDeleteGroups = async () => {
    if (
      !onDeleteGroups ||
      selectionKind !== "group" ||
      selectedEntityIds.length === 0 ||
      isApplyingSelection
    ) {
      return;
    }

    const ids = [...selectedEntityIds];

    setIsApplyingSelection(true);
    setBlockMembersError(null);

    try {
      await onDeleteGroups(ids);

      setIsGroupDeleteConfirmationOpen(false);
      cancelMemberSelection();
    } catch (err) {
      console.error("Could not remove selected groups:", err);

      setBlockMembersError(
        err instanceof Error
          ? err.message
          : "The selected groups could not be removed."
      );
    } finally {
      setIsApplyingSelection(false);
    }
  };

  /* =======================================================
     COLORS
  ======================================================= */

  const backgroundColor = isDark
    ? COLORS.darkBackground
    : COLORS.lightBackground;

  const textColor = isDark
    ? COLORS.darkText
    : COLORS.lightText;

  const mutedColor = isDark
    ? COLORS.darkMuted
    : COLORS.lightMuted;

  const cardColor = isDark
    ? COLORS.darkCard
    : COLORS.lightCard;

  /* =======================================================
     CHAT ITEM
  ======================================================= */

  const renderChat = ({ item: chat }: { item: ChatListItem }) => {
    const active = selectedChatId === chat.id;

    const unread = chat.unreadCount ?? 0;

    const isGroup = chat.kind === "group";

    const isCurrentSelectionKind =
      selectionKind === chat.kind;

    const isSelected =
      selectedEntityIds.includes(chat.id);

    const isSelecting =
      selectionKind !== null;

    let rowBackground = "transparent";

    if (
      selectionKind &&
      isCurrentSelectionKind &&
      isSelected
    ) {
      rowBackground = isDark ? "#302044" : "#F8F5FF";
    } else if (active) {
      rowBackground = isDark
        ? "#452577"
        : chat.kind === "announcement"
          ? "#F1EDFA"
          : "#ECFDF5";
    }

    const preview =
      chat.preview ||
      (chat.kind === "group"
        ? "Group conversation"
        : chat.kind === "support"
          ? "Support conversation"
          : chat.kind === "announcement"
            ? "ServeNext announcements"
            : "Start a conversation");

    return (
      <Pressable
        key={chat.id}
        onLongPress={() => startChatLongPress(chat)}
        delayLongPress={700}
        onPress={() => {
          if (selectionKind) {
            if (isCurrentSelectionKind) {
              toggleEntitySelection(chat.id);
            }
            return;
          }

          onSelectChat(chat.id);
        }}
        className="mb-1 flex-row items-center rounded-2xl border p-3"
        style={{
          backgroundColor: rowBackground,
          borderColor:
            selectionKind && isCurrentSelectionKind && isSelected
              ? COLORS.purple
              : "transparent",
        }}
      >
        {/* SELECTION CHECKBOX */}

        {selectionKind && isCurrentSelectionKind && (
          <Pressable
            onPress={() => toggleEntitySelection(chat.id)}
            className="mr-3 h-6 w-6 items-center justify-center rounded-full border"
            style={{
              backgroundColor: isSelected
                ? COLORS.purple
                : "transparent",
              borderColor: isSelected
                ? COLORS.purple
                : isDark
                  ? "#655781"
                  : "#B8ACC9",
            }}
          >
            {isSelected && (
              <Check size={14} color="#FFFFFF" strokeWidth={3} />
            )}
          </Pressable>
        )}

        {/* AVATAR */}

        <Pressable
          onPress={() => {
            if (selectionKind) {
              if (isCurrentSelectionKind) {
                toggleEntitySelection(chat.id);
              }
              return;
            }

            setProfileChat(chat);
          }}
          disabled={isSelecting}
          className="mr-3"
        >
          <Avatar
            name={chat.title}
            url={chat.avatarUrl}
            online={!isGroup && chat.isOnline}
            isDark={isDark}
          />
        </Pressable>

        {/* CHAT INFORMATION */}

        <View className="min-w-0 flex-1">
          {/* TOP ROW */}

          <View className="flex-row items-center justify-between">
            <View className="mr-2 min-w-0 flex-1 flex-row items-center">
              <Text
                numberOfLines={1}
                className="shrink text-sm font-bold"
                style={{ color: textColor }}
              >
                {chat.title}
              </Text>

              {chat.kind === "group" && (
                <Users
                  size={13}
                  color="#10B981"
                  style={{ marginLeft: 5 }}
                />
              )}

              {chat.kind === "support" && (
                <Headphones
                  size={13}
                  color="#10B981"
                  style={{ marginLeft: 5 }}
                />
              )}

              {chat.kind === "announcement" && (
                <Megaphone
                  size={13}
                  color={COLORS.purple}
                  style={{ marginLeft: 5 }}
                />
              )}
            </View>

            <Text
              className="text-[10px]"
              style={{
                color:
                  unread > 0
                    ? isDark
                      ? "#C4B5FD"
                      : "#6D28D9"
                    : mutedColor,
                fontWeight: unread > 0 ? "700" : "400",
              }}
            >
              {formatChatTime(chat.lastMessageAt)}
            </Text>
          </View>

          {/* MESSAGE PREVIEW */}

          <View className="mt-1 flex-row items-center justify-between">
            <Text
              numberOfLines={1}
              className="mr-2 flex-1 text-xs"
              style={{
                color:
                  unread > 0
                    ? isDark
                      ? "#C4B5FD"
                      : "#6D28D9"
                    : mutedColor,
                fontWeight: unread > 0 ? "700" : "400",
              }}
            >
              {preview}
            </Text>

            {unread > 0 && (
              <View
                className="min-h-5 min-w-5 items-center justify-center rounded-full px-1.5"
                style={{
                  backgroundColor: isDark
                    ? "#A78BFA"
                    : COLORS.purple,
                }}
              >
                <Text
                  className="text-[10px] font-bold"
                  style={{
                    color: isDark ? "#090714" : "#FFFFFF",
                  }}
                >
                  {unread > 99 ? "99+" : unread}
                </Text>
              </View>
            )}
          </View>

          {/* GROUP MEMBERS */}

          {chat.kind === "group" &&
            typeof chat.membersCount === "number" && (
              <Text
                className="mt-1 text-[10px]"
                style={{
                  color: mutedColor,
                }}
              >
                {typeof chat.onlineMembersCount === "number"
                  ? `${chat.onlineMembersCount} online · ${chat.membersCount} members`
                  : `${chat.membersCount} members`}
              </Text>
            )}
        </View>
      </Pressable>
    );
  };

  /* =======================================================
     EMPTY STATE
  ======================================================= */

  const emptyTitle = search
    ? "No results found"
    : chatFilter === "members"
      ? "No members yet"
      : chatFilter === "groups"
        ? "No groups yet"
        : "No conversations yet";

  const emptyDescription = search
    ? "Try searching with another name."
    : chatFilter === "members"
      ? "Members connected to your account will appear here."
      : chatFilter === "groups"
        ? "Groups connected to your account will appear here."
        : "Members and groups connected to your account will appear here.";

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <View
      className="flex-1"
      style={{
        backgroundColor,
      }}
    >
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
      />

      {/* ===================================================
          HEADER
      =================================================== */}

      <View className="px-5 pb-4 pt-5">
        {selectionKind ? (
          <View className="h-12 flex-row items-center gap-3">
            <IconButton
              isDark={isDark}
              onPress={cancelMemberSelection}
            >
              <X size={20} color={textColor} />
            </IconButton>

            <Text
              numberOfLines={1}
              className="flex-1 text-base font-bold"
              style={{ color: textColor }}
            >
              {selectedEntityIds.length}{" "}
              {selectionKind === "member"
                ? "members"
                : "groups"}{" "}
              selected
            </Text>

            <IconButton
              isDark={isDark}
              disabled={
                selectedEntityIds.length === 0 ||
                !(selectionKind === "member"
                  ? onBlockMembers
                  : onBlockGroups) ||
                isApplyingSelection
              }
              onPress={() => {
                setBlockMembersError(null);
                setIsBlockConfirmationOpen(true);
              }}
            >
              <Ban
                size={19}
                color="#FFFFFF"
              />
            </IconButton>

            {selectionKind === "group" && (
              <IconButton
                isDark={isDark}
                disabled={
                  selectedEntityIds.length === 0 ||
                  !onDeleteGroups ||
                  isApplyingSelection
                }
                onPress={() => {
                  setBlockMembersError(null);
                  setIsGroupDeleteConfirmationOpen(true);
                }}
              >
                <Trash2
                  size={19}
                  color="#DC2626"
                />
              </IconButton>
            )}
          </View>
        ) : (
          <View className="flex-row items-center justify-between">
            {/* LOGO AND TITLE */}

            <View className="flex-row items-center">
              <View
                className="mr-3 h-10 w-10 items-center justify-center overflow-hidden rounded-xl"
                style={{
                  backgroundColor: isDark ? "#302844" : "#D1FAE5",
                }}
              >
                <Image
                  source={{ uri: "https://servenext-site.vercel.app/servenext-logo.png" }}
                  resizeMode="contain"
                  style={{ width: 40, height: 40 }}
                />
              </View>

              <View>
                <Text
                  className="text-lg font-bold"
                  style={{ color: textColor }}
                >
                  ServeNext
                </Text>

                <Text
                  className="text-xs"
                  style={{ color: mutedColor }}
                >
                  Messages
                </Text>
              </View>
            </View>

            {/* HEADER ACTIONS */}

            <View className="flex-row items-center gap-1">
              {onNewChat && (
                <IconButton
                  isDark={isDark}
                  onPress={onNewChat}
                >
                  <Plus
                    size={22}
                    color={isDark ? "#C4B5FD" : "#475569"}
                  />
                </IconButton>
              )}

              <IconButton
                isDark={isDark}
                onPress={() => setMenuOpen(true)}
              >
                <MoreVertical
                  size={21}
                  color={isDark ? "#C4B5FD" : "#475569"}
                />
              </IconButton>
            </View>
          </View>
        )}
      </View>

      {/* ===================================================
          SEARCH
      =================================================== */}

      <View className="px-5 pb-4">
        <View
          className="h-11 flex-row items-center rounded-xl px-3"
          style={{
            backgroundColor: cardColor,
          }}
        >
          <Search
            size={18}
            color={mutedColor}
          />

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search conversations..."
            placeholderTextColor="#9993A5"
            className="ml-3 flex-1 text-sm"
            style={{
              color: textColor,
            }}
            returnKeyType="search"
            autoCorrect={false}
          />

          {search.length > 0 && (
            <Pressable onPress={() => setSearch("")}>
              <X size={17} color={mutedColor} />
            </Pressable>
          )}
        </View>
      </View>

      {/* ===================================================
          ERRORS
      =================================================== */}

      {blockMembersError && (
        <View className="mx-5 mb-3 rounded-xl bg-red-950/20 p-3">
          <Text className="text-xs text-red-500">
            {blockMembersError}
          </Text>
        </View>
      )}

      {unreadError && (
        <View className="mx-5 mb-3 rounded-xl bg-red-950/20 p-3">
          <Text className="text-xs text-red-500">
            Could not refresh unread messages: {unreadError}
          </Text>
        </View>
      )}

      {/* ===================================================
          CHAT FILTERS
      =================================================== */}

      <View className="flex-row gap-2 px-5 pb-4">
        {(
          [
            ["all", "All"],
            ["members", "Members"],
            ["groups", "Groups"],
          ] as const
        ).map(([filter, label]) => {
          const isActive = chatFilter === filter;

          return (
            <Pressable
              key={filter}
              onPress={() => setChatFilter(filter)}
              className="flex-1 items-center rounded-full px-3 py-2.5"
              style={{
                backgroundColor: isActive
                  ? COLORS.purple
                  : cardColor,
              }}
            >
              <Text
                className="text-xs font-bold"
                style={{
                  color: isActive
                    ? "#FFFFFF"
                    : mutedColor,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* ===================================================
          SECTION TITLE
      =================================================== */}

      <View className="flex-row items-center justify-between px-5 pb-3">
        <Text
          className="text-xs font-bold uppercase tracking-wider"
          style={{ color: mutedColor }}
        >
          Conversations
        </Text>

        <Text
          className="text-xs"
          style={{ color: mutedColor }}
        >
          {filteredChats.length}
        </Text>
      </View>

      {/* ===================================================
          CHAT LIST
      =================================================== */}

      <View className="min-h-0 flex-1 px-3 pb-4">
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator
              size="large"
              color={COLORS.purple}
            />

            <Text
              className="mt-3 text-xs"
              style={{ color: mutedColor }}
            >
              Loading conversations...
            </Text>
          </View>
        ) : error ? (
          <View className="items-center px-4 py-8">
            <Text className="text-sm font-bold text-red-500">
              Could not load linked members
            </Text>

            <Text className="mt-2 text-center text-xs text-slate-500">
              {error}
            </Text>
          </View>
        ) : filteredChats.length === 0 ? (
          <View className="flex-1 items-center justify-center px-5">
            <View
              className="mb-4 h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: cardColor,
              }}
            >
              <MessageCircle
                size={26}
                color={isDark ? "#C4B5FD" : "#059669"}
              />
            </View>

            <Text
              className="text-sm font-bold"
              style={{ color: textColor }}
            >
              {emptyTitle}
            </Text>

            <Text
              className="mt-2 max-w-[220px] text-center text-xs leading-5"
              style={{ color: mutedColor }}
            >
              {emptyDescription}
            </Text>
          </View>
        ) : (
          <>
            {activityError && (
              <View className="mx-3 mb-2 rounded-xl bg-red-950/20 p-3">
                <Text className="text-xs text-red-500">
                  Could not sort recent chats: {activityError}
                </Text>
              </View>
            )}

            <FlatList
              data={filteredChats}
              keyExtractor={(item) => item.id}
              renderItem={renderChat}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingBottom: 20,
              }}
            />
          </>
        )}
      </View>

      {/* ===================================================
          MENU MODAL
      =================================================== */}

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          className="flex-1 items-end bg-black/40 px-4 pt-16"
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            className="w-56 rounded-2xl p-2"
            style={{
              backgroundColor: isDark
                ? COLORS.darkModal
                : COLORS.lightModal,
            }}
          >
            {onRefreshMembers && (
              <Pressable
                disabled={isRefreshingMembers}
                onPress={() => {
                  setMenuOpen(false);
                  void onRefreshMembers();
                }}
                className="flex-row items-center rounded-xl px-3 py-3"
              >
                {isRefreshingMembers ? (
                  <ActivityIndicator color={COLORS.green} />
                ) : (
                  <RefreshCw size={18} color={COLORS.green} />
                )}

                <Text
                  className="ml-3 text-sm"
                  style={{ color: textColor }}
                >
                  Refresh members
                </Text>
              </Pressable>
            )}

            {onOpenUpdate && (
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  onOpenUpdate();
                }}
                className="flex-row items-center rounded-xl px-3 py-3"
              >
                <RefreshCw size={18} color={COLORS.green} />

                <Text
                  className="ml-3 text-sm"
                  style={{ color: textColor }}
                >
                  Updates
                </Text>
              </Pressable>
            )}

            {onOpenSettings && (
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="flex-row items-center rounded-xl px-3 py-3"
              >
                <Settings size={18} color={COLORS.green} />

                <Text
                  className="ml-3 text-sm"
                  style={{ color: textColor }}
                >
                  Settings
                </Text>
              </Pressable>
            )}

            {onNewGroup && (
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  onNewGroup();
                }}
                className="flex-row items-center rounded-xl px-3 py-3"
              >
                <Users size={18} color={COLORS.green} />

                <Text
                  className="ml-3 text-sm"
                  style={{ color: textColor }}
                >
                  Create group
                </Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* ===================================================
          BLOCK CONFIRMATION MODAL
      =================================================== */}

      <Modal
        visible={isBlockConfirmationOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isApplyingSelection) {
            setIsBlockConfirmationOpen(false);
            setBlockMembersError(null);
          }
        }}
      >
        <View className="flex-1 items-center justify-center bg-black/60 px-5">
          <View
            className="w-full max-w-sm rounded-3xl border p-5"
            style={{
              backgroundColor: isDark
                ? COLORS.darkCard
                : COLORS.lightModal,
              borderColor: isDark
                ? COLORS.darkBorder
                : COLORS.lightBorder,
            }}
          >
            <Text
              className="text-base font-bold"
              style={{ color: textColor }}
            >
              Block {selectedEntityIds.length}{" "}
              {selectionKind === "member"
                ? selectedEntityIds.length === 1
                  ? "member"
                  : "members"
                : selectedEntityIds.length === 1
                  ? "group"
                  : "groups"}
              ?
            </Text>

            <Text
              className="mt-2 text-sm leading-6"
              style={{ color: mutedColor }}
            >
              {selectionKind === "member"
                ? "They will be removed from the main conversation list and moved to Blocked members in Settings. Their chat history will remain available there."
                : "These groups will be removed from your main list and moved to Blocked groups in Settings. Other members will keep their access."}
            </Text>

            {blockMembersError && (
              <Text className="mt-3 text-sm text-red-500">
                {blockMembersError}
              </Text>
            )}

            <View className="mt-5 flex-row justify-end gap-3">
              <Pressable
                disabled={isApplyingSelection}
                onPress={() => {
                  setIsBlockConfirmationOpen(false);
                  setBlockMembersError(null);
                }}
                className="rounded-xl px-4 py-3"
              >
                <Text
                  className="text-sm font-semibold"
                  style={{ color: mutedColor }}
                >
                  Cancel
                </Text>
              </Pressable>

              <ActionButton
                title={
                  isApplyingSelection
                    ? "Blocking..."
                    : selectionKind === "member"
                      ? "Block members"
                      : "Block groups"
                }
                onPress={() => void confirmBlockSelection()}
                backgroundColor={COLORS.purple}
                disabled={selectedEntityIds.length === 0}
                loading={isApplyingSelection}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================
          GROUP DELETE CONFIRMATION MODAL
      =================================================== */}

      <Modal
        visible={isGroupDeleteConfirmationOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isApplyingSelection) {
            setIsGroupDeleteConfirmationOpen(false);
            setBlockMembersError(null);
          }
        }}
      >
        <View className="flex-1 items-center justify-center bg-black/60 px-5">
          <View
            className="w-full max-w-sm rounded-3xl border p-5"
            style={{
              backgroundColor: isDark
                ? COLORS.darkCard
                : COLORS.lightModal,
              borderColor: isDark
                ? COLORS.darkBorder
                : COLORS.lightBorder,
            }}
          >
            <Text
              className="text-base font-bold"
              style={{ color: textColor }}
            >
              Remove {selectedEntityIds.length}{" "}
              {selectedEntityIds.length === 1 ? "group" : "groups"}?
            </Text>

            <Text
              className="mt-2 text-sm leading-6"
              style={{ color: mutedColor }}
            >
              This removes these groups from your account only. It does
              not delete the group or affect other members.
            </Text>

            {blockMembersError && (
              <Text className="mt-3 text-sm text-red-500">
                {blockMembersError}
              </Text>
            )}

            <View className="mt-5 flex-row justify-end gap-3">
              <Pressable
                disabled={isApplyingSelection}
                onPress={() => {
                  setIsGroupDeleteConfirmationOpen(false);
                  setBlockMembersError(null);
                }}
                className="rounded-xl px-4 py-3"
              >
                <Text
                  className="text-sm font-semibold"
                  style={{ color: mutedColor }}
                >
                  Cancel
                </Text>
              </Pressable>

              <ActionButton
                title="Remove groups"
                onPress={() => void confirmDeleteGroups()}
                backgroundColor={COLORS.red}
                disabled={selectedEntityIds.length === 0}
                loading={isApplyingSelection}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================
          PROFILE MODAL
      =================================================== */}

      <Modal
        visible={Boolean(profileChat)}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileChat(null)}
      >
        <Pressable
          className="flex-1 items-center justify-center bg-black/60 px-5"
          onPress={() => setProfileChat(null)}
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border p-6"
            style={{
              backgroundColor: isDark
                ? COLORS.darkCard
                : COLORS.lightModal,
              borderColor: isDark
                ? COLORS.darkBorder
                : COLORS.lightBorder,
            }}
          >
            {/* PROFILE HEADER */}

            <View className="flex-row items-start justify-between">
              <View className="flex-1">
                <Text
                  className="text-base font-bold"
                  style={{ color: textColor }}
                >
                  {profileChat?.kind === "group"
                    ? "Group details"
                    : "Member profile"}
                </Text>

                <Text
                  className="mt-1 text-xs"
                  style={{ color: mutedColor }}
                >
                  {profileChat?.kind === "group"
                    ? "Group conversation"
                    : profileStatus}
                </Text>
              </View>

              <Pressable
                onPress={() => setProfileChat(null)}
                className="h-9 w-9 items-center justify-center rounded-full"
                style={{
                  backgroundColor: cardColor,
                }}
              >
                <X size={18} color={mutedColor} />
              </Pressable>
            </View>

            {/* PROFILE AVATAR */}

            <View className="mt-6 items-center">
              {profileAvatarUrl ? (
                <Pressable
                  onPress={() =>
                    setExpandedPhoto({
                      url: profileAvatarUrl,
                      name: profileChat?.title ?? "",
                    })
                  }
                >
                  <Avatar
                    name={profileChat?.title ?? ""}
                    url={profileAvatarUrl}
                    size="large"
                    isDark={isDark}
                  />
                </Pressable>
              ) : (
                <Avatar
                  name={profileChat?.title ?? ""}
                  size="large"
                  isDark={isDark}
                />
              )}

              <Text
                className="mt-3 text-lg font-bold"
                style={{ color: textColor }}
              >
                {profileChat?.title}
              </Text>
            </View>

            {/* PROFILE DETAILS */}

            <View
              className="mt-5 rounded-2xl p-4"
              style={{
                backgroundColor: backgroundColor,
              }}
            >
              {profileChat?.kind === "group" ? (
                <>
                  <Text
                    className="text-xs"
                    style={{ color: mutedColor }}
                  >
                    Description
                  </Text>

                  <Text
                    className="mt-1 text-sm"
                    style={{ color: textColor }}
                  >
                    {profileChat.subtitle || "No group description"}
                  </Text>

                  <Text
                    className="mt-4 text-xs"
                    style={{ color: mutedColor }}
                  >
                    Members
                  </Text>

                  <Text
                    className="mt-1 text-sm"
                    style={{ color: textColor }}
                  >
                    {profileStatus}
                  </Text>
                </>
              ) : (
                <>
                  <Text
                    className="text-xs"
                    style={{ color: mutedColor }}
                  >
                    Email
                  </Text>

                  <Text
                    className="mt-1 text-sm"
                    style={{ color: textColor }}
                  >
                    {profileChat?.subtitle || "No email available"}
                  </Text>

                  {profileChat?.phoneNumber && (
                    <>
                      <Text
                        className="mt-4 text-xs"
                        style={{ color: mutedColor }}
                      >
                        Phone
                      </Text>

                      <Text
                        className="mt-1 text-sm"
                        style={{ color: textColor }}
                      >
                        {profileChat.phoneNumber}
                      </Text>
                    </>
                  )}

                  <Text
                    className="mt-4 text-xs"
                    style={{ color: mutedColor }}
                  >
                    Status
                  </Text>

                  <Text
                    className="mt-1 text-sm"
                    style={{ color: textColor }}
                  >
                    {profileStatus}
                  </Text>
                </>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ===================================================
          ENLARGED PROFILE PHOTO
      =================================================== */}

      <Modal
        visible={Boolean(expandedPhoto)}
        transparent
        animationType="fade"
        onRequestClose={() => setExpandedPhoto(null)}
      >
        <Pressable
          onPress={() => setExpandedPhoto(null)}
          className="flex-1 items-center justify-center bg-black/90 p-4"
        >
          <Pressable
            onPress={(event) => event.stopPropagation()}
            className="h-4/5 w-full items-center justify-center"
          >
            <Pressable
              onPress={() => setExpandedPhoto(null)}
              className="absolute right-2 top-2 z-10 h-10 w-10 items-center justify-center rounded-full bg-black/60"
            >
              <X size={22} color="#FFFFFF" />
            </Pressable>

            {expandedPhoto?.url && (
              <Image
                source={{ uri: expandedPhoto.url }}
                resizeMode="contain"
                style={{
                  width: "100%",
                  height: "100%",
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}