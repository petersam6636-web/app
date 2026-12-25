import { Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "servenext-theme";
const listeners = new Set<() => void>();

let cachedTheme: AppTheme =
  Appearance.getColorScheme() === "dark" ? "dark" : "light";
let hydrated = false;

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener failures
    }
  });
}

export async function hydrateAppTheme(): Promise<AppTheme> {
  if (hydrated) return cachedTheme;
  try {
    const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      cachedTheme = saved;
    } else {
      cachedTheme = Appearance.getColorScheme() === "dark" ? "dark" : "light";
    }
  } catch {
    // Keep device color scheme fallback
  } finally {
    hydrated = true;
    notifyListeners();
  }
  return cachedTheme;
}

export function getThemeSnapshot(): AppTheme {
  if (!hydrated) {
    void hydrateAppTheme();
  }
  return cachedTheme;
}

export function subscribeToTheme(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function setAppTheme(theme: AppTheme) {
  cachedTheme = theme;
  hydrated = true;
  void AsyncStorage.setItem(THEME_STORAGE_KEY, theme).catch(() => {
    // Theme still stays active in memory for this session
  });
  notifyListeners();
}