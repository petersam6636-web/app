
"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  View,
  Text,
  useWindowDimensions,
  AppState,
  type AppStateStatus,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import NetInfo from "@react-native-community/netinfo";
import { WifiOff } from "lucide-react-native";
import { useRouter } from "expo-router";

import useApp from "@/lib/useApp";
import { supabase } from "@/lib/supabase-client";
import { playReceivedSound, unlockSound } from "@/components/playSound";
import { usePresence } from "@/hooks/usePresence";
import { useTyping } from "@/hooks/useTyping";
import { buildTypingChannelKey } from "@/hooks/userTyping";

import {
  getThemeSnapshot,
  subscribeToTheme,
  setAppTheme,
} from "@/lib/theme";

import {
  getConversation,
  getGroupConversation,
  getGroupReadMessageIds,
  addGroupMembers,
  getGroupMembershipsForUser,
  getMembersForUser,
  getMessageAttachments,
  getRecentConversationSummaries,
  getUnreadConversationSummaries,
  hydrateRealtimeMessage,
  markGroupConversationAsRead,
  markConversationMessagesRead,
  sendConversationMessage,
  sendGroupMessage,
  deleteConversationMessage,
  forwardMessages,
} from "@/lib/conversation-service";

import { decodeMessageContent } from "@/lib/message-format";

import {
  getAdminMessages,
  markAdminMessagesRead,
} from "@/lib/admin-message-service";

import { createGroup } from "@/lib/actions/createGroup";
import { updateCurrentProfile } from "@/lib/profile-service";

import {
  blockGroups,
  blockMemebers,
  deleteGroups,
  permanentlyDeleteMembers,
  restoreMembers,
  restoreGroups,
} from "@/lib/member-management";

import type {
  AdminMessageRead,
  ConversationGroup,
  ForwardMessagesResult,
  Member,
  Message,
} from "@/types";

import type { ChatInputPayload } from "@/components/ChatInput";

import BottomNavigation from "@/components/BottomNavigation";
import LeftPanel from "./LeftPanel";
import RightPanel from "./RightPanel";

import type {
  ChatPreferences,
  ChatListItem,
  ChatMessageItem,
  ChatTheme,
  ChatView,
  HomePageProps,
} from "./chat.types";

const DEFAULT_PREFERENCES: ChatPreferences = {
  desktopNotifications: false,
  soundNotifications: true,
  readReceipts: true,
  showOnlineStatus: true,
};

const LIVE_CHAT_LIST_ERROR = "Live chat list updates are unavailable.";

const LIVE_MESSAGE_ERROR =
  "You’re offline. Connect to the internet to receive live messages.";

const ANNOUNCEMENT_CHAT_ID = "__servenext_announcements__";

const PREFERENCES_KEY = "servenext-chat-preferences";

interface CachedConversation {
  conversationId: string;
  messages: ChatMessageItem[];
  fetchedAt: number;
}

interface ChatActivity {
  lastMessageAt: string;
  preview: string;
}

interface MemberCollections {
  members: Member[];
  blockedMembers: Member[];
}

type MemberCollectionAction =
  | { type: "block"; memberIds: string[] }
  | { type: "delete"; memberIds: string[] }
  | { type: "restore"; memberIds: string[] };

function updateMemberCollections(
  current: MemberCollections,
  action: MemberCollectionAction
): MemberCollections {
  const memberIds = new Set(action.memberIds);

  if (action.type === "delete") {
    return {
      ...current,
      blockedMembers: current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
    };
  }

  if (action.type === "restore") {
    const restoredMembers = current.blockedMembers
      .filter((member) => memberIds.has(member.user_id))
      .map((member) => ({ ...member, block: false, deleted: false }));

    return {
      members: [
        ...current.members.filter(
          (member) => !memberIds.has(member.user_id)
        ),
        ...restoredMembers,
      ],
      blockedMembers: current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
    };
  }

  const newlyBlocked = current.members
    .filter((member) => memberIds.has(member.user_id))
    .map((member) => ({ ...member, block: true, deleted: false }));

  return {
    members: current.members.filter(
      (member) => !memberIds.has(member.user_id)
    ),
    blockedMembers: [
      ...current.blockedMembers.filter(
        (member) => !memberIds.has(member.user_id)
      ),
      ...newlyBlocked,
    ],
  };
}

function toChatActivity(message: Message): ChatActivity {
  return {
    lastMessageAt: message.created_at,
    preview:
      message.content?.trim() ||
      (message.attachments.length > 0
        ? "Photo or attachment"
        : "New message"),
  };
}

function latestActivity(
  first?: ChatActivity,
  second?: ChatActivity
): ChatActivity | undefined {
  if (!first) return second;
  if (!second) return first;

  return new Date(second.lastMessageAt).getTime() >
    new Date(first.lastMessageAt).getTime()
    ? second
    : first;
}

function mostRecentMessage(messages: Message[]): Message | undefined {
  return messages.reduce<Message | undefined>(
    (latest, message) =>
      !latest ||
      new Date(message.created_at).getTime() >
        new Date(latest.created_at).getTime()
        ? message
        : latest,
    undefined
  );
}

function isActiveMember(member: Member): boolean {
  return member.block !== true && member.deleted !== true;
}

function isBlockedMember(member: Member): boolean {
  return member.block === true && member.deleted !== true;
}

function isActiveGroup(group: ConversationGroup): boolean {
  return group.block !== true && group.deleted !== true;
}

function isBlockedGroup(group: ConversationGroup): boolean {
  return group.block === true && group.deleted !== true;
}

interface GroupCollections {
  groups: ConversationGroup[];
  blockedGroups: ConversationGroup[];
}

