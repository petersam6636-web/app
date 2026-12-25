import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Linking from "expo-linking";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase-client";
import { getAdminDestination } from "@/lib/role-routing";

export const APP_SCHEME = "servenext";

export const AUTH_TIMEOUTS = {
  OAUTH_INIT_MS: 15_000,
  BROWSER_SESSION_MS: 120_000,
  TOKEN_EXCHANGE_MS: 20_000,
  SESSION_CHECK_MS: 10_000,
  DATA_LOAD_MS: 12_000,
  PROFILE_CHECK_MS: 4_000,
} as const;

const ALLOWED_NEXT_PREFIXES = [
  "/home",
  "/home/admin",
  "/link",
  "/update",
  "/forgetpassword",
] as const;

/**
 * Validates an optional ?next=... parameter so ServeNext never redirects to
 * an external URL, a custom scheme like servenext:///, or an unmatched route.
 */
export function sanitizeInternalNextPath(
  rawNext: string | string[] | null | undefined
): string | null {
  const value = Array.isArray(rawNext) ? rawNext[0] : rawNext;
  if (!value || typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (trimmed.includes("://")) return null;

  const pathOnly = trimmed.split("?")[0].split("#")[0];
  const isAllowed = ALLOWED_NEXT_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)
  );

  return isAllowed ? trimmed : null;
}

/**
 * Resolves the authenticated user's profile and role (fail-soft with short
 * timeouts) and always returns a real, existing Expo Router destination.
 */
