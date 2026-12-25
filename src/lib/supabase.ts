import "react-native-url-polyfill/auto";
import { AppState, Platform, type AppStateStatus } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const rawSupabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

const hasValidUrl = Boolean(
  rawSupabaseUrl && /^https?:\/\//i.test(rawSupabaseUrl)
);

export const isSupabaseConfigured = Boolean(hasValidUrl && rawSupabaseKey);

if (!isSupabaseConfigured) {
  console.warn(
    "Missing or invalid EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Configure them in .env to enable live Supabase auth and data."
  );
}

const supabaseUrl = hasValidUrl
  ? rawSupabaseUrl!
  : "https://placeholder.supabase.co";
const supabaseKey = rawSupabaseKey || "placeholder-publishable-key";

const safeStorage =
  Platform.OS === "web" && typeof window === "undefined"
    ? undefined
    : AsyncStorage;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: safeStorage,
    flowType: "pkce",
    persistSession: Boolean(safeStorage),
    autoRefreshToken: Boolean(safeStorage),
    detectSessionInUrl: false,
  },
});

// Keep Supabase token auto-refresh synced with React Native AppState
let appStateSubscriptionRegistered = false;

export function registerSupabaseAuthAppState() {
  if (appStateSubscriptionRegistered || Platform.OS === "web") return;
  appStateSubscriptionRegistered = true;

  AppState.addEventListener("change", (state: AppStateStatus) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });

  if (AppState.currentState === "active") {
    supabase.auth.startAutoRefresh();
  }
}

registerSupabaseAuthAppState();
