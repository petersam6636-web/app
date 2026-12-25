import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { AlertCircle, ArrowLeft, RotateCw } from "lucide-react-native";
import { useColorScheme } from "nativewind";

import { supabase } from "@/lib/supabase-client";
import {
  AUTH_TIMEOUTS,
  completeAuthFromUrl,
  getFriendlyAuthError,
  isAuthCallbackUrl,
  resolvePostAuthDestination,
  withTimeout,
} from "@/lib/auth-utils";

export default function AuthCallback() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const url = Linking.useURL();

  const resolvedRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    "Completing sign-in..."
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const navigateSafe = useCallback(
    (destination: string) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      router.replace(destination as Href);
    },
    [router]
  );

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      if (resolvedRef.current) return;
      setErrorMessage(null);

      const rawCandidateUrl = url ?? (await Linking.getInitialURL());
      const candidateUrl = isAuthCallbackUrl(rawCandidateUrl)
        ? rawCandidateUrl
        : null;

      if (candidateUrl) {
        try {
          setStatusMessage("Verifying your Google account...");
          const outcome = await completeAuthFromUrl(candidateUrl);
          if (!active) return;

          if (outcome.kind === "recovery") {
            navigateSafe("/forgetpassword");
            return;
          }

          if (outcome.kind === "authenticated") {
            setStatusMessage("Welcome to ServeNext!");
            const destination = await resolvePostAuthDestination(outcome.user);
            if (!active) return;
            navigateSafe(destination);
            return;
          }
        } catch (error) {
          if (!active) return;
          setErrorMessage(getFriendlyAuthError(error));
          return;
        }
      }

      // Check whether the session was already established by openAuthSessionAsync
      try {
        const { data, error } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_TIMEOUTS.SESSION_CHECK_MS,
          "Checking authentication session"
        );
        if (!active) return;
        if (error) throw error;

        if (data.session?.user) {
          const destination = await resolvePostAuthDestination(
            data.session.user
          );
          if (!active) return;
          navigateSafe(destination);
          return;
        }

        if (candidateUrl) {
          setErrorMessage(
            "We couldn't verify this sign-in link. Please return to sign in and try again."
          );
        }
      } catch (error) {
        if (!active) return;
        setErrorMessage(getFriendlyAuthError(error));
      }
    }

    void completeAuth();

    return () => {
      active = false;
    };
  }, [attempt, navigateSafe, url]);

  // Guaranteed non-infinite timeout if no callback URL or session arrives
  useEffect(() => {
    if (errorMessage) return;
    const timer = setTimeout(() => {
      if (!resolvedRef.current) {
        setErrorMessage(
          "Sign-in timed out before completing. Check your connection and try again."
        );
      }
    }, AUTH_TIMEOUTS.TOKEN_EXCHANGE_MS + 2_000);
    return () => clearTimeout(timer);
  }, [attempt, errorMessage]);

  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-[#F8F7FC] px-6 dark:bg-[#090714]">
      <View className="w-full max-w-[360px] items-center rounded-3xl border border-[#E8E2F0] bg-white p-8 dark:border-[#302844] dark:bg-[#151225]">
        {errorMessage ? (
          <>
            <View className="mb-4 h-14 w-14 items-center justify-center rounded-2xl bg-red-50 dark:bg-[#321A29]">
              <AlertCircle size={28} color="#EF4444" />
            </View>
            <Text className="text-center text-lg font-bold text-[#191329] dark:text-[#F5F3FF]">
              Sign-in incomplete
            </Text>
            <Text className="mt-2 text-center text-sm leading-5 text-[#706B80] dark:text-[#AAA3BB]">
              {errorMessage}
            </Text>

            <View className="mt-6 w-full gap-2.5">
              <Pressable
                onPress={() => {
                  resolvedRef.current = false;
                  setErrorMessage(null);
                  setStatusMessage("Retrying sign-in...");
                  setAttempt((n) => n + 1);
                }}
                className="min-h-12 w-full flex-row items-center justify-center gap-2 rounded-xl border border-[#E8E2F0] bg-[#F8F7FC] px-5 dark:border-[#302844] dark:bg-[#201A35]"
              >
                <RotateCw size={16} color={isDark ? "#A78BFA" : "#7C3AED"} />
                <Text className="text-sm font-bold text-[#191329] dark:text-[#F5F3FF]">
                  Retry verification
                </Text>
              </Pressable>

              <Pressable
                onPress={() => router.replace("/" as Href)}
                className="min-h-12 w-full flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 dark:bg-[#A78BFA]"
              >
                <ArrowLeft size={16} color={isDark ? "#1B1530" : "#FFFFFF"} />
                <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                  Back to sign in
                </Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <ActivityIndicator
              size="large"
              color={isDark ? "#A78BFA" : "#7C3AED"}
            />
            <Text className="mt-5 text-center text-base font-bold text-[#191329] dark:text-[#F5F3FF]">
              {statusMessage}
            </Text>
            <Text className="mt-1.5 text-center text-xs text-[#706B80] dark:text-[#AAA3BB]">
              Taking you straight into ServeNext
            </Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