type GroupCollectionAction =
  | { type: "block"; groupIds: string[] }
  | { type: "delete"; groupIds: string[] }
  | { type: "restore"; groupIds: string[] };

function updateGroupCollections(
  current: GroupCollections,
  action: GroupCollectionAction
): GroupCollections {
  const groupIds = new Set(action.groupIds);

  if (action.type === "delete") {
    return {
      groups: current.groups.filter((group) => !groupIds.has(group.id)),
      blockedGroups: current.blockedGroups.filter(
        (group) => !groupIds.has(group.id)
      ),
    };
  }

  if (action.type === "restore") {
    const restoredGroups = current.blockedGroups
      .filter((group) => groupIds.has(group.id))
      .map((group) => ({ ...group, block: false, deleted: false }));

    return {
      groups: [
        ...current.groups.filter((group) => !groupIds.has(group.id)),
        ...restoredGroups,
      ],
      blockedGroups: current.blockedGroups.filter(
        (group) => !groupIds.has(group.id)
      ),
    };
  }

  const newlyBlocked = current.groups
    .filter((group) => groupIds.has(group.id))
    .map((group) => ({ ...group, block: true, deleted: false }));

  return {
    groups: current.groups.filter((group) => !groupIds.has(group.id)),
    blockedGroups: [
      ...current.blockedGroups.filter((group) => !groupIds.has(group.id)),
      ...newlyBlocked,
    ],
  };
}

function toChatMessage(
  message: Message,
  currentUserId: string,
  isGroupConversation = false
): ChatMessageItem | null {
  const isMine = message.sender_id === currentUserId;

  if (isMine ? message.user_delete : message.link_delete) {
    return null;
  }

  return {
    ...message,
    id: message.id,
    sender_id: message.sender_id,
    content: message.content,
    attachments: getMessageAttachments(message),
    created_at: message.created_at,
    delivery_status: isGroupConversation
      ? undefined
      : message.is_read
        ? "read"
        : undefined,
    sender_name: message.name ?? null,
  };
}

function toVisibleChatMessages(
  messages: Message[],
  currentUserId: string,
  isGroupConversation = false
): ChatMessageItem[] {
  return messages
    .map((message) =>
      toChatMessage(message, currentUserId, isGroupConversation)
    )
    .filter((message): message is ChatMessageItem => message !== null);
}

function toAnnouncementChatMessage(
  announcement: AdminMessageRead
): ChatMessageItem {
  return {
    id: announcement.id,
    conversation_id: ANNOUNCEMENT_CHAT_ID,
    sender_id: process.env.EXPO_PUBLIC_ADMIN_ID ?? "servenext-admin",
    name: "ServeNext",
    content: announcement.content,
    text_alignment: announcement.text_alignment,
    text_bold: announcement.text_bold,
    text_italic: announcement.text_italic,
    text_runs: announcement.text_runs,
    attachments: announcement.attachments,
    user_delete: false,
    link_delete: false,
    is_read: announcement.is_read,
    created_at: announcement.created_at,
    sender_name: "ServeNext",
  };
}

function applyGroupReadStatuses(
  messages: ChatMessageItem[],
  senderId: string,
  readMessageIds: ReadonlySet<string>
): ChatMessageItem[] {
  return messages.map((message) =>
    message.sender_id === senderId
      ? {
          ...message,
          delivery_status: readMessageIds.has(message.id) ? "read" : "sent",
        }
      : message
  );
}

