import * as Linking from "expo-linking";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase-client";
import { getAdminDestination } from "@/lib/role-routing";

export const APP_SCHEME = "servenext";

export function getAuthRedirectUrl(): string {
  return Linking.createURL("auth/callback", { scheme: APP_SCHEME });
}

export function getResetRedirectUrl(): string {
  return Linking.createURL("forgetpassword", { scheme: APP_SCHEME });
}

export interface ParsedAuthCallback {
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  type: string | null;
  error: string | null;
  errorDescription: string | null;
}

function safeDecode(value: string | null): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

export function parseAuthCallbackUrl(rawUrl: string): ParsedAuthCallback {
  let search = "";
  let hash = "";

  try {
    const parsed = new URL(rawUrl);
    search = parsed.search;
    hash = parsed.hash;
  } catch {
    const hashIndex = rawUrl.indexOf("#");
    const withoutHash = hashIndex >= 0 ? rawUrl.slice(0, hashIndex) : rawUrl;
    hash = hashIndex >= 0 ? rawUrl.slice(hashIndex) : "";
    const queryIndex = withoutHash.indexOf("?");
    search = queryIndex >= 0 ? withoutHash.slice(queryIndex) : "";
  }

  const queryParams = new URLSearchParams(search.replace(/^\?/, ""));
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));

  return {
    code: queryParams.get("code") ?? hashParams.get("code"),
    accessToken:
      queryParams.get("access_token") ?? hashParams.get("access_token"),
    refreshToken:
      queryParams.get("refresh_token") ?? hashParams.get("refresh_token"),
    type: queryParams.get("type") ?? hashParams.get("type"),
    error: queryParams.get("error") ?? hashParams.get("error"),
    errorDescription: safeDecode(
      queryParams.get("error_description") ??
        hashParams.get("error_description")
    ),
  };
}

export type AuthCallbackOutcome =
  | { kind: "recovery"; user: User | null }
  | { kind: "authenticated"; user: User; destination: string }
  | { kind: "none" };

export async function completeAuthFromUrl(
  rawUrl: string
): Promise<AuthCallbackOutcome> {
  const params = parseAuthCallbackUrl(rawUrl);

  if (params.error) {
    throw new Error(
      params.errorDescription || params.error || "Authentication was declined."
    );
  }

  if (params.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(
      params.code
    );
    if (error) throw error;
    if (!data.user) {
      throw new Error("Signed in, but your account profile could not be loaded.");
    }

    if (params.type === "recovery") {
      return { kind: "recovery", user: data.user };
    }

    return {
      kind: "authenticated",
      user: data.user,
      destination: getAdminDestination(data.user) ?? "/home",
    };
  }

  if (params.accessToken && params.refreshToken) {
    const { data, error } = await supabase.auth.setSession({
      access_token: params.accessToken,
      refresh_token: params.refreshToken,
    });
    if (error) throw error;
    if (!data.user) {
      throw new Error("Could not restore your account session.");
    }

    if (params.type === "recovery") {
      return { kind: "recovery", user: data.user };
    }

    return {
      kind: "authenticated",
      user: data.user,
      destination: getAdminDestination(data.user) ?? "/home",
    };
  }

  return { kind: "none" };
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function getFriendlyAuthError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Something went wrong. Please try again.";

  const lower = raw.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address before signing in.";
  }
  if (lower.includes("user already registered")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (lower.includes("network") || lower.includes("fetch failed")) {
    return "Network error. Check your internet connection and try again.";
  }
  if (lower.includes("rate limit")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (lower.includes("pkce") || lower.includes("code verifier")) {
    return "This sign-in link expired or was opened on another device. Please try again.";
  }

  return raw;
}
