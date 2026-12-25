import React, { useMemo, useRef } from "react";
import {
  FlatList,
  Image,
  Pressable,
  StatusBar,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ArrowLeft,
  CheckCheck,
  Headphones,
  Megaphone,
  Users,
} from "lucide-react-native";

import ChatInput, { type ChatInputPayload } from "@/components/ChatInput";

import type {
  ChatListItem,
  ChatMessageItem,
  ChatPreferences,
  ChatTheme,
  ChatUser,
  ChatView,
} from "./ChatTypes";

interface RightPanelProps {
  currentUser: ChatUser;
  chat: ChatListItem | null;
  messages: ChatMessageItem[];
  view: ChatView;
  theme: ChatTheme;
  preferences: ChatPreferences;
  presenceLoading: boolean;
  presenceError: string | null;
  ownPresenceError: string | null;
  presenceNow: number;
  isLoadingMessages?: boolean;
  messagesError?: string | null;
  isConversationReady?: boolean;
  notificationError?: string | null;
  typingUserIds?: string[];
  showDeleteHint?: boolean;
  onBack: () => void;
  onSendMessage?: (
    recipientUserId: string,
    payload: ChatInputPayload
  ) => Promise<void> | void;
  onTypingChange?: (isTyping: boolean) => void;
  onDeleteMessage?: (
    conversationId: string,
    messageId: string,
    mode: "for-me" | "permanently"
  ) => Promise<void>;
  onForwardMessages?: (
    messageIds: string[],
    recipientIds: string[]
  ) => Promise<unknown>;
  onThemeChange: (theme: ChatTheme) => void;
  onPreferencesChange: (preferences: ChatPreferences) => void;
  onSignOut: () => void;
  isSigningOut: boolean;
  signOutError: string | null;
  onOverlayVisibilityChange?: (open: boolean) => void;
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("en-GH", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function RightPanel({
  currentUser,
  chat,
  messages,
  theme,
  isLoadingMessages = false,
  messagesError,
  isConversationReady = true,
  typingUserIds = [],
  onBack,
  onSendMessage,
  onTypingChange,
  onOverlayVisibilityChange,
}: RightPanelProps) {
  const listRef = useRef<FlatList<ChatMessageItem>>(null);
  const isDark = theme === "dark";
  const background = isDark ? "#090714" : "#F8F7FC";
  const card = isDark ? "#151225" : "#FFFFFF";
  const border = isDark ? "#302844" : "#E8E2F0";
  const text = isDark ? "#F5F3FF" : "#191329";
  const muted = isDark ? "#AAA3BB" : "#706B80";
  const purple = isDark ? "#A78BFA" : "#7C3AED";

  const sortedMessages = useMemo(
    () =>
      [...messages].sort(
        (left, right) =>
          new Date(left.created_at).getTime() -
          new Date(right.created_at).getTime()
      ),
    [messages]
  );

  React.useEffect(() => {
    onOverlayVisibilityChange?.(false);
  }, [onOverlayVisibilityChange]);

  if (!chat) {
    return (
      <SafeAreaView
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: background }}
      >
        <StatusBar
          barStyle={isDark ? "light-content" : "dark-content"}
        />
        <View
          className="mb-5 h-20 w-20 items-center justify-center rounded-[28px]"
          style={{ backgroundColor: card, borderColor: border, borderWidth: 1 }}
        >
          <Headphones size={32} color={purple} />
        </View>
        <Text className="text-xl font-bold" style={{ color: text }}>
          Choose a conversation
        </Text>
        <Text
          className="mt-2 max-w-[280px] text-center text-sm leading-6"
          style={{ color: muted }}
        >
          Select a member or group to view messages and start chatting.
        </Text>
      </SafeAreaView>
    );
  }

  const handleSend = (payload: ChatInputPayload) => {
    if (!onSendMessage) return;
    return onSendMessage(chat.id, payload);
  };

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      className="flex-1"
      style={{ backgroundColor: background }}
    >
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
      />

      <View
        className="flex-row items-center border-b px-3 py-3"
        style={{ borderBottomColor: border, backgroundColor: card }}
      >
        <Pressable
          onPress={onBack}
          hitSlop={10}
          className="mr-2 h-10 w-10 items-center justify-center rounded-xl"
        >
          <ArrowLeft size={22} color={text} />
        </Pressable>

