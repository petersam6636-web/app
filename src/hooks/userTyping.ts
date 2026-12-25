import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { supabase } from "@/lib/supabase-client";

const TYPING_EXPIRY_MS = 4_200;
const TYPING_THROTTLE_MS = 1_100;

interface TypingPayload {
  user_id: string;
  conversation_key: string;
  is_typing: boolean;
  sent_at: number;
}

interface TypingState {
  conversationKey: string | null;
  userIds: string[];
}

function parseTypingPayload(value: unknown): TypingPayload | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;

  if (
    typeof candidate.user_id !== "string" ||
    typeof candidate.conversation_key !== "string" ||
    typeof candidate.is_typing !== "boolean" ||
    typeof candidate.sent_at !== "number"
  ) {
    return null;
  }

  return {
    user_id: candidate.user_id,
    conversation_key: candidate.conversation_key,
    is_typing: candidate.is_typing,
    sent_at: candidate.sent_at,
  };
}

/**
 * Computes a deterministic Realtime channel key shared by both participants
 * in a 1-to-1 chat, or by all members in a group chat.
 */
export function buildTypingChannelKey(
  currentUserId: string,
  chatId: string | null,
  kind: "member" | "group" | string | undefined
): string | null {
  if (!currentUserId || !chatId) return null;
  if (kind === "group") {
    return `group:${chatId}`;
  }
  if (kind === "member") {
    const pair = [currentUserId, chatId].sort();
    return `dm:${pair[0]}:${pair[1]}`;
  }
  return null;
}

export function useTyping(
  userId: string,
  conversationKey: string | null,
  peerUserIds: string[]
) {
  const [typingState, setTypingState] = useState<TypingState>({
    conversationKey: null,
    userIds: [],
  });

  const channelReadyRef = useRef(false);
  const isTypingRef = useRef(false);
  const lastBroadcastAtRef = useRef(0);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendSignalRef = useRef<(isTyping: boolean, force?: boolean) => void>(
    () => undefined
  );

  const peerUserIdsKey = [...new Set(peerUserIds)]
    .filter((peerId) => peerId && peerId !== userId)
    .sort()
    .join("|");

  useEffect(() => {
    if (!userId || !conversationKey || !peerUserIdsKey) {
      setTypingState({ conversationKey: null, userIds: [] });
      return;
    }

    let active = true;
    const peers = new Set(peerUserIdsKey.split("|"));
    const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();

    const channel = supabase.channel(`typing:${conversationKey}`, {
      config: {
        broadcast: { self: false, ack: false },
      },
    });

    channelReadyRef.current = false;

    const clearStopTimer = () => {
      if (stopTimerRef.current) {
        clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
    };

    const stopShowingUser = (typingUserId: string) => {
      const existing = expiryTimers.get(typingUserId);
      if (existing) {
        clearTimeout(existing);
        expiryTimers.delete(typingUserId);
      }

      if (!active) return;

      setTypingState((current) => {
        if (current.conversationKey !== conversationKey) {
          return { conversationKey, userIds: [] };
        }
        if (!current.userIds.includes(typingUserId)) {
          return current;
        }
        return {
          conversationKey,
          userIds: current.userIds.filter((id) => id !== typingUserId),
        };
      });
    };

    const showUserTyping = (typingUserId: string) => {
      const existing = expiryTimers.get(typingUserId);
      if (existing) clearTimeout(existing);

      expiryTimers.set(
        typingUserId,
        setTimeout(() => stopShowingUser(typingUserId), TYPING_EXPIRY_MS)
      );

      if (!active) return;

      setTypingState((current) => {
        const list =
          current.conversationKey === conversationKey ? current.userIds : [];
        if (list.includes(typingUserId)) return current;
        return {
          conversationKey,
          userIds: [...list, typingUserId],
        };
      });
    };

    const sendSignal = (isTyping: boolean, force = false) => {
      if (!channelReadyRef.current) return;

      const now = Date.now();
      if (
        isTyping &&
        !force &&
        now - lastBroadcastAtRef.current < TYPING_THROTTLE_MS
      ) {
        return;
      }

      lastBroadcastAtRef.current = now;

      const payload: TypingPayload = {
        user_id: userId,
        conversation_key: conversationKey,
        is_typing: isTyping,
        sent_at: now,
      };

      void channel
        .send({
          type: "broadcast",
          event: "typing",
          payload,
        })
        .catch(() => {
          // Silently drop transient broadcast failures on unstable connections
        });
    };

    sendSignalRef.current = sendSignal;

    channel
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!active) return;
        const signal = parseTypingPayload(payload);
        if (!signal) return;
        if (signal.conversation_key !== conversationKey) return;
        if (signal.user_id === userId) return;
        if (!peers.has(signal.user_id)) return;
        if (Math.abs(Date.now() - signal.sent_at) > TYPING_EXPIRY_MS * 3) {
          return;
        }

        if (signal.is_typing) {
          showUserTyping(signal.user_id);
        } else {
          stopShowingUser(signal.user_id);
        }
      })
      .subscribe((status) => {
        if (!active) return;
        channelReadyRef.current = status === "SUBSCRIBED";

        if (status === "SUBSCRIBED" && isTypingRef.current) {
          sendSignal(true, true);
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          // Clear stale indicators while disconnected
          for (const timer of expiryTimers.values()) clearTimeout(timer);
          expiryTimers.clear();
          setTypingState({ conversationKey, userIds: [] });
        }
      });

    // Stop broadcasting typing when the app leaves the foreground
    const appStateSub = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        if (nextState !== "active" && isTypingRef.current) {
          isTypingRef.current = false;
          clearStopTimer();
          sendSignal(false, true);
        }
      }
    );

    return () => {
      active = false;
      clearStopTimer();
      appStateSub.remove();

      if (isTypingRef.current && channelReadyRef.current) {
        sendSignal(false, true);
      }

      channelReadyRef.current = false;
      isTypingRef.current = false;
      sendSignalRef.current = () => undefined;

      for (const timer of expiryTimers.values()) clearTimeout(timer);
      expiryTimers.clear();

      void supabase.removeChannel(channel);
    };
  }, [conversationKey, peerUserIdsKey, userId]);

  const setTyping = useCallback((isTyping: boolean) => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }

    if (!isTyping) {
      if (isTypingRef.current) {
        isTypingRef.current = false;
        sendSignalRef.current(false, true);
      }
      return;
    }

    const wasTyping = isTypingRef.current;
    isTypingRef.current = true;
    sendSignalRef.current(true, !wasTyping);

    // Safety auto-stop if no further keystrokes arrive
    stopTimerRef.current = setTimeout(() => {
      stopTimerRef.current = null;
      if (isTypingRef.current) {
        isTypingRef.current = false;
        sendSignalRef.current(false, true);
      }
    }, TYPING_EXPIRY_MS - 1_200);
  }, []);

  return {
    typingUserIds:
      typingState.conversationKey === conversationKey
        ? typingState.userIds
        : [],
    setTyping,
  };
}