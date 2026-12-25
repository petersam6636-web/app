
import { useEffect, useState } from "react";
import {
  View,
  Text,
  ActivityIndicator,
} from "react-native";
import { Redirect, type Href } from "expo-router";

import { supabase } from "@/lib/supabase";
import { getAdminDestination } from "@/lib/role-routing";
import { decodeMessageContent } from "@/lib/message-format";
import { AUTH_TIMEOUTS, withTimeout } from "@/lib/auth-utils";

import AdminDashboard from "./AdminDashboard";

import type { AdminDashboardSnapshot } from "@/lib/admin-message-service";
import type { ChatTheme } from "../chat.types";
import type { Json, MessageAttachment } from "@/types";

function isRecord(
  value: Json
): value is { [key: string]: Json | undefined } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function parseAnnouncementAttachments(
  value: Json
): MessageAttachment[] {
  if (value === null) return [];

  if (!Array.isArray(value)) {
    throw new Error(
      "An announcement contains invalid attachment data."
    );
  }

  return value.map((attachment) => {
    if (
      !isRecord(attachment) ||
      typeof attachment.path !== "string" ||
      typeof attachment.name !== "string" ||
      typeof attachment.content_type !== "string" ||
      typeof attachment.size !== "number"
    ) {
      throw new Error(
        "An announcement contains invalid attachment data."
      );
    }

    return {
      path: attachment.path,
      name: attachment.name,
      content_type: attachment.content_type,
      size: attachment.size,
    };
  });
}

async function loadAdminSnapshot(): Promise<AdminDashboardSnapshot> {
  const [
    profilesResult,
    presenceResult,
    groupsResult,
    membershipsResult,
    announcementsResult,
    receiptsResult,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id", { count: "exact", head: true }),

    supabase
      .from("user_presence")
      .select("user_id,last_seen"),

    supabase
      .from("conversation_groups")
      .select("id", { count: "exact", head: true }),

    supabase
      .from("user_groups")
      .select("group_id", { count: "exact", head: true }),

    supabase
      .from("admin_message")
      .select("id,content,attachments,created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .limit(5),

    supabase
      .from("admin_message_users")
      .select("id,is_read"),
  ]);

  const failedResult = [
    profilesResult,
    presenceResult,
    groupsResult,
    membershipsResult,
    announcementsResult,
    receiptsResult,
  ].find((result) => result.error);

  if (failedResult?.error) {
    throw new Error(
      `Could not load dashboard data: ${failedResult.error.message}`
    );
  }

  const registeredUsers = profilesResult.count ?? 0;
  const now = Date.now();

  const onlineUserIds = new Set(
    (presenceResult.data ?? [])
      .filter(({ last_seen }) => {
        const lastSeenTime = Date.parse(last_seen);
        const age = now - lastSeenTime;

        return (
          Number.isFinite(lastSeenTime) &&
          age >= 0 &&
          age <= 90_000
        );
      })
      .map(({ user_id }) => user_id)
  );

  const onlineUsers = Math.min(
    registeredUsers,
    onlineUserIds.size
  );

  const readReceipts = (receiptsResult.data ?? []).filter(
    ({ is_read }) => is_read
  ).length;

  const parsedAnnouncements = (
    announcementsResult.data ?? []
  ).map((announcement) => {
    const decoded =
      typeof announcement.content === "string"
        ? decodeMessageContent(announcement.content)
        : {
            content: null,
            alignment: "left" as const,
            bold: false,
            italic: false,
          };

    return {
      id: announcement.id,
      content: decoded.content,
      alignment: decoded.alignment,
      bold: decoded.bold,
      italic: decoded.italic,
      text_runs: "runs" in decoded ? decoded.runs : undefined,
      attachments: parseAnnouncementAttachments(
        announcement.attachments
      ),
      created_at: announcement.created_at,
    };
  });

  const attachmentPaths = [
    ...new Set(
      parsedAnnouncements.flatMap(({ attachments }) =>
        attachments.map(({ path }) => path)
      )
    ),
  ];

  const signedUrls = new Map<string, string>();

  for (
    let start = 0;
    start < attachmentPaths.length;
    start += 100
  ) {
    const paths = attachmentPaths.slice(start, start + 100);

    const { data, error } = await supabase.storage
      .from("attachments")
      .createSignedUrls(paths, 60 * 60);

    if (error) {
      console.error(
        "Could not sign admin announcement attachments:",
        error
      );

      throw new Error(
        "Could not load announcement attachments."
      );
    }

    for (const result of data ?? []) {
      if (
        typeof result.path === "string" &&
        result.signedUrl
      ) {
        signedUrls.set(result.path, result.signedUrl);
      }
    }
  }

  const recentAnnouncements = parsedAnnouncements.map(
    (announcement) => ({
      ...announcement,
      attachments: announcement.attachments.map(
        (attachment) => {
          const url = signedUrls.get(attachment.path);

          if (!url) {
            throw new Error(
              `Could not load attachment "${attachment.name}".`
            );
          }

          return {
            ...attachment,
            url,
          };
        }
      ),
    })
  );

  return {
    registeredUsers,
    onlineUsers,
    offlineUsers: Math.max(
      0,
      registeredUsers - onlineUsers
    ),
    groups: groupsResult.count ?? 0,
    groupMemberships: membershipsResult.count ?? 0,
    announcements: announcementsResult.count ?? 0,
    readReceipts,
    unreadReceipts:
      (receiptsResult.data ?? []).length - readReceipts,
    recentAnnouncements,
  };
}

