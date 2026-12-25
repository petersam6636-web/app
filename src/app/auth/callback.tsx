import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { AlertCircle, ArrowLeft } from "lucide-react-native";
import { useColorScheme } from "nativewind";

import { supabase } from "@/lib/supabase-client";
import { getAdminDestination } from "@/lib/role-routing";
import { completeAuthFromUrl, getFriendlyAuthError } from "@/lib/auth-utils";

export default function AuthCallback() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const url = Linking.useURL();

  const processedUrlsRef = useRef<Set<string>>(new Set());
  const resolvedRef = useRef(false);

  const [statusMessage, setStatusMessage] = useState(
    "Completing sign-in..."
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      if (resolvedRef.current) return;

      const candidateUrl = url ?? (await Linking.getInitialURL());

      if (candidateUrl && processedUrlsRef.current.has(candidateUrl)) {
        return;
      }

      if (candidateUrl) {
        processedUrlsRef.current.add(candidateUrl);
        try {
          const outcome = await completeAuthFromUrl(candidateUrl);
          if (!active) return;

          if (outcome.kind === "recovery") {
            resolvedRef.current = true;
            router.replace("/forgetpassword" as Href);
            return;
          }

          if (outcome.kind === "authenticated") {
            resolvedRef.current = true;
            setStatusMessage("Welcome to ServeNext!");
            router.replace(outcome.destination as Href);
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
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error) throw error;

        if (data.session?.user) {
          resolvedRef.current = true;
          router.replace(
            (getAdminDestination(data.session.user) ?? "/home") as Href
          );
          return;
        }

        // Wait briefly for a late-arriving deep link on cold start before showing an error
        if (!candidateUrl) {
          return;
        }

        setErrorMessage(
          "We couldn't verify this sign-in link. Please return to sign in and try again."
        );
      } catch (error) {
        if (!active) return;
        setErrorMessage(getFriendlyAuthError(error));
      }
    }

    void completeAuth();

    return () => {
      active = false;
    };
  }, [router, url]);

  // Fallback timeout when opened without any callback URL or session
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!resolvedRef.current && !url) {
        setErrorMessage((prev) =>
          prev ??
          "Sign-in timed out before returning to ServeNext. Please try again."
        );
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [url]);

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
            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="mt-6 min-h-12 w-full flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5 dark:bg-[#A78BFA]"
            >
              <ArrowLeft size={16} color={isDark ? "#1B1530" : "#FFFFFF"} />
              <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                Back to sign in
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={isDark ? "#A78BFA" : "#7C3AED"} />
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
