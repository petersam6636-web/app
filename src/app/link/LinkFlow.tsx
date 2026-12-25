import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CheckCircle2,
  RotateCw,
  Users,
} from "lucide-react-native";
import { supabase } from "@/lib/supabase";

const API_BASE_URL = process.env.EXPO_PUBLIC_SITE_URL?.replace(/\/$/, "");

const userIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LinkStatus =
  | "loading"
  | "linked"
  | "already-linked"
  | "self"
  | "invalid"
  | "error";

type AcceptLinkStatus = Exclude<LinkStatus, "loading"> | "unauthorized";

type AcceptLinkError = {
  operation: string;
  code: string | null;
  message: string;
  hint?: string | null;
};

type AcceptLinkResponse = {
  status: AcceptLinkStatus;
  errors?: AcceptLinkError[];
  ids?: {
    user_id: string;
    link_user_id: string;
  };
};

function isAcceptLinkError(value: unknown): value is AcceptLinkError {
  return (
    typeof value === "object" &&
    value !== null &&
    "operation" in value &&
    typeof value.operation === "string" &&
    "code" in value &&
    (typeof value.code === "string" || value.code === null) &&
    "message" in value &&
    typeof value.message === "string" &&
    (!("hint" in value) ||
      typeof value.hint === "string" ||
      value.hint === null)
  );
}

function isAcceptLinkResponse(
  value: unknown
): value is AcceptLinkResponse {
  if (
    typeof value !== "object" ||
    value === null ||
    !("status" in value)
  ) {
    return false;
  }

  const validStatus =
    value.status === "linked" ||
    value.status === "already-linked" ||
    value.status === "self" ||
    value.status === "invalid" ||
    value.status === "error" ||
    value.status === "unauthorized";

  const validIds =
    !("ids" in value) ||
    (typeof value.ids === "object" &&
      value.ids !== null &&
      "user_id" in value.ids &&
      typeof value.ids.user_id === "string" &&
      "link_user_id" in value.ids &&
      typeof value.ids.link_user_id === "string");

  return (
    validStatus &&
    validIds &&
    (!("errors" in value) ||
      (Array.isArray(value.errors) &&
        value.errors.every(isAcceptLinkError)))
  );
}

