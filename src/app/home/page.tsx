import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams, type Href } from "expo-router";
import { AlertCircle, ArrowLeft, RotateCw } from "lucide-react-native";
import { useColorScheme } from "nativewind";

import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";
import { getMembers } from "@/lib/getMembers";
import { hydrateAppTheme } from "@/lib/theme";
import {
  AUTH_TIMEOUTS,
  getFriendlyAuthError,
  withTimeout,
} from "@/lib/auth-utils";

import ChatHomePage from "./HomePage";
import Loading from "./Loading";

import type {
  ChatTheme,
  ChatUser,
  ChatView,
} from "./chat.types";

import type {
  ConversationGroup,
  Member,
} from "@/types";

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return String(error);
}

function getMetadataString(
  metadata: Record<string, unknown> | undefined,
  keys: string[]
): string | null {
  if (!metadata) return null;
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

export default function HomePage() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const params = useLocalSearchParams<{ view?: string }>();

  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authenticatedUserId, setAuthenticatedUserId] = useState("");
  const [currentUser, setCurrentUser] = useState<ChatUser | null>(null);

  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<ConversationGroup[]>([]);

  const [membersError, setMembersError] = useState<string | null>(null);

  const [initialTheme, setInitialTheme] =
    useState<ChatTheme>("light");

  const initialView: ChatView =
    params.view === "settings"
      ? "settings"
      : params.view === "update"
        ? "update"
        : "conversation";

  useEffect(() => {
    let mounted = true;

    async function loadHome() {
      try {
        setLoading(true);
        setLoadError(null);

        if (!isSupabaseConfigured) {
          setLoadError(
            "Supabase environment variables are missing. Configure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your .env file."
          );
          return;
        }

        // Fast path: read the already-established session from memory/AsyncStorage
        const { data: sessionData, error: sessionError } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_TIMEOUTS.SESSION_CHECK_MS,
          "Checking session"
        );

        let user = sessionData?.session?.user ?? null;

        if (!user && !sessionError) {
          const { data: userData, error: userError } = await withTimeout(
            supabase.auth.getUser(),
            AUTH_TIMEOUTS.SESSION_CHECK_MS,
            "Verifying account"
          );
          if (userError) {
            throw userError;
          }
          user = userData.user;
        } else if (sessionError && !user) {
          throw sessionError;
        }

        if (!user) {
          router.replace("/" as Href);
          return;
        }

        if (!mounted) return;
        setAuthenticatedUserId(user.id);

        // Immediately prepare base user details from auth metadata so slow profile
        // queries never block the user from entering ServeNext.
        const metadataName = getMetadataString(user.user_metadata, [
          "full_name",
          "name",
        ]);
        const metadataAvatar = getMetadataString(user.user_metadata, [
          "avatar_url",
          "picture",
        ]);

        // Load profile, conversations, and theme in parallel with strict timeouts
        const [profileResult, membersResult, themeResult] =
          await Promise.allSettled([
            (async () => {
              const { data: profile, error: profileError } = await withTimeout(
                supabase
                  .from("profiles")
                  .select("full_name, profile_image")
                  .eq("user_id", user.id)
                  .maybeSingle(),
                AUTH_TIMEOUTS.DATA_LOAD_MS,
                "Loading profile"
              );

              if (profileError) {
                console.warn("Could not load the current profile:", profileError);
              }

              let avatarUrl = profile?.profile_image ?? metadataAvatar ?? null;

              if (avatarUrl && !/^https?:\/\//i.test(avatarUrl)) {
                try {
                  const { data: signedUrl, error: signedUrlError } =
                    await withTimeout(
                      supabase.storage
                        .from("attachments")
                        .createSignedUrl(avatarUrl, 60 * 60),
                      6_000,
                      "Loading profile avatar"
                    );

                  if (signedUrlError || !signedUrl?.signedUrl) {
                    console.warn(
                      "Could not create the current profile image URL:",
                      signedUrlError
                    );
                    avatarUrl = metadataAvatar;
                  } else {
                    avatarUrl = signedUrl.signedUrl;
                  }
                } catch (signedError) {
                  console.warn(
                    "Profile avatar URL lookup timed out:",
                    signedError
                  );
                  avatarUrl = metadataAvatar;
                }
              }

              return {
                fullName: profile?.full_name?.trim() || null,
                avatarPath: profile?.profile_image ?? null,
                avatarUrl,
              };
            })(),
            getMembers(user.id),
            hydrateAppTheme(),
          ]);

        if (!mounted) return;

        const profileInfo =
          profileResult.status === "fulfilled"
            ? profileResult.value
            : {
                fullName: null,
                avatarPath: null,
                avatarUrl: metadataAvatar,
              };

        if (profileResult.status === "rejected") {
          console.warn("Profile load failed (using auth metadata):", profileResult.reason);
        }

        let loadedMembers: Member[] = [];
        let loadedGroups: ConversationGroup[] = [];
        let loadedMembersError: string | null = null;

        if (membersResult.status === "fulfilled") {
          loadedMembers = membersResult.value.members;
          loadedGroups = membersResult.value.groups;
        } else {
          console.error(
            "Failed to load members and groups:",
            membersResult.reason
          );
          loadedMembersError = getErrorMessage(membersResult.reason);
        }

        const userData: ChatUser = {
          id: user.id,
          name: profileInfo.fullName || metadataName || user.email || "You",
          email: user.email ?? null,
          avatarPath: profileInfo.avatarPath,
          avatarUrl: profileInfo.avatarUrl,
        };

        setCurrentUser(userData);
        setMembers(loadedMembers);
        setGroups(loadedGroups);
        setMembersError(loadedMembersError);

        if (themeResult.status === "fulfilled") {
          setInitialTheme(themeResult.value);
        }
      } catch (error) {
        console.error("Failed to load chat homepage:", error);
        if (mounted) {
          setLoadError(getFriendlyAuthError(error));
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void loadHome();

    return () => {
      mounted = false;
    };
  }, [attempt, router]);

  if (loadError) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-[#F8F7FC] px-6 dark:bg-[#090714]">
        <View className="w-full max-w-[360px] items-center rounded-3xl border border-[#E8E2F0] bg-white p-8 dark:border-[#302844] dark:bg-[#151225]">
          <View className="mb-4 h-14 w-14 items-center justify-center rounded-2xl bg-red-50 dark:bg-[#321A29]">
            <AlertCircle size={28} color="#EF4444" />
          </View>
          <Text className="text-center text-lg font-bold text-[#191329] dark:text-[#F5F3FF]">
            Could not open ServeNext
          </Text>
          <Text className="mt-2 text-center text-sm leading-5 text-[#706B80] dark:text-[#AAA3BB]">
            {loadError}
          </Text>

          <View className="mt-6 w-full gap-2.5">
            <Pressable
              onPress={() => setAttempt((n) => n + 1)}
              className="min-h-12 w-full flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 dark:bg-[#A78BFA]"
            >
              <RotateCw size={16} color={isDark ? "#1B1530" : "#FFFFFF"} />
              <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                Retry
              </Text>
            </Pressable>

            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="min-h-12 w-full flex-row items-center justify-center gap-2 rounded-xl border border-[#E8E2F0] bg-[#F8F7FC] px-5 dark:border-[#302844] dark:bg-[#201A35]"
            >
              <ArrowLeft size={16} color={isDark ? "#A78BFA" : "#7C3AED"} />
              <Text className="text-sm font-bold text-[#191329] dark:text-[#F5F3FF]">
                Back to sign in
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (loading || !currentUser) {
    return (
      <View className="flex-1 bg-[#F8F7FC] dark:bg-[#090714]">
        <Loading label="Loading your conversations..." />
      </View>
    );
  }

  return (
    <ChatHomePage
      authenticatedUserId={authenticatedUserId}
      currentUser={currentUser}
      members={members}
      groups={groups}
      membersError={membersError}
      initialTheme={initialTheme}
      initialView={initialView}
    />
  );
}