export default function HomePage({
  authenticatedUserId,
  currentUser: initialCurrentUser,
  members: initialMembers,
  groups: initialGroups,
  membersError: initialMembersError,
  initialTheme,
  initialView = "conversation",
}: HomePageProps) {
  const { setAuthenticatedId } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const isLargeScreen = width >= 768;

  const [isOnline, setIsOnline] = useState(true);

  const [unreadSummaries, setUnreadSummaries] = useState<
    Awaited<ReturnType<typeof getUnreadConversationSummaries>>
  >({});

  const [adminMessageReads, setAdminMessageReads] = useState<
    AdminMessageRead[]
  >([]);

  const [adminMessagesError, setAdminMessagesError] = useState<string | null>(
    null
  );

  const [unreadError, setUnreadError] = useState<string | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);

  const [members, setMembers] = useState(() =>
    initialMembers.filter(isActiveMember)
  );

  const [blockedMembers, setBlockedMembers] = useState(() =>
    initialMembers.filter(isBlockedMember)
  );

  const memberCollections = useMemo(
    () => ({ members, blockedMembers }),
    [members, blockedMembers]
  );

  const [optimisticMemberCollections, setOptimisticMemberCollections] =
    useState(memberCollections);

  useEffect(() => {
    setOptimisticMemberCollections(memberCollections);
  }, [memberCollections]);

  const visibleMembers = optimisticMemberCollections.members;
  const visibleBlockedMembers = optimisticMemberCollections.blockedMembers;

  const [groups, setGroups] = useState(() =>
    initialGroups.filter(isActiveGroup)
  );

  const [blockedGroups, setBlockedGroups] = useState(() =>
    initialGroups.filter(isBlockedGroup)
  );

  const groupCollections = useMemo(
    () => ({ groups, blockedGroups }),
    [groups, blockedGroups]
  );

  const [optimisticGroupCollections, setOptimisticGroupCollections] =
    useState(groupCollections);

  useEffect(() => {
    setOptimisticGroupCollections(groupCollections);
  }, [groupCollections]);

  const visibleGroups = optimisticGroupCollections.groups;
  const visibleBlockedGroups = optimisticGroupCollections.blockedGroups;

  const availableGroups = useMemo(
    () => [...visibleGroups, ...visibleBlockedGroups],
    [visibleGroups, visibleBlockedGroups]
  );

  const [currentUser, setCurrentUser] = useState(initialCurrentUser);

  const [groupMemberIdsById, setGroupMemberIdsById] = useState<
    Record<string, string[]>
  >({});

  const [groupMembersError, setGroupMembersError] = useState<string | null>(
    null
  );

  const [membersError, setMembersError] = useState<string | null>(
    initialMembersError
  );

  const [isRefreshingMembers, setIsRefreshingMembers] = useState(false);

  const [chatActivity, setChatActivity] = useState<
    Record<string, ChatActivity>
  >({});

  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);

  const selectedChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);

  const [showDeleteHint, setShowDeleteHint] = useState(false);

  const deleteHintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const seenIncomingMessageIds = useRef(new Set<string>());

  const [preferences, setPreferences] =
    useState<ChatPreferences>(DEFAULT_PREFERENCES);

  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  const [notificationError, setNotificationError] = useState<string | null>(
    null
  );

  const loadMemberData = useCallback(async () => {
    const result = await getMembersForUser(authenticatedUserId);

    setMembers(result.members.filter(isActiveMember));
    setBlockedMembers(result.members.filter(isBlockedMember));
    setGroups(result.groups.filter(isActiveGroup));
    setBlockedGroups(result.groups.filter(isBlockedGroup));
    setMembersError(null);
  }, [authenticatedUserId]);

  const refreshMemberData = useCallback(async () => {
    try {
      await loadMemberData();
    } catch (error) {
      console.error("Could not refresh linked members and groups:", error);
      setMembersError(error instanceof Error ? error.message : String(error));
    }
  }, [loadMemberData]);

  const handleRefreshMembers = useCallback(async () => {
    setIsRefreshingMembers(true);

    try {
      await refreshMemberData();
    } finally {
      setIsRefreshingMembers(false);
    }
  }, [refreshMemberData]);

  const memberUserIds = useMemo(
    () => visibleMembers.map((member) => member.user_id),
    [visibleMembers]
  );

  const blockedMemberUserIds = useMemo(
    () => visibleBlockedMembers.map((member) => member.user_id),
    [visibleBlockedMembers]
  );

  const groupIds = useMemo(
    () => availableGroups.map((group) => group.id),
    [availableGroups]
  );

  const groupMemberUserIds = useMemo(
    () => [...new Set(Object.values(groupMemberIdsById).flat())],
    [groupMemberIdsById]
  );

  const presencePeerUserIds = useMemo(
    () =>
      [...new Set([
        ...memberUserIds,
        ...blockedMemberUserIds,
        ...groupMemberUserIds,
      ])],
    [memberUserIds, blockedMemberUserIds, groupMemberUserIds]
  );

  const presence = usePresence(
    authenticatedUserId,
    presencePeerUserIds,
    preferencesLoaded && preferences.showOnlineStatus
  );

  useEffect(() => {
    let active = true;

    setGroupMembersError(null);
    setGroupMemberIdsById({});

    void getGroupMembershipsForUser(authenticatedUserId, groupIds)
      .then((membersByGroup) => {
        if (active) setGroupMemberIdsById(membersByGroup);
      })
      .catch((error: unknown) => {
        if (!active) return;

        console.error("Could not load group members for presence:", error);

        setGroupMembersError(
          error instanceof Error ? error.message : String(error)
        );
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId, groupIds]);

  const chats: ChatListItem[] = useMemo(() => {
    const memberChats: ChatListItem[] = visibleMembers.map((member) => {
      const unread = unreadSummaries[member.user_id];

      const activity = latestActivity(
        chatActivity[member.user_id],
        unread
          ? {
              lastMessageAt: unread.lastMessageAt,
              preview: unread.preview,
            }
          : undefined
      );

      return {
        id: member.user_id,
        title: member.full_name?.trim() || member.email || "Member",
        subtitle: member.email,
        phoneNumber: member.phone_number ?? null,
        avatarUrl: member.profile_image ?? null,
        kind: "member" as const,
        preview:
          activity?.preview ??
          member.email ??
          member.phone_number ??
          "Linked member",
        unreadCount: unread?.unreadCount ?? 0,
        lastMessageAt: activity?.lastMessageAt ?? null,
        isOnline: presence.onlineUserIds.has(member.user_id),
        lastSeenAt: presence.lastSeenByUserId[member.user_id] ?? null,
      };
    });

    const groupChats: ChatListItem[] = visibleGroups.map((group) => {
      const unread = unreadSummaries[group.id];

      const activity = latestActivity(
        chatActivity[group.id],
        unread
          ? {
              lastMessageAt: unread.lastMessageAt,
              preview: unread.preview,
            }
          : undefined
      );

      const groupMemberIds = groupMemberIdsById[group.id] ?? [];

      const hasLoadedGroupMembers = Object.prototype.hasOwnProperty.call(
        groupMemberIdsById,
        group.id
      );

      const isCurrentUserOnline =
        groupMemberIds.includes(authenticatedUserId) &&
        preferencesLoaded &&
        preferences.showOnlineStatus &&
        !presence.ownStatusError;

      return {
        id: group.id,
        title: group.name,
        subtitle: group.description ?? null,
        avatarUrl: group.group_logo ?? null,
        kind: "group" as const,
        createdBy: group.created_by,
        preview:
          activity?.preview ?? group.description ?? "Group conversation",
        lastMessageAt: activity?.lastMessageAt ?? group.created_at ?? null,
        unreadCount: unread?.unreadCount ?? 0,
        membersCount: hasLoadedGroupMembers
          ? groupMemberIds.length
          : undefined,
        onlineMembersCount:
          !hasLoadedGroupMembers || groupMembersError
            ? undefined
            : groupMemberIds.filter((memberId) =>
                presence.onlineUserIds.has(memberId)
              ).length + (isCurrentUserOnline ? 1 : 0),
      };
    });

    const latestAnnouncement =
      adminMessageReads[adminMessageReads.length - 1];

    const announcementChat: ChatListItem = {
      id: ANNOUNCEMENT_CHAT_ID,
      title: "Announcements",
      subtitle: "Updates from ServeNext",
      avatarUrl: null,
      kind: "announcement",
      preview:
        latestAnnouncement?.content?.trim() ||
        (latestAnnouncement?.attachments.length
          ? "Photo or attachment"
          : adminMessagesError || "Messages from ServeNext"),
      unreadCount: adminMessageReads.filter((message) => !message.is_read)
        .length,
      lastMessageAt: latestAnnouncement?.created_at ?? null,
    };

    return [...memberChats, ...groupChats, announcementChat].sort(
      (left, right) => {
        const leftHasUnread = (left.unreadCount ?? 0) > 0;
        const rightHasUnread = (right.unreadCount ?? 0) > 0;

        if (leftHasUnread !== rightHasUnread) {
          return leftHasUnread ? -1 : 1;
        }

        const activityDifference =
          new Date(right.lastMessageAt ?? 0).getTime() -
          new Date(left.lastMessageAt ?? 0).getTime();

        if (activityDifference !== 0) return activityDifference;

        return (right.unreadCount ?? 0) - (left.unreadCount ?? 0);
      }
    );
  }, [
    visibleMembers,
    visibleGroups,
    groupMemberIdsById,
    authenticatedUserId,
    preferencesLoaded,
    preferences.showOnlineStatus,
    presence.onlineUserIds,
    presence.ownStatusError,
    groupMembersError,
    unreadSummaries,
    chatActivity,
    adminMessageReads,
    adminMessagesError,
    presence.lastSeenByUserId,
  ]);

  const blockedChats: ChatListItem[] = useMemo(
    () =>
      visibleBlockedMembers.map((member) => {
        const unread = unreadSummaries[member.user_id];

        const activity = latestActivity(
          chatActivity[member.user_id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );

        return {
          id: member.user_id,
          title: member.full_name?.trim() || member.email || "Member",
          subtitle: member.email,
          phoneNumber: member.phone_number ?? null,
          avatarUrl: member.profile_image ?? null,
          kind: "member" as const,
          preview: activity?.preview ?? member.email ?? "Member",
          unreadCount: unread?.unreadCount ?? 0,
          lastMessageAt: activity?.lastMessageAt ?? null,
          isOnline: presence.onlineUserIds.has(member.user_id),
          lastSeenAt: presence.lastSeenByUserId[member.user_id] ?? null,
        };
      }),
    [
      visibleBlockedMembers,
      unreadSummaries,
      chatActivity,
      presence.onlineUserIds,
      presence.lastSeenByUserId,
    ]
  );

  const blockedGroupChats: ChatListItem[] = useMemo(
    () =>
      visibleBlockedGroups.map((group) => {
        const unread = unreadSummaries[group.id];

        const activity = latestActivity(
          chatActivity[group.id],
          unread
            ? {
                lastMessageAt: unread.lastMessageAt,
                preview: unread.preview,
              }
            : undefined
        );

        const groupMemberIds = groupMemberIdsById[group.id] ?? [];

        const hasLoadedGroupMembers = Object.prototype.hasOwnProperty.call(
          groupMemberIdsById,
          group.id
        );

        const isCurrentUserOnline =
          groupMemberIds.includes(authenticatedUserId) &&
          preferencesLoaded &&
          preferences.showOnlineStatus &&
          !presence.ownStatusError;

        return {
          id: group.id,
          title: group.name,
          subtitle: group.description ?? null,
          avatarUrl: group.group_logo ?? null,
          kind: "group" as const,
          createdBy: group.created_by,
          preview:
            activity?.preview ?? group.description ?? "Group conversation",
          lastMessageAt: activity?.lastMessageAt ?? group.created_at ?? null,
          unreadCount: unread?.unreadCount ?? 0,
          membersCount: hasLoadedGroupMembers
            ? groupMemberIds.length
            : undefined,
          onlineMembersCount:
            !hasLoadedGroupMembers || groupMembersError
              ? undefined
              : groupMemberIds.filter((memberId) =>
                  presence.onlineUserIds.has(memberId)
                ).length + (isCurrentUserOnline ? 1 : 0),
        };
      }),
    [
      visibleBlockedGroups,
      unreadSummaries,
      chatActivity,
      groupMemberIdsById,
      authenticatedUserId,
      preferencesLoaded,
      preferences.showOnlineStatus,
      presence.ownStatusError,
      presence.onlineUserIds,
      groupMembersError,
    ]
  );

  const isLoadingChats = false;
  const chatsError = membersError;

  const [activeView, setActiveView] = useState<ChatView>(initialView);

  const [leftPanelOverlayOpen, setLeftPanelOverlayOpen] = useState(false);
  const [rightPanelOverlayOpen, setRightPanelOverlayOpen] = useState(false);

  const [theme, setTheme] = useState<ChatTheme>(initialTheme);

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationUserId, setConversationUserId] = useState<string | null>(
    null
  );

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const messagesRef = useRef(messages);
  const messageCacheRef = useRef(new Map<string, CachedConversation>());

  const isRealtimeOffline =
    !isOnline ||
    unreadError === LIVE_CHAT_LIST_ERROR ||
    activityError === LIVE_CHAT_LIST_ERROR ||
    messagesError === LIVE_MESSAGE_ERROR;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const refreshGroupReadStatuses = useCallback(async () => {
    const ownMessageIds = messagesRef.current
      .filter((message) => message.sender_id === authenticatedUserId)
      .map((message) => message.id);

    if (ownMessageIds.length === 0) return;

    const queriedMessageIds = new Set(ownMessageIds);

    const readMessageIds = await getGroupReadMessageIds(
      ownMessageIds,
      authenticatedUserId
    );

    setMessages((current) =>
      current.map((message) =>
        message.sender_id === authenticatedUserId &&
        queriedMessageIds.has(message.id)
          ? {
              ...message,
              delivery_status: readMessageIds.has(message.id)
                ? "read"
                : "sent",
            }
          : message
      )
    );
  }, [authenticatedUserId]);

  const selectedChatKindForCache =
    chats.find((chat) => chat.id === selectedChatId)?.kind ??
    blockedChats.find((chat) => chat.id === selectedChatId)?.kind ??
    blockedGroupChats.find((chat) => chat.id === selectedChatId)?.kind ??
    "member";

  useEffect(() => {
    if (!selectedChatId || conversationUserId !== selectedChatId) return;

    const cache = messageCacheRef.current;

    const cacheKey =
      `${authenticatedUserId}:${selectedChatKindForCache}:${selectedChatId}`;

    const cachedConversation = cache.get(cacheKey);

    if (cachedConversation) {
      cache.set(cacheKey, {
        ...cachedConversation,
        messages,
        fetchedAt: Date.now(),
      });
    }

    if (cache.size > 20) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }, [
    authenticatedUserId,
    selectedChatKindForCache,
    selectedChatId,
    conversationUserId,
    messages,
  ]);

  useEffect(() => {
    setAuthenticatedId(authenticatedUserId);
  }, [authenticatedUserId, setAuthenticatedId]);

  // React Native replacement for browser online/offline events.
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setIsOnline(
        Boolean(state.isConnected) && state.isInternetReachable !== false
      );
    });

    return unsubscribe;
  }, []);

  // React Native replacement for browser focus and visibility events.
  useEffect(() => {
    let appState = (AppState.currentState ??
      "active") as AppStateStatus;

    const subscription = AppState.addEventListener("change", (nextState) => {
      const becameActive =
        appState.match(/inactive|background/) &&
        nextState === "active";

      appState = nextState;

      if (becameActive) {
        void getUnreadConversationSummaries(authenticatedUserId)
          .then(setUnreadSummaries)
          .catch((error) => {
            console.error("Could not refresh unread summaries:", error);
          });

        void getRecentConversationSummaries(authenticatedUserId)
          .then((summaries) => {
            setChatActivity((current) => ({
              ...current,
              ...summaries,
            }));
          })
          .catch((error) => {
            console.error("Could not refresh chat activity:", error);
          });
      }
    });

    return () => subscription.remove();
  }, [authenticatedUserId]);

  useEffect(() => {
    const unlockAudio = () => {
      void unlockSound().catch((error: unknown) => {
        console.error("Could not enable chat sounds:", error);
      });
    };

    // Native UI interaction will unlock sound through its first press.
    // This effect also attempts the sound setup when this screen mounts.
    unlockAudio();

    return () => {
      if (deleteHintTimer.current !== null) {
        clearTimeout(deleteHintTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    void getUnreadConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        if (active) {
          setUnreadSummaries(summaries);
          setUnreadError(null);
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load unread message counts:", error);

        if (active) {
          setUnreadError(
            error instanceof Error ? error.message : String(error)
          );
        }
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    let active = true;

    void getAdminMessages(authenticatedUserId)
      .then((messagesForUser) => {
        if (!active) return;

        setAdminMessageReads((current) => {
          const alreadyReadIds = new Set(
            current.filter((message) => message.is_read).map(({ id }) => id)
          );

          return messagesForUser.map((message) =>
            alreadyReadIds.has(message.id)
              ? { ...message, is_read: true }
              : message
          );
        });

        const announcementMessages =
          messagesForUser.map(toAnnouncementChatMessage);

        messageCacheRef.current.set(
          `${authenticatedUserId}:announcement:${ANNOUNCEMENT_CHAT_ID}`,
          {
            conversationId: ANNOUNCEMENT_CHAT_ID,
            messages: announcementMessages,
            fetchedAt: Date.now(),
          }
        );

        setAdminMessagesError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;

        console.error("Could not load announcements:", error);

        setAdminMessagesError(
          error instanceof Error ? error.message : String(error)
        );
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const refresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);

      refreshTimer = setTimeout(() => {
        if (active) void refreshMemberData();
      }, 100);
    };

    const channel = supabase
      .channel(`linked-members:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "links",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "links",
          filter: `link_user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_groups",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refresh
      )
      .subscribe((status) => {
        if (active && status === "SUBSCRIBED") {
          void refreshMemberData();
        }
      });

    return () => {
      active = false;

      if (refreshTimer) clearTimeout(refreshTimer);

      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, refreshMemberData]);

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshSummaries = () => {
      void getUnreadConversationSummaries(authenticatedUserId)
        .then((summaries) => {
          if (!active) return;

          setUnreadSummaries(summaries);
          setUnreadError(null);
        })
        .catch((error: unknown) => {
          if (!active) return;

          console.error("Failed to refresh unread message counts:", error);

          setUnreadError(
            error instanceof Error ? error.message : String(error)
          );
        });

      void getRecentConversationSummaries(authenticatedUserId)
        .then((summaries) => {
          if (!active) return;

          setChatActivity((current) => {
            const next = { ...current };

            for (const [chatId, summary] of Object.entries(summaries)) {
              const latest = latestActivity(current[chatId], summary);

              if (latest) next[chatId] = latest;
            }

            return next;
          });

          setActivityError(null);
        })
        .catch((error: unknown) => {
          if (!active) return;

          console.error(
            "Failed to refresh recent conversation activity:",
            error
          );

          setActivityError(
            error instanceof Error ? error.message : String(error)
          );
        });
    };

    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);

      refreshTimer = setTimeout(refreshSummaries, 200);
    };

    const channel = supabase
      .channel(`chat-list:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
        },
        (payload) => {
          const incomingMessage = payload.new;

          if (
            typeof incomingMessage !== "object" ||
            incomingMessage === null ||
            !("sender_id" in incomingMessage) ||
            typeof incomingMessage.sender_id !== "string" ||
            incomingMessage.sender_id === authenticatedUserId
          ) {
            return;
          }

          const messageId =
            "id" in incomingMessage && typeof incomingMessage.id === "string"
              ? incomingMessage.id
              : null;

          const isNewMessage =
            !messageId ||
            !seenIncomingMessageIds.current.has(messageId);

          const incomingConversationId =
            "conversation_id" in incomingMessage &&
            typeof incomingMessage.conversation_id === "string"
              ? incomingMessage.conversation_id
              : null;

          if (incomingConversationId) {
            const isGroupMessage = availableGroups.some(
              (group) => group.id === incomingConversationId
            );

            const chatId =
              isGroupMessage || !incomingMessage.sender_id
                ? incomingConversationId
                : incomingMessage.sender_id;

            const cacheKey =
              `${authenticatedUserId}:${isGroupMessage ? "group" : "member"}:${chatId}`;

            const cachedConversation = messageCacheRef.current.get(cacheKey);

            if (cachedConversation) {
              messageCacheRef.current.set(cacheKey, {
                ...cachedConversation,
                fetchedAt: 0,
              });
            }
          }

          if (messageId && isNewMessage) {
            const seenIds = seenIncomingMessageIds.current;

            if (seenIds.size >= 100) {
              const oldestId = seenIds.values().next().value;

              if (oldestId) seenIds.delete(oldestId);
            }

            seenIds.add(messageId);
          }

          if (isNewMessage && preferences.soundNotifications) {
            void playReceivedSound().catch((error: unknown) => {
              console.error(
                "Could not play the received-message sound:",
                error
              );
            });
          }

          // Expo notifications replace browser desktop notifications.
          if (
            isNewMessage &&
            preferences.desktopNotifications &&
            AppState.currentState !== "active"
          ) {
            const group = availableGroups.find(
              (candidate) => candidate.id === incomingConversationId
            );

            const member = visibleMembers.find(
              (candidate) =>
                candidate.user_id === incomingMessage.sender_id
            );

            const senderName =
              "name" in incomingMessage &&
              typeof incomingMessage.name === "string"
                ? incomingMessage.name.trim()
                : "";

            const content =
              "content" in incomingMessage &&
              typeof incomingMessage.content === "string"
                ? decodeMessageContent(incomingMessage.content).content.trim()
                : "";

            const attachments =
              "attachments" in incomingMessage &&
              Array.isArray(incomingMessage.attachments)
                ? incomingMessage.attachments
                : [];

            const body =
              content ||
              (attachments.length > 0
                ? "Photo or attachment"
                : "New message");

            void Notifications.scheduleNotificationAsync({
              content: {
                title:
                  group?.name ||
                  member?.full_name?.trim() ||
                  senderName ||
                  "New message",
                body,
                data: {
                  chatId: group?.id ?? incomingMessage.sender_id,
                },
              },
              trigger: null,
            }).catch((error) => {
              console.error("Could not show a new-message notification:", error);
            });
          }

          scheduleRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_message_reads",
        },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversation_message_reads",
        },
        scheduleRefresh
      )
      .subscribe((status) => {
        if (!active) return;

        if (status === "SUBSCRIBED") {
          setUnreadError((current) =>
            current === LIVE_CHAT_LIST_ERROR ? null : current
          );

          setActivityError((current) =>
            current === LIVE_CHAT_LIST_ERROR ? null : current
          );

          scheduleRefresh();
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setUnreadError(LIVE_CHAT_LIST_ERROR);
          setActivityError(LIVE_CHAT_LIST_ERROR);
        }
      });

    return () => {
      active = false;

      if (refreshTimer) clearTimeout(refreshTimer);

      void supabase.removeChannel(channel);
    };
  }, [
    authenticatedUserId,
    preferences.desktopNotifications,
    preferences.soundNotifications,
    availableGroups,
    visibleMembers,
    selectedChatId,
  ]);

  useEffect(() => {
    let active = true;

    void getRecentConversationSummaries(authenticatedUserId)
      .then((summaries) => {
        if (!active) return;

        setChatActivity((current) => {
          const next = { ...current };

          for (const [chatId, summary] of Object.entries(summaries)) {
            const latest = latestActivity(current[chatId], summary);

            if (latest) next[chatId] = latest;
          }

          return next;
        });

        setActivityError(null);
      })
      .catch((error: unknown) => {
        console.error("Failed to load recent conversation activity:", error);

        if (active) {
          setActivityError(
            error instanceof Error ? error.message : String(error)
          );
        }
      });

    return () => {
      active = false;
    };
  }, [authenticatedUserId]);

  useEffect(() => {
    const syncTheme = () => setTheme(getThemeSnapshot());

    return subscribeToTheme(syncTheme);
  }, []);

  // Restore saved preferences from native device storage.
  useEffect(() => {
    let active = true;

    const restorePreferences = async () => {
      try {
        const savedPreferences = await AsyncStorage.getItem(PREFERENCES_KEY);

        if (savedPreferences && active) {
          const parsed: unknown = JSON.parse(savedPreferences);

          if (typeof parsed === "object" && parsed !== null) {
            const saved = parsed as Partial<ChatPreferences>;

            setPreferences((previous) => ({
              ...previous,
              desktopNotifications:
                saved.desktopNotifications === true,
              soundNotifications:
                typeof saved.soundNotifications === "boolean"
                  ? saved.soundNotifications
                  : previous.soundNotifications,
              readReceipts:
                typeof saved.readReceipts === "boolean"
                  ? saved.readReceipts
                  : previous.readReceipts,
              showOnlineStatus:
                typeof saved.showOnlineStatus === "boolean"
                  ? saved.showOnlineStatus
                  : previous.showOnlineStatus,
            }));
          }
        }
      } catch {
        // Keep defaults if saved preferences cannot be read.
      } finally {
        if (active) setPreferencesLoaded(true);
      }
    };

    void restorePreferences();

    return () => {
      active = false;
    };
  }, []);

  const selectedChat =
    chats.find((chat) => chat.id === selectedChatId) ??
    blockedChats.find((chat) => chat.id === selectedChatId) ??
    blockedGroupChats.find((chat) => chat.id === selectedChatId) ??
    null;

  const typingPeerIds =
    selectedChat?.kind === "group"
      ? groupMemberIdsById[selectedChat.id] ?? []
      : selectedChat?.kind === "member"
        ? [selectedChat.id]
        : [];

  const typingChannelKey = buildTypingChannelKey(
    authenticatedUserId,
    selectedChat?.id ?? null,
    selectedChat?.kind
  );

  const { typingUserIds, setTyping } = useTyping(
    authenticatedUserId,
    typingChannelKey,
    typingPeerIds
  );

  const updateChatActivity = useCallback(
    (chatId: string, message: Message | undefined) => {
      setChatActivity((current) => {
        if (!message) {
          if (!current[chatId]) return current;

          const next = { ...current };
          delete next[chatId];

          return next;
        }

        const activity = toChatActivity(message);
        const latest = latestActivity(current[chatId], activity);

        return latest ? { ...current, [chatId]: latest } : current;
      });
    },
    []
  );

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshAnnouncements = () => {
      if (refreshTimer !== null) clearTimeout(refreshTimer);

      refreshTimer = setTimeout(() => {
        refreshTimer = null;

        void getAdminMessages(authenticatedUserId)
          .then((announcementRows) => {
            if (!active) return;

            setAdminMessageReads(announcementRows);

            const announcementMessages =
              announcementRows.map(toAnnouncementChatMessage);

            messageCacheRef.current.set(
              `${authenticatedUserId}:announcement:${ANNOUNCEMENT_CHAT_ID}`,
              {
                conversationId: ANNOUNCEMENT_CHAT_ID,
                messages: announcementMessages,
                fetchedAt: Date.now(),
              }
            );

            updateChatActivity(
              ANNOUNCEMENT_CHAT_ID,
              mostRecentMessage(announcementMessages)
            );

            setAdminMessagesError(null);

            if (selectedChatIdRef.current === ANNOUNCEMENT_CHAT_ID) {
              setMessages(announcementMessages);
              setMessagesError(null);
            }
          })
          .catch((error: unknown) => {
            if (!active) return;

            console.error("Could not refresh announcements:", error);

            const errorMessage =
              error instanceof Error ? error.message : String(error);

            setAdminMessagesError(errorMessage);

            if (selectedChatIdRef.current === ANNOUNCEMENT_CHAT_ID) {
              setMessagesError(errorMessage);
            }
          });
      }, 120);
    };

    const channel = supabase
      .channel(`admin-announcements:${authenticatedUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "admin_message_users",
          filter: `user_id=eq.${authenticatedUserId}`,
        },
        refreshAnnouncements
      )
      .subscribe();

    return () => {
      active = false;

      if (refreshTimer !== null) clearTimeout(refreshTimer);

      void supabase.removeChannel(channel);
    };
  }, [authenticatedUserId, updateChatActivity]);

  const handleSelectChat = useCallback(
    (chatId: string) => {
      setSelectedChatId(chatId);
      setActiveView("conversation");
    },
    []
  );

  const handleSendMessage = useCallback(
    async (recipientUserId: string, payload: ChatInputPayload) => {
      const chat = chats.find((item) => item.id === recipientUserId);

      if (!chat) {
        throw new Error("This conversation is no longer available.");
      }

      if (chat.kind === "group") {
        await sendGroupMessage(
          {
            conversation_id: chat.id,
            member_ids: groupMemberIdsById[chat.id] ?? [],
            content: payload.content.trim() || null,
            text_alignment: payload.text_alignment,
            text_bold: payload.text_bold,
            text_italic: payload.text_italic,
            text_runs: payload.text_runs,
            name: currentUser.name,
            attachments: undefined,
          },
          payload.attachments
        );
        return;
      }

      await sendConversationMessage(
        chat.id,
        authenticatedUserId,
        payload,
        currentUser.name
      );
    },
    [
      authenticatedUserId,
      chats,
      currentUser.name,
      groupMemberIdsById,
    ]
  );

  const handleDeleteMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      mode: "for-me" | "permanently"
    ) => {
      await deleteConversationMessage(
        conversationId,
        messageId,
        authenticatedUserId,
        mode
      );
    },
    [authenticatedUserId]
  );

  const handleThemeChange = useCallback((nextTheme: ChatTheme) => {
    setAppTheme(nextTheme);
  }, []);

  const handlePreferencesChange = useCallback(
    async (nextPreferences: ChatPreferences) => {
      setPreferences(nextPreferences);
      await AsyncStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify(nextPreferences)
      );
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    if (isSigningOut) return;

    setIsSigningOut(true);
    setSignOutError(null);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace("/");
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : "We couldn't sign you out. Please try again."
      );
    } finally {
      setIsSigningOut(false);
    }
  }, [isSigningOut, router]);

  const handleNewGroup = useCallback(() => {
    setActiveView("create-group");
  }, []);

  const handleOpenSettings = useCallback(() => {
    setActiveView("settings");
  }, []);

  const handleOpenUpdate = useCallback(() => {
    setActiveView("update");
  }, []);

  const activeBottomTab =
    activeView === "update"
      ? "update"
      : activeView === "settings"
        ? "settings"
        : "home";

  const presenceLoading = presence.isLoading;
  const presenceError = presence.error;
  const ownPresenceError = presence.ownStatusError;
  const presenceNow = presence.now;
  const isConversationReady =
    Boolean(selectedChat) &&
    !isLoadingMessages &&
    Boolean(conversationId || selectedChat?.kind === "announcement");

  return (
    <View
      className="flex-1"
      style={{
        backgroundColor: theme === "dark" ? "#090714" : "#F8F7FC",
      }}
    >
      {isLargeScreen ? (
        <View className="flex-1 flex-row">
          <View className="h-full w-[380px] max-w-[42%] border-r border-[#E8E2F0] dark:border-[#302844]">
            <LeftPanel
              currentUser={currentUser}
              chats={selectedChatId ? chats : chats}
              selectedChatId={selectedChatId}
              theme={theme}
              isLoading={isLoadingChats}
              error={chatsError}
              activityError={activityError}
              unreadError={unreadError}
              onSelectChat={handleSelectChat}
              onNewChat={handleOpenUpdate}
              onNewGroup={handleNewGroup}
              onOpenSettings={handleOpenSettings}
              onOpenUpdate={handleOpenUpdate}
              onRefreshMembers={handleRefreshMembers}
              isRefreshingMembers={isRefreshingMembers}
              onOverlayVisibilityChange={setLeftPanelOverlayOpen}
            />
          </View>

          <View className="flex-1">
            <RightPanel
              currentUser={currentUser}
              chat={selectedChat}
              messages={messages}
              view={activeView}
              theme={theme}
              preferences={preferences}
              showDeleteHint={showDeleteHint}
              typingUserIds={typingUserIds}
              presenceLoading={presenceLoading}
              presenceError={presenceError}
              ownPresenceError={ownPresenceError}
              presenceNow={presenceNow}
              isLoadingMessages={isLoadingMessages}
              messagesError={messagesError}
              isConversationReady={isConversationReady}
              notificationError={notificationError}
              onBack={() => setSelectedChatId(null)}
              onSendMessage={handleSendMessage}
              onTypingChange={setTyping}
              onDeleteMessage={handleDeleteMessage}
              onThemeChange={handleThemeChange}
              onPreferencesChange={handlePreferencesChange}
              onSignOut={() => void handleSignOut()}
              isSigningOut={isSigningOut}
              signOutError={signOutError}
              onOverlayVisibilityChange={setRightPanelOverlayOpen}
            />
          </View>
        </View>
      ) : selectedChat ? (
        <RightPanel
          currentUser={currentUser}
          chat={selectedChat}
          messages={messages}
          view={activeView}
          theme={theme}
          preferences={preferences}
          showDeleteHint={showDeleteHint}
          typingUserIds={typingUserIds}
          presenceLoading={presenceLoading}
          presenceError={presenceError}
          ownPresenceError={ownPresenceError}
          presenceNow={presenceNow}
          isLoadingMessages={isLoadingMessages}
          messagesError={messagesError}
          isConversationReady={isConversationReady}
          notificationError={notificationError}
          onBack={() => setSelectedChatId(null)}
          onSendMessage={handleSendMessage}
          onTypingChange={setTyping}
          onDeleteMessage={handleDeleteMessage}
          onThemeChange={handleThemeChange}
          onPreferencesChange={handlePreferencesChange}
          onSignOut={() => void handleSignOut()}
          isSigningOut={isSigningOut}
          signOutError={signOutError}
          onOverlayVisibilityChange={setRightPanelOverlayOpen}
        />
      ) : (
        <LeftPanel
          currentUser={currentUser}
          chats={chats}
          selectedChatId={selectedChatId}
          theme={theme}
          isLoading={isLoadingChats}
          error={chatsError}
          activityError={activityError}
          unreadError={unreadError}
          onSelectChat={handleSelectChat}
          onNewChat={handleOpenUpdate}
          onNewGroup={handleNewGroup}
          onOpenSettings={handleOpenSettings}
          onOpenUpdate={handleOpenUpdate}
          onRefreshMembers={handleRefreshMembers}
          isRefreshingMembers={isRefreshingMembers}
          onOverlayVisibilityChange={setLeftPanelOverlayOpen}
        />
      )}

      {!leftPanelOverlayOpen && !rightPanelOverlayOpen ? (
        <BottomNavigation
          activeTab={activeBottomTab}
          onHomePress={() => {
            setActiveView("conversation");
            if (!isLargeScreen) setSelectedChatId(null);
          }}
          onUpdatePress={handleOpenUpdate}
          onSettingsPress={handleOpenSettings}
        />
      ) : null}
    </View>
  );
}
