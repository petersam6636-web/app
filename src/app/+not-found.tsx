import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { useColorScheme } from "nativewind";

import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";
import {
  AUTH_TIMEOUTS,
  completeAuthFromUrl,
  isAuthCallbackUrl,
  resolvePostAuthDestination,
  withTimeout,
} from "@/lib/auth-utils";

export default function NotFoundScreen() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const redirectedRef = useRef(false);
  const [status, setStatus] = useState("Returning to ServeNext...");

  useEffect(() => {
    let active = true;

    const goTo = (href: string) => {
      if (!active || redirectedRef.current) return;
      redirectedRef.current = true;
      router.replace(href as Href);
    };

    async function recoverRoute() {
      try {
        const initialUrl = await Linking.getInitialURL().catch(() => null);
        if (isAuthCallbackUrl(initialUrl)) {
          setStatus("Completing sign-in...");
          const outcome = await completeAuthFromUrl(initialUrl!);
          if (!active) return;

          if (outcome.kind === "recovery") {
            goTo("/forgetpassword");
            return;
          }

          if (outcome.kind === "authenticated") {
            goTo(outcome.destination);
            return;
          }
        }

        if (!isSupabaseConfigured) {
          goTo("/");
          return;
        }

        const { data } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_TIMEOUTS.SESSION_CHECK_MS,
          "Checking session"
        );
        if (!active) return;

        if (data.session?.user) {
          const destination = await resolvePostAuthDestination(
            data.session.user
          );
          goTo(destination);
          return;
        }

        goTo("/");
      } catch {
        goTo("/");
      }
    }

    void recoverRoute();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <SafeAreaView className="flex-1 items-center justify-center bg-[#F8F7FC] px-6 dark:bg-[#090714]">
      <View className="w-full max-w-[340px] items-center rounded-3xl border border-[#E8E2F0] bg-white p-8 dark:border-[#302844] dark:bg-[#151225]">
        <ActivityIndicator
          size="large"
          color={isDark ? "#A78BFA" : "#7C3AED"}
        />
        <Text className="mt-4 text-center text-base font-bold text-[#191329] dark:text-[#F5F3FF]">
          {status}
        </Text>
        <Text className="mt-1.5 text-center text-xs text-[#706B80] dark:text-[#AAA3BB]">
          Redirecting you to a valid screen inside the app.
        </Text>
        <Pressable
          onPress={() => router.replace("/" as Href)}
          className="mt-6 min-h-11 w-full items-center justify-center rounded-xl bg-[#7C3AED] px-5"
        >
          <Text className="text-sm font-bold text-white">Go to ServeNext</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
