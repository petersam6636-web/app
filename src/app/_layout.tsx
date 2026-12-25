import { useEffect, useRef } from "react";
import { Stack, usePathname, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";

import { supabase } from "@/lib/supabase-client";
import { hydrateAppTheme } from "@/lib/theme";
import {
  completeAuthFromUrl,
  isAuthCallbackUrl,
  isInteractiveOAuthActive,
} from "@/lib/auth-utils";
import "../global.css";

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { colorScheme } = useColorScheme();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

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
        if (pathnameRef.current !== "/forgetpassword") {
          router.replace("/forgetpassword" as Href);
        }
      }
    });

    const handleDeepLink = async (
      url: string | null,
      fromInitialUrl: boolean
    ) => {
      if (!active || !isAuthCallbackUrl(url)) return;
      // Let the dedicated /auth/callback screen display its own error/retry UI.
      if (pathnameRef.current === "/auth/callback") {
        return;
      }
      // When index.tsx is actively running handleGoogleSignIn, let it own the
      // exchange outcome and single navigation call. Cold-launch initial URLs
      // (e.g., Android killed the app during Chrome Custom Tab sign-in) still run.
      if (!fromInitialUrl && isInteractiveOAuthActive()) {
        return;
      }

      try {
        const outcome = await completeAuthFromUrl(url!);
        if (!active) return;
        if (
          outcome.kind === "recovery" &&
          pathnameRef.current !== "/forgetpassword"
        ) {
          router.replace("/forgetpassword" as Href);
        } else if (
          outcome.kind === "authenticated" &&
          pathnameRef.current !== outcome.destination
        ) {
          router.replace(outcome.destination as Href);
        }
      } catch (err) {
        console.warn("Deep-link auth handling failed:", err);
      }
    };

    const linkSub = Linking.addEventListener("url", ({ url }) => {
      void handleDeepLink(url, false);
    });

    void Linking.getInitialURL().then((initialUrl) => {
      void handleDeepLink(initialUrl, true);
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