export default function LinkPage() {
  const router = useRouter();

  const params = useLocalSearchParams<{
    id?: string | string[];
  }>();

  const ownerId = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const requestKeyRef = useRef<string | null>(null);

  const [attempt, setAttempt] = useState(0);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);

  const [status, setStatus] = useState<LinkStatus>(
    ownerId && userIdPattern.test(ownerId)
      ? "loading"
      : "invalid"
  );

  // Accept the member link.
  useEffect(() => {
    if (!ownerId || !userIdPattern.test(ownerId)) {
      setStatus("invalid");
      return;
    }

    const requestKey = `${ownerId}:${attempt}`;

    if (requestKeyRef.current === requestKey) return;

    requestKeyRef.current = requestKey;

    const acceptLink = async () => {
      try {
        if (!API_BASE_URL) {
          throw new Error(
            "Missing EXPO_PUBLIC_SITE_URL. Add your deployed website URL to your Expo environment variables."
          );
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }

        const response = await fetch(
          `${API_BASE_URL}/api/links/accept`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({ ownerId }),
          }
        );

        const result: unknown = await response.json();

        if (response.status === 401) {
          const nextPath = `/link?id=${encodeURIComponent(ownerId)}`;

          router.replace(
            `/?next=${encodeURIComponent(nextPath)}` as any
          );

          return;
        }

        if (!isAcceptLinkResponse(result)) {
          setStatus("error");
          setErrorDetails("The server returned an invalid response.");
          return;
        }

        if (result.status === "unauthorized") {
          const nextPath = `/link?id=${encodeURIComponent(ownerId)}`;

          router.replace(
            `/?next=${encodeURIComponent(nextPath)}` as any
          );

          return;
        }

        if (result.status === "invalid") {
          setStatus("invalid");
          return;
        }

        if (!response.ok || result.status === "error") {
          const issues = result.errors ?? [];

          const issueDetails = issues.map(
            (issue) =>
              `${issue.operation} (${issue.code ?? "unknown"}): ${
                issue.message
              }${issue.hint ? ` Hint: ${issue.hint}` : ""}`
          );

          const idDetails = result.ids
            ? [
                `user_id (QR owner): ${result.ids.user_id}`,
                `link_user_id (signed-in user): ${result.ids.link_user_id}`,
              ]
            : [];

          setErrorDetails(
            [...idDetails, ...issueDetails].join("\n") || null
          );

          setStatus("error");
          return;
        }

        setErrorDetails(null);
        setStatus(result.status);
      } catch (error) {
        console.error(
          "Failed to complete the member link:",
          error
        );

        setErrorDetails(
          error instanceof Error
            ? error.message
            : "Unexpected network error."
        );

        setStatus("error");
      }
    };

    void acceptLink();
  }, [attempt, ownerId, router]);

  // Automatically return home after successful linking.
  useEffect(() => {
    if (status !== "linked" && status !== "already-linked") {
      return;
    }

    const timeout = setTimeout(() => {
      router.replace("/home" as any);
    }, 3000);

    return () => clearTimeout(timeout);
  }, [router, status]);

  const isComplete =
    status === "linked" || status === "already-linked";

  const title =
    status === "linked"
      ? "Account linked"
      : status === "already-linked"
        ? "Already linked"
        : status === "self"
          ? "This is your own link"
          : status === "invalid"
            ? "Invalid member link"
            : status === "error"
              ? "Could not link this account"
              : "Linking your account";

  const message =
    status === "linked"
      ? "You're connected. You'll be taken to your members in a few seconds."
      : status === "already-linked"
        ? "You're already connected. Returning to your members in a few seconds."
        : status === "self"
          ? "Share your QR code with another person to add them to your members."
          : status === "invalid"
            ? "This link is invalid. Ask the account owner to share a new QR code."
            : status === "error"
              ? errorDetails ??
                "We couldn't create this member link. Please try again."
              : "Please wait while we connect you with this account.";

  const handleRetry = () => {
    requestKeyRef.current = null;
    setErrorDetails(null);
    setStatus("loading");
    setAttempt((current) => current + 1);
  };

  return (
    <View className="flex-1 items-center justify-center bg-[#F8F7FC] px-5 dark:bg-[#090714]">
      <View className="w-full max-w-md rounded-3xl border border-[#E8E2F0] bg-white p-7 dark:border-[#302844] dark:bg-[#151225]">
        {/* Icon */}
        <View className="mb-5 items-center">
          <View className="h-16 w-16 items-center justify-center rounded-2xl bg-violet-100 dark:bg-[#201A35]">
            {isComplete ? (
              <CheckCircle2
                size={30}
                color="#7C3AED"
                strokeWidth={2.3}
              />
            ) : status === "loading" ? (
              <ActivityIndicator
                size="large"
                color="#7C3AED"
              />
            ) : (
              <Users
                size={30}
                color="#7C3AED"
                strokeWidth={2.3}
              />
            )}
          </View>
        </View>

        {/* Heading */}
        <Text className="text-center text-xl font-bold text-[#191329] dark:text-[#F5F3FF]">
          {title}
        </Text>

        <Text className="mt-3 text-center text-sm leading-6 text-slate-600 dark:text-[#AAA3BB]">
          {message}
        </Text>

        {/* Error details */}
        {status === "error" && errorDetails && (
          <ScrollView
            className="mt-4 max-h-40 rounded-xl bg-red-50 p-3 dark:bg-red-950/40"
            nestedScrollEnabled
          >
            <Text
              selectable
              className="text-xs leading-5 text-red-800 dark:text-red-200"
            >
              {errorDetails}
            </Text>
          </ScrollView>
        )}

        {/* Buttons */}
        <View className="mt-6 gap-3">
          {status === "error" && (
            <Pressable
              onPress={handleRetry}
              className="flex-row items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3.5 active:bg-slate-100 dark:border-[#302844] dark:active:bg-[#201A35]"
            >
              <RotateCw size={17} color="#7C3AED" />

              <Text className="text-sm font-semibold text-slate-700 dark:text-[#F5F3FF]">
                Try again
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => router.replace("/home" as any)}
            className="items-center justify-center rounded-xl bg-violet-600 px-5 py-3.5 active:bg-violet-700"
          >
            <Text className="text-sm font-semibold text-white">
              Go to chat
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}