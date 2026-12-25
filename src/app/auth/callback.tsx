import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useURL } from "expo-linking";

import { supabase } from "@/lib/supabase-client";
import { getAdminDestination } from "@/lib/role-routing";

export default function AuthCallback() {
  const router = useRouter();
  const url = useURL();
  const started = useRef(false);
  const [message, setMessage] = useState("Completing authentication...");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    async function completeAuth() {
      try {
        const callbackUrl = url ? new URL(url) : null;
        const code = callbackUrl?.searchParams.get("code");

        if (code) {
          const { data, error } =
            await supabase.auth.exchangeCodeForSession(code);

          if (error) throw error;

          router.replace(
            getAdminDestination(data.user) ?? "/home"
          );
          return;
        }

        const hashParams = new URLSearchParams(
          callbackUrl?.hash.replace(/^#/, "") ?? ""
        );
        const accessToken =
          callbackUrl?.searchParams.get("access_token") ??
          hashParams.get("access_token");
        const refreshToken =
          callbackUrl?.searchParams.get("refresh_token") ??
          hashParams.get("refresh_token");

        if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (error) throw error;

          router.replace(
            getAdminDestination(data.user) ?? "/home"
          );
          return;
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (data.session) {
          router.replace(
            getAdminDestination(data.session.user) ?? "/home"
          );
          return;
        }

        throw new Error("The authentication link did not contain a valid session.");
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not complete authentication."
        );
      }
    }

    void completeAuth();
  }, [router, url]);

  return (
    <View className="flex-1 items-center justify-center bg-[#F8F7FC] px-6 dark:bg-[#090714]">
      <ActivityIndicator size="large" color="#7C3AED" />
      <Text className="mt-4 text-center text-sm font-semibold text-[#191329] dark:text-[#F5F3FF]">
        {message}
      </Text>
    </View>
  );
}