export default function AdminHome() {
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [authenticatedUserId, setAuthenticatedUserId] =
    useState<string | null>(null);

  const [adminName, setAdminName] = useState("Admin");
  const [adminEmail, setAdminEmail] = useState<string | null>(
    null
  );

  const [initialSnapshot, setInitialSnapshot] =
    useState<AdminDashboardSnapshot | null>(null);

  const [initialTheme, setInitialTheme] =
    useState<ChatTheme>("light");

  const [redirectTo, setRedirectTo] = useState<
    "/" | "/home" | null
  >(null);

  useEffect(() => {
    let mounted = true;

    async function initializeAdmin() {
      try {
        const { data: sessionData, error: sessionError } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_TIMEOUTS.SESSION_CHECK_MS,
          "Checking admin session"
        );

        let user = sessionData?.session?.user ?? null;

        if (!user && !sessionError) {
          const { data: userData, error: userError } = await withTimeout(
            supabase.auth.getUser(),
            AUTH_TIMEOUTS.SESSION_CHECK_MS,
            "Verifying admin account"
          );
          if (userError) {
            console.error(
              "Could not verify the admin page session:",
              userError
            );
          }
          user = userData.user;
        } else if (sessionError) {
          console.error(
            "Could not verify the admin page session:",
            sessionError
          );
        }

        if (!user) {
          if (mounted) setRedirectTo("/");
          return;
        }

        const adminDestination = getAdminDestination(user);

        if (!adminDestination) {
          if (mounted) setRedirectTo("/home");
          return;
        }

        const snapshot = await loadAdminSnapshot();

        if (!mounted) return;

        const metadataName = user.user_metadata?.full_name;

        setAuthenticatedUserId(user.id);

        setAdminName(
          typeof metadataName === "string" &&
            metadataName.trim()
            ? metadataName.trim()
            : user.email ?? "Admin"
        );

        setAdminEmail(user.email ?? null);
        setInitialSnapshot(snapshot);

        // Native theme preference replaces the Next.js cookie.
        setInitialTheme("light");
      } catch (error) {
        console.error("Admin dashboard initialization failed:", error);

        if (mounted) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not load the admin dashboard."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initializeAdmin();

    return () => {
      mounted = false;
    };
  }, []);

  if (redirectTo) {
    return <Redirect href={redirectTo as Href} />;
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F8F7FC] dark:bg-[#090714]">
        <ActivityIndicator size="large" color="#6366F1" />
        <Text className="mt-4 text-sm text-gray-600 dark:text-gray-300">
          Loading the admin dashboard...
        </Text>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <View className="flex-1 items-center justify-center bg-[#F8F7FC] px-6 dark:bg-[#090714]">
        <Text className="text-center text-base font-semibold text-red-500">
          {errorMessage}
        </Text>

        <Text className="mt-3 text-center text-sm text-gray-500">
          Please check your connection and try again.
        </Text>
      </View>
    );
  }

  if (!authenticatedUserId || !initialSnapshot) {
    return null;
  }

  return (
    <AdminDashboard
      authenticatedUserId={authenticatedUserId}
      adminName={adminName}
      adminEmail={adminEmail}
      initialSnapshot={initialSnapshot}
      initialTheme={initialTheme}
    />
  );
}