        {chat.avatarUrl ? (
          <Image
            source={{ uri: chat.avatarUrl }}
            className="mr-3 h-11 w-11 rounded-full"
          />
        ) : (
          <View
            className="mr-3 h-11 w-11 items-center justify-center rounded-full"
            style={{ backgroundColor: isDark ? "#302844" : "#EDE9FE" }}
          >
            {chat.kind === "group" ? (
              <Users size={20} color={purple} />
            ) : chat.kind === "announcement" ? (
              <Megaphone size={20} color={purple} />
            ) : (
              <Text className="text-base font-bold" style={{ color: purple }}>
                {chat.title.trim().charAt(0).toUpperCase() || "S"}
              </Text>
            )}
          </View>
        )}

        <View className="flex-1">
          <Text numberOfLines={1} className="text-base font-bold" style={{ color: text }}>
            {chat.title}
          </Text>
          <Text numberOfLines={1} className="mt-0.5 text-xs" style={{ color: muted }}>
            {chat.kind === "group"
              ? `${chat.membersCount ?? 0} members`
              : chat.kind === "announcement"
                ? "ServeNext updates"
                : chat.isOnline
                  ? "Online"
                  : "Conversation"}
          </Text>
        </View>
      </View>

      {messagesError ? (
        <View className="mx-4 mt-3 rounded-xl border p-3" style={{ borderColor: border, backgroundColor: card }}>
          <Text className="text-xs" style={{ color: "#EF4444" }}>
            {messagesError}
          </Text>
        </View>
      ) : null}

      {isLoadingMessages ? (
        <View className="flex-1 items-center justify-center">
          <Text className="text-sm" style={{ color: muted }}>
            Loading messages...
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={sortedMessages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 16, flexGrow: 1, justifyContent: "flex-end" }}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center px-8">
              <Text className="text-sm font-semibold" style={{ color: text }}>
                No messages yet
              </Text>
              <Text className="mt-1 text-center text-xs" style={{ color: muted }}>
                Send the first message to start this conversation.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.sender_id === currentUser.id;
            const bubble = mine ? (isDark ? "#7C3AED" : "#7C3AED") : card;

            return (
              <View
                className="mb-2 max-w-[82%] rounded-2xl px-3 py-2"
                style={{
                  alignSelf: mine ? "flex-end" : "flex-start",
                  backgroundColor: bubble,
                  borderWidth: mine ? 0 : 1,
                  borderColor: border,
                  borderBottomRightRadius: mine ? 6 : 16,
                  borderBottomLeftRadius: mine ? 16 : 6,
                }}
              >
                {item.content ? (
                  <Text
                    className="text-sm leading-5"
                    style={{ color: mine ? "#FFFFFF" : text }}
                  >
                    {item.content}
                  </Text>
                ) : null}
                <View className="mt-1 flex-row items-center self-end">
                  <Text
                    className="text-[9px]"
                    style={{ color: mine ? "#DDD6FE" : muted }}
                  >
                    {formatMessageTime(item.created_at)}
                  </Text>
                  {mine ? (
                    <CheckCheck
                      size={12}
                      color={item.delivery_status === "read" ? "#C4B5FD" : "#FFFFFF"}
                      style={{ marginLeft: 4 }}
                    />
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}

      {typingUserIds.length > 0 ? (
        <Text className="px-4 pb-1 text-xs" style={{ color: muted }}>
          Typing...
        </Text>
      ) : null}

      {chat.kind !== "announcement" ? (
        <View className="border-t px-3 py-2" style={{ borderTopColor: border, backgroundColor: card }}>
          <ChatInput
            onSend={handleSend}
            theme={theme}
            disabled={!isConversationReady}
            onTypingChange={onTypingChange}
            placeholder={`Message ${chat.title}`}
          />
        </View>
      ) : (
        <View className="border-t px-4 py-3" style={{ borderTopColor: border, backgroundColor: card }}>
          <Text className="text-center text-xs" style={{ color: muted }}>
            Announcements are read-only.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}
