
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";

import { supabase } from "@/lib/supabase-client";
import { getMembers } from "@/lib/getMembers";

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

export default function HomePage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string }>();

  const [loading, setLoading] = useState(true);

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

        // Authenticate user
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error || !user) {
          router.replace("/");
          return;
        }

        if (!mounted) return;

        setAuthenticatedUserId(user.id);

        // Load profile
        const { data: profile, error: profileError } =
          await supabase
            .from("profiles")
            .select("full_name, profile_image")
            .eq("user_id", user.id)
            .maybeSingle();

        if (profileError) {
          console.error(
            "Could not load the current profile:",
            profileError
          );
        }

        // Resolve profile image
        let avatarUrl = profile?.profile_image ?? null;

        if (
          avatarUrl &&
          !/^https?:\/\//i.test(avatarUrl)
        ) {
          const { data: signedUrl, error: signedUrlError } =
            await supabase.storage
              .from("attachments")
              .createSignedUrl(avatarUrl, 60 * 60);

          if (signedUrlError) {
            console.error(
              "Could not create the current profile image URL:",
              signedUrlError
            );

            avatarUrl = null;
          } else {
            avatarUrl = signedUrl.signedUrl;
          }
        }

        // Load members and groups
        let loadedMembers: Member[] = [];
        let loadedGroups: ConversationGroup[] = [];
        let loadedMembersError: string | null = null;

        try {
          const result = await getMembers(user.id);

          loadedMembers = result.members;
          loadedGroups = result.groups;
        } catch (memberError) {
          console.error(
            "Failed to load members and groups:",
            memberError
          );

          loadedMembersError = getErrorMessage(memberError);
        }

        // Build current user
        const metadataName = user.user_metadata?.full_name;

        const userData: ChatUser = {
          id: user.id,

          name:
            profile?.full_name?.trim() ||
            (typeof metadataName === "string" &&
            metadataName.trim()
              ? metadataName.trim()
              : user.email ?? "You"),

          email: user.email ?? null,

          avatarPath: profile?.profile_image ?? null,

          avatarUrl,
        };

        if (!mounted) return;

        setCurrentUser(userData);
        setMembers(loadedMembers);
        setGroups(loadedGroups);
        setMembersError(loadedMembersError);

        // Load saved theme from AsyncStorage
        const { hydrateAppTheme } = await import("@/lib/theme");
        const savedTheme = await hydrateAppTheme();
        setInitialTheme(savedTheme);

      } catch (error) {
        console.error("Failed to load chat homepage:", error);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadHome();

    return () => {
      mounted = false;
    };
  }, [router]);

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