export async function resolvePostAuthDestination(
  user: User,
  nextPath?: string | null
): Promise<string> {
  const safeNext = sanitizeInternalNextPath(nextPath);
  const adminDestination = getAdminDestination(user);

  // Best-effort read of the user's existing profile and role records so
  // login checks account metadata without ever blocking or hanging on missing rows.
  await Promise.allSettled([
    withTimeout(
      supabase
        .from("profiles")
        .select("user_id, full_name")
        .eq("user_id", user.id)
        .maybeSingle(),
      AUTH_TIMEOUTS.PROFILE_CHECK_MS,
      "Checking user profile"
    ),
    withTimeout(
      supabase
        .from("roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
      AUTH_TIMEOUTS.PROFILE_CHECK_MS,
      "Checking user role"
    ),
  ]);

  if (safeNext) {
    const nextPathOnly = safeNext.split("?")[0];
    if (nextPathOnly === "/home/admin" && !adminDestination) {
      return "/home";
    }
    return safeNext;
  }

  return adminDestination ?? "/home";
}

export function withTimeout<T>(
  promise: PromiseLike<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);

    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Resolves the right OAuth redirect URI for the current runtime:
 * - Standalone / Dev Client (Android & iOS): servenext://auth/callback
 * - Expo Go: exp://<host>/--/auth/callback (so Google actually returns to Expo Go!)
 * - Web preview: <origin>/auth/callback
 */
export function getAuthRedirectUrl(): string {
  if (Platform.OS === "web") {
    return Linking.createURL("auth/callback");
  }
  const isExpoGo =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  if (isExpoGo) {
    return Linking.createURL("auth/callback");
  }
  return Linking.createURL("auth/callback", { scheme: APP_SCHEME });
}

export function getResetRedirectUrl(): string {
  if (Platform.OS === "web") {
    return Linking.createURL("forgetpassword");
  }
  const isExpoGo =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  if (isExpoGo) {
    return Linking.createURL("forgetpassword");
  }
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
  | { kind: "recovery"; user: User | null; session: Session | null }
  | { kind: "authenticated"; user: User; session: Session | null; destination: string }
  | { kind: "none" };

// Single-flight deduplication so _layout.tsx, index.tsx, and auth/callback.tsx
// NEVER call exchangeCodeForSession() twice for the same single-use PKCE code!
const inFlightByKey = new Map<string, Promise<AuthCallbackOutcome>>();
const completedOutcomes = new Map<string, AuthCallbackOutcome>();
const MAX_CACHED_OUTCOMES = 12;

function cacheOutcome(key: string, outcome: AuthCallbackOutcome) {
  if (completedOutcomes.size >= MAX_CACHED_OUTCOMES) {
    const oldestKey = completedOutcomes.keys().next().value;
    if (oldestKey) completedOutcomes.delete(oldestKey);
  }
  completedOutcomes.set(key, outcome);
}

let interactiveOAuthActive = false;

export function setInteractiveOAuthActive(active: boolean) {
  interactiveOAuthActive = active;
}

export function isInteractiveOAuthActive(): boolean {
  return interactiveOAuthActive;
}

export function isAuthCallbackUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.includes("auth/callback") ||
    url.includes("forgetpassword") ||
    /[?&#](code|access_token|error)=/.test(url)
  );
}

export async function completeAuthFromUrl(
  rawUrl: string
): Promise<AuthCallbackOutcome> {
  const params = parseAuthCallbackUrl(rawUrl);

  if (params.error) {
    throw new Error(
      params.errorDescription || params.error || "Authentication was declined."
    );
  }

  const dedupeKey = params.code
    ? `code:${params.code}`
    : params.accessToken
      ? `token:${params.accessToken.slice(0, 24)}`
      : null;

  if (!dedupeKey) {
    return { kind: "none" };
  }

  // Return cached success if another listener already completed this exact code/token
  const cached = completedOutcomes.get(dedupeKey);
  if (cached) {
    return cached;
  }

  // Join the in-flight promise instead of firing a duplicate Supabase auth lock request
  const existing = inFlightByKey.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const task = (async (): Promise<AuthCallbackOutcome> => {
    try {
      if (params.code) {
        const { data, error } = await withTimeout(
          supabase.auth.exchangeCodeForSession(params.code),
          AUTH_TIMEOUTS.TOKEN_EXCHANGE_MS,
          "Exchanging Google authorization code"
        );
        if (error) {
          // Handle rare case where session was already created by a parallel flow
          const fallback = await withTimeout(
            supabase.auth.getSession(),
            AUTH_TIMEOUTS.SESSION_CHECK_MS,
            "Verifying session"
          ).catch(() => null);
          if (fallback?.data.session?.user) {
            const recovered: AuthCallbackOutcome =
              params.type === "recovery"
                ? {
                    kind: "recovery",
                    user: fallback.data.session.user,
                    session: fallback.data.session,
                  }
                : {
                    kind: "authenticated",
                    user: fallback.data.session.user,
                    session: fallback.data.session,
                    destination:
                      getAdminDestination(fallback.data.session.user) ?? "/home",
                  };
            cacheOutcome(dedupeKey, recovered);
            return recovered;
          }
          throw error;
        }

        if (!data.user) {
          throw new Error(
            "Signed in, but your account profile could not be loaded."
          );
        }

        const outcome: AuthCallbackOutcome =
          params.type === "recovery"
            ? { kind: "recovery", user: data.user, session: data.session }
            : {
                kind: "authenticated",
                user: data.user,
                session: data.session,
                destination: getAdminDestination(data.user) ?? "/home",
              };
        cacheOutcome(dedupeKey, outcome);
        return outcome;
      }

      if (params.accessToken && params.refreshToken) {
        const { data, error } = await withTimeout(
          supabase.auth.setSession({
            access_token: params.accessToken,
            refresh_token: params.refreshToken,
          }),
          AUTH_TIMEOUTS.TOKEN_EXCHANGE_MS,
          "Establishing Supabase session"
        );
        if (error) throw error;
        if (!data.user) {
          throw new Error("Could not restore your account session.");
        }

        const outcome: AuthCallbackOutcome =
          params.type === "recovery"
            ? { kind: "recovery", user: data.user, session: data.session }
            : {
                kind: "authenticated",
                user: data.user,
                session: data.session,
                destination: getAdminDestination(data.user) ?? "/home",
              };
        cacheOutcome(dedupeKey, outcome);
        return outcome;
      }

      return { kind: "none" };
    } finally {
      inFlightByKey.delete(dedupeKey);
    }
  })();

  inFlightByKey.set(dedupeKey, task);
  return task;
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

  if (lower.includes("timed out")) {
    return `${raw} Check your connection and tap Retry.`;
  }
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
    return "This sign-in link expired or started on another device. Please tap Continue with Google again.";
  }
  if (lower.includes("redirect") && lower.includes("allow")) {
    return "This app redirect URL is not allowed in Supabase Authentication settings yet.";
  }
  if (lower.includes("access_denied") || lower.includes("cancelled")) {
    return "Google sign-in was cancelled. You can try again anytime.";
  }

  return raw;
}
