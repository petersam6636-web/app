import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { FadeInUp } from "react-native-reanimated";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Headphones,
  Megaphone,
  MessageCircle,
  Trash2,
  Users,
  X,
} from "lucide-react-native";

import ChatInput, { type ChatInputPayload } from "@/components/ChatInput";
import TypingBubble from "@/components/TypingBubble";
import { decodeMessageContent } from "@/lib/message-format";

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

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function RightPanel({
  currentUser,
  chat,
  messages,
  theme,
  preferences,
  isLoadingMessages = false,
  messagesError,
  isConversationReady = true,
  typingUserIds = [],
  onBack,
  onSendMessage,
  onTypingChange,
  onDeleteMessage,
  onOverlayVisibilityChange,
}: RightPanelProps) {
  const listRef = useRef<FlatList<ChatMessageItem>>(null);
  const [selectedMessage, setSelectedMessage] =
    useState<ChatMessageItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isDark = theme === "dark";
  const background = isDark ? "#090714" : "#F8F7FC";
  const card = isDark ? "#151225" : "#FFFFFF";
  const border = isDark ? "#302844" : "#E8E2F0";
  const text = isDark ? "#F5F3FF" : "#191329";
  const muted = isDark ? "#AAA3BB" : "#706B80";
  const purple = isDark ? "#A78BFA" : "#7C3AED";
  const isPeerTyping = typingUserIds.length > 0;

  const sortedMessages = useMemo(
    () =>
      [...messages].sort(
        (left, right) =>
          new Date(left.created_at).getTime() -
          new Date(right.created_at).getTime()
      ),
    [messages]
  );

  useEffect(() => {
    onOverlayVisibilityChange?.(Boolean(selectedMessage));
  }, [onOverlayVisibilityChange, selectedMessage]);

  useEffect(() => {
    setSelectedMessage(null);
  }, [chat?.id]);

  // Keep latest message visible when peer starts typing or new message arrives
  useEffect(() => {
    if (sortedMessages.length > 0 || isPeerTyping) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 80);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [sortedMessages.length, isPeerTyping]);

  if (!chat) {
    return (
      <SafeAreaView
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: background }}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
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
          Select a member, group, or update channel to start chatting.
        </Text>
      </SafeAreaView>
    );
  }

  const handleSend = (payload: ChatInputPayload) => {
    if (!onSendMessage) return;
    onTypingChange?.(false);
    return onSendMessage(chat.id, payload);
  };

  const handleDeleteAction = async (mode: "for-me" | "permanently") => {
    if (!selectedMessage || !onDeleteMessage || deleting) return;
    setDeleting(true);
    try {
      await onDeleteMessage(
        selectedMessage.conversation_id || chat.id,
        selectedMessage.id,
        mode
      );
      setSelectedMessage(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not delete this message. Please try again.";
      Alert.alert("Delete failed", msg);
    } finally {
      setDeleting(false);
    }
  };

  const typingLabel =
    chat.kind === "group"
      ? typingUserIds.length > 1
        ? `${typingUserIds.length} typing`
        : "Typing"
      : null;

  const headerSubtitle = isPeerTyping
    ? chat.kind === "group" && typingUserIds.length > 1
      ? `${typingUserIds.length} people typing...`
      : "typing..."
    : chat.kind === "group"
      ? `${chat.membersCount ?? 0} members`
      : chat.kind === "announcement"
        ? "ServeNext updates"
        : chat.isOnline
          ? "Online"
          : "Conversation";

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      className="flex-1"
      style={{ backgroundColor: background }}
    >
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        {/* Header */}
        <View
          className="flex-row items-center border-b px-3 py-3"
          style={{ borderBottomColor: border, backgroundColor: card }}
        >
          <Pressable
            onPress={() => {
              onTypingChange?.(false);
              onBack();
            }}
            hitSlop={10}
            className="mr-2 h-10 w-10 items-center justify-center rounded-xl"
          >
            <ArrowLeft size={22} color={text} />
          </Pressable>

          <View className="relative mr-3">
            {chat.avatarUrl ? (
              <Image
                source={{ uri: chat.avatarUrl }}
                className="h-11 w-11 rounded-full"
              />
            ) : (
              <View
                className="h-11 w-11 items-center justify-center rounded-full"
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
            {chat.kind === "member" && chat.isOnline ? (
              <View
                className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 bg-[#10B981]"
                style={{ borderColor: card }}
              />
            ) : null}
          </View>

          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="text-base font-bold"
              style={{ color: text }}
            >
              {chat.title}
            </Text>
            <Text
              numberOfLines={1}
              className="mt-0.5 text-xs font-medium"
              style={{
                color: isPeerTyping
                  ? purple
                  : chat.isOnline && chat.kind === "member"
                    ? "#10B981"
                    : muted,
              }}
            >
              {headerSubtitle}
            </Text>
          </View>
        </View>

        {/* Error banner */}
        {messagesError ? (
          <View
            className="mx-4 mt-3 rounded-xl border p-3"
            style={{ borderColor: border, backgroundColor: card }}
          >
            <Text className="text-xs" style={{ color: "#EF4444" }}>
              {messagesError}
            </Text>
          </View>
        ) : null}

        {/* Messages list */}
        {isLoadingMessages ? (
          <View className="flex-1 items-center justify-center gap-3">
            <ActivityIndicator size="small" color={purple} />
            <Text className="text-sm" style={{ color: muted }}>
              Loading messages...
            </Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={sortedMessages}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 12,
              paddingTop: 16,
              paddingBottom: 8,
              flexGrow: 1,
              justifyContent: "flex-end",
            }}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: true })
            }
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center px-8 py-12">
                <View
                  className="mb-3 h-14 w-14 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: isDark ? "#201A35" : "#F1EDFA" }}
                >
                  <MessageCircle size={26} color={purple} />
                </View>
                <Text className="text-sm font-bold" style={{ color: text }}>
                  No messages yet
                </Text>
                <Text
                  className="mt-1 text-center text-xs leading-5"
                  style={{ color: muted }}
                >
                  Send the first message to start this conversation.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const mine = item.sender_id === currentUser.id;
              const bubbleBg = mine ? "#7C3AED" : card;
              const decoded =
                typeof item.content === "string"
                  ? decodeMessageContent(item.content)
                  : null;
              const displayText = decoded?.content ?? item.content;
              const alignment =
                item.text_alignment ?? decoded?.alignment ?? "left";
              const isBold = item.text_bold ?? decoded?.bold ?? false;
              const isItalic = item.text_italic ?? decoded?.italic ?? false;
              const runs = item.text_runs ?? decoded?.runs;
              const isRead =
                item.delivery_status === "read" || item.is_read === true;

              return (
                <Animated.View
                  entering={FadeInUp.duration(180)}
                  style={{
                    alignSelf: mine ? "flex-end" : "flex-start",
                    maxWidth: "82%",
                    marginBottom: 8,
                  }}
                >
                  <Pressable
                    onLongPress={() => {
                      if (chat.kind !== "announcement" && onDeleteMessage) {
                        setSelectedMessage(item);
                      }
                    }}
                    delayLongPress={280}
                    className="rounded-2xl px-3.5 py-2.5"
                    style={({ pressed }) => ({
                      backgroundColor: bubbleBg,
                      borderWidth: mine ? 0 : 1,
                      borderColor: border,
                      borderBottomRightRadius: mine ? 6 : 18,
                      borderBottomLeftRadius: mine ? 18 : 6,
                      opacity: pressed ? 0.9 : 1,
                      shadowColor: isDark ? "#000000" : "#191329",
                      shadowOpacity: mine ? 0.12 : 0.04,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: mine ? 2 : 1,
                    })}
                  >
                    {!mine && chat.kind === "group" && item.sender_name ? (
                      <Text
                        numberOfLines={1}
                        className="mb-1 text-[11px] font-bold"
                        style={{ color: purple }}
                      >
                        {item.sender_name}
                      </Text>
                    ) : null}

                    {/* Attachments */}
                    {Array.isArray(item.attachments) &&
                    item.attachments.length > 0 ? (
                      <View className="mb-2 gap-1.5">
                        {item.attachments.map((att, idx) => {
                          const isImage = att.content_type?.startsWith("image/");
                          if (isImage && att.url) {
                            return (
                              <Pressable
                                key={`${att.path}-${idx}`}
                                onPress={() => {
                                  if (att.url && /^https?:\/\//i.test(att.url)) {
                                    void Linking.openURL(att.url);
                                  }
                                }}
                              >
                                <Image
                                  source={{ uri: att.url }}
                                  className="h-44 w-56 rounded-xl"
                                  resizeMode="cover"
                                />
                              </Pressable>
                            );
                          }

                          return (
                            <Pressable
                              key={`${att.path}-${idx}`}
                              onPress={() => {
                                if (att.url && /^https?:\/\//i.test(att.url)) {
                                  void Linking.openURL(att.url);
                                }
                              }}
                              className="flex-row items-center gap-2 rounded-xl px-2.5 py-2"
                              style={{
                                backgroundColor: mine
                                  ? "rgba(255,255,255,0.16)"
                                  : isDark
                                    ? "#201A35"
                                    : "#F1EDFA",
                              }}
                            >
                              <FileText
                                size={16}
                                color={mine ? "#FFFFFF" : purple}
                              />
                              <View className="min-w-0 flex-1">
                                <Text
                                  numberOfLines={1}
                                  className="text-xs font-semibold"
                                  style={{ color: mine ? "#FFFFFF" : text }}
                                >
                                  {att.name}
                                </Text>
                                {att.size ? (
                                  <Text
                                    className="text-[10px]"
                                    style={{
                                      color: mine ? "#DDD6FE" : muted,
                                    }}
                                  >
                                    {formatFileSize(att.size)}
                                  </Text>
                                ) : null}
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}

                    {/* Message Text */}
                    {displayText ? (
                      <Text
                        className="text-[14px] leading-5"
                        style={{
                          color: mine ? "#FFFFFF" : text,
                          textAlign: alignment,
                          fontWeight: isBold ? "700" : "400",
                          fontStyle: isItalic ? "italic" : "normal",
                        }}
                      >
                        {runs && runs.length > 0
                          ? runs.map((run, idx) => (
                              <Text
                                key={idx}
                                style={{
                                  fontWeight: run.bold ? "700" : "400",
                                  fontStyle: run.italic ? "italic" : "normal",
                                }}
                              >
                                {run.text}
                              </Text>
                            ))
                          : displayText}
                      </Text>
                    ) : null}

                    {/* Timestamp + Delivery / Read receipt (separate from typing indicator) */}
                    <View className="mt-1 flex-row items-center self-end">
                      <Text
                        className="text-[10px]"
                        style={{ color: mine ? "#DDD6FE" : muted }}
                      >
                        {formatMessageTime(item.created_at)}
                      </Text>
                      {mine && preferences.readReceipts ? (
                        isRead ? (
                          <CheckCheck
                            size={13}
                            color="#6EE7B7"
                            style={{ marginLeft: 4 }}
                          />
                        ) : item.delivery_status === "delivered" ? (
                          <CheckCheck
                            size={13}
                            color="#DDD6FE"
                            style={{ marginLeft: 4 }}
                          />
                        ) : (
                          <Check
                            size={12}
                            color="#DDD6FE"
                            style={{ marginLeft: 4 }}
                          />
                        )
                      ) : null}
                    </View>
                  </Pressable>
                </Animated.View>
              );
            }}
          />
        )}

        {/* Animated bottom-left typing activity bubble (never overlaps messages or input) */}
        <TypingBubble
          visible={isPeerTyping && chat.kind !== "announcement"}
          isDark={isDark}
          label={typingLabel}
        />

        {/* Composer */}
        {chat.kind !== "announcement" ? (
          <View
            className="border-t px-3 py-2"
            style={{ borderTopColor: border, backgroundColor: card }}
          >
            <ChatInput
              onSend={handleSend}
              theme={theme}
              disabled={!isConversationReady}
              onTypingChange={onTypingChange}
              placeholder={`Message ${chat.title}`}
            />
          </View>
        ) : (
          <View
            className="border-t px-4 py-3"
            style={{ borderTopColor: border, backgroundColor: card }}
          >
            <Text className="text-center text-xs" style={{ color: muted }}>
              Announcements are read-only.
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Message Actions Modal */}
      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}
      >
        <Pressable
          onPress={() => setSelectedMessage(null)}
          className="flex-1 items-center justify-center bg-black/50 px-6"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-3xl border p-5"
            style={{ backgroundColor: card, borderColor: border }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <Text className="text-base font-bold" style={{ color: text }}>
                Message options
              </Text>
              <Pressable
                onPress={() => setSelectedMessage(null)}
                hitSlop={8}
                className="h-8 w-8 items-center justify-center rounded-lg"
              >
                <X size={18} color={muted} />
              </Pressable>
            </View>

            <View className="gap-2">
              <Pressable
                disabled={deleting}
                onPress={() => void handleDeleteAction("for-me")}
                className="flex-row items-center gap-3 rounded-2xl px-4 py-3"
                style={{ backgroundColor: isDark ? "#201A35" : "#F1EDFA" }}
              >
                <Trash2 size={18} color={purple} />
                <Text
                  className="text-sm font-semibold"
                  style={{ color: text }}
                >
                  Delete for me
                </Text>
              </Pressable>

              {selectedMessage?.sender_id === currentUser.id ? (
                <Pressable
                  disabled={deleting}
                  onPress={() => void handleDeleteAction("permanently")}
                  className="flex-row items-center gap-3 rounded-2xl px-4 py-3"
                  style={{
                    backgroundColor: isDark ? "#321A29" : "#FEF2F2",
                  }}
                >
                  <Trash2 size={18} color="#EF4444" />
                  <Text
                    className="text-sm font-semibold"
                    style={{ color: isDark ? "#FCA5A5" : "#B91C1C" }}
                  >
                    Delete for everyone
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
