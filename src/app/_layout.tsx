import { useEffect } from "react";
import { Stack, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";

import { supabase } from "@/lib/supabase-client";
import { hydrateAppTheme } from "@/lib/theme";
import { completeAuthFromUrl } from "@/lib/auth-utils";
import "../global.css";

export default function RootLayout() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();

  useEffect(() => {
    void hydrateAppTheme();
  }, []);

  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        router.replace("/forgetpassword" as Href);
      }
    });

    const handleDeepLink = async (url: string | null) => {
      if (!active || !url) return;
      if (!url.includes("auth/callback") && !url.includes("forgetpassword")) {
        return;
      }
      try {
        const outcome = await completeAuthFromUrl(url);
        if (!active) return;
        if (outcome.kind === "recovery") {
          router.replace("/forgetpassword" as Href);
        } else if (outcome.kind === "authenticated") {
          router.replace(outcome.destination as Href);
        }
      } catch {
        // Individual auth screens display actionable error states if needed
      }
    };

    const linkSub = Linking.addEventListener("url", ({ url }) => {
      void handleDeepLink(url);
    });

    void Linking.getInitialURL().then((initialUrl) => {
      void handleDeepLink(initialUrl);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      linkSub.remove();
    };
  }, [router]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "fade_from_bottom",
          }}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
