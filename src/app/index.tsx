import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
} from "react-native-reanimated";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useColorScheme } from "nativewind";
import Svg, { Path } from "react-native-svg";

import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";
import {
  AUTH_TIMEOUTS,
  completeAuthFromUrl,
  getAuthRedirectUrl,
  getFriendlyAuthError,
  isAuthCallbackUrl,
  isValidEmail,
  resolvePostAuthDestination,
  sanitizeInternalNextPath,
  setInteractiveOAuthActive,
  withTimeout,
} from "@/lib/auth-utils";
import Loading from "@/app/home/Loading";

WebBrowser.maybeCompleteAuthSession();

type AuthMode = "sign-in" | "sign-up";

function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  );
}

function getPasswordStrength(value: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!value) return { score: 0, label: "", color: "#E8E2F0" };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  if (score <= 1) return { score: 1, label: "Weak", color: "#EF4444" };
  if (score === 2) return { score: 2, label: "Fair", color: "#F59E0B" };
  if (score === 3) return { score: 3, label: "Good", color: "#10B981" };
  return { score: 4, label: "Strong", color: "#7C3AED" };
}

export default function RegisterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string | string[] }>();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const redirectStarted = useRef(false);
  const authRequestInFlight = useRef(false);

  const [checkingSession, setCheckingSession] = useState(isSupabaseConfigured);
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleStatus, setGoogleStatus] = useState("Connecting with Google...");

  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const oauthRedirectUrl = useMemo(() => getAuthRedirectUrl(), []);
  const safeNextPath = useMemo(
    () => sanitizeInternalNextPath(params.next),
    [params.next]
  );
  const passwordStrength = useMemo(
    () => getPasswordStrength(password),
    [password]
  );

  const colors = {
    bg: isDark ? "#090714" : "#F8F7FC",
    card: isDark ? "#151225" : "#FFFFFF",
    surface: isDark ? "#0F0C1C" : "#F8F7FC",
    text: isDark ? "#F5F3FF" : "#191329",
    muted: isDark ? "#AAA3BB" : "#706B80",
    border: isDark ? "#302844" : "#E8E2F0",
    tabBg: isDark ? "#201A35" : "#F1EDFA",
    purple: isDark ? "#A78BFA" : "#7C3AED",
    onPurple: isDark ? "#1B1530" : "#FFFFFF",
    primaryButton: "#7C3AED",
    primaryButtonPressed: "#6D28D9",
    onPrimaryButton: "#FFFFFF",
  };

  const redirectUser = useCallback(
    (destination: string) => {
      if (redirectStarted.current) return;
      redirectStarted.current = true;
      router.replace(destination as Href);
    },
    [router]
  );

  // Check existing persisted session before showing the auth screen
  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY" && session) {
        redirectUser("/forgetpassword");
        return;
      }

      // When handleSubmit or handleGoogleSignIn is actively running, let that
      // handler check profile/role and trigger the single navigation call so
      // listeners never fire competing redirects simultaneously.
      if (authRequestInFlight.current) {
        return;
      }

      if (
        (event === "INITIAL_SESSION" || event === "SIGNED_IN") &&
        session?.user
      ) {
        void resolvePostAuthDestination(session.user, safeNextPath).then(
          (destination) => {
            if (active) redirectUser(destination);
          }
        );
      }
    });

    if (!isSupabaseConfigured) {
      return;
    }

    withTimeout(
      supabase.auth.getSession(),
      AUTH_TIMEOUTS.SESSION_CHECK_MS,
      "Session verification"
    )
      .then(async ({ data, error }) => {
        if (!active) return;

        if (error) {
          setIsError(true);
          setMessage("We couldn't verify your session. Please sign in again.");
          setCheckingSession(false);
          return;
        }

        if (data.session?.user) {
          const destination = await resolvePostAuthDestination(
            data.session.user,
            safeNextPath
          );
          if (active) redirectUser(destination);
          return;
        }

        setCheckingSession(false);
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });

    // Guarantee startup loading never hangs indefinitely
    const safetyTimer = setTimeout(() => {
      if (active) setCheckingSession(false);
    }, AUTH_TIMEOUTS.SESSION_CHECK_MS + 1_000);

    return () => {
      active = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [redirectUser, safeNextPath]);

  const switchMode = (nextMode: AuthMode) => {
    if (loading || mode === nextMode) return;
    setMode(nextMode);
    setMessage("");
    setIsError(false);
  };

  // Email & password sign-in / registration
  async function handleSubmit() {
    if (loading || authRequestInFlight.current) return;
    Keyboard.dismiss();

    const trimmedEmail = email.trim().toLowerCase();

    setMessage("");
    setIsError(false);

    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setIsError(true);
      setMessage("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setIsError(true);
      setMessage("Password must be at least 8 characters long.");
      return;
    }

    if (mode === "sign-up" && password !== confirmPassword) {
      setIsError(true);
      setMessage("Your passwords don't match. Please double-check them.");
      return;
    }

    if (!isSupabaseConfigured) {
      setIsError(true);
      setMessage(
        "Supabase environment variables are missing. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your .env file."
      );
      return;
    }

    authRequestInFlight.current = true;
    setLoading(true);

    try {
      if (mode === "sign-in") {
        // Pure in-app email/password login: never uses OAuth or servenext:/// redirects
        const { data, error } = await withTimeout(
          supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          }),
          AUTH_TIMEOUTS.TOKEN_EXCHANGE_MS,
          "Signing in"
        );

        if (error) throw error;
        if (!data.session || !data.user) {
          throw new Error("Could not establish your account session.");
        }

        const destination = await resolvePostAuthDestination(
          data.user,
          safeNextPath
        );
        redirectUser(destination);
        return;
      }

      const { data, error } = await withTimeout(
        supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: oauthRedirectUrl,
          },
        }),
        AUTH_TIMEOUTS.TOKEN_EXCHANGE_MS,
        "Creating account"
      );

      if (error) throw error;

      if (data.session?.user) {
        const destination = await resolvePostAuthDestination(
          data.session.user,
          safeNextPath
        );
        redirectUser(destination);
        return;
      }

      setIsError(false);
      setMessage(
        "Account created! Check your email inbox and tap the verification link to open ServeNext."
      );
    } catch (error) {
      setIsError(true);
      setMessage(getFriendlyAuthError(error));
    } finally {
      authRequestInFlight.current = false;
      setLoading(false);
    }
  }

  // Native mobile Google OAuth returning straight to ServeNext with race + timeout protection
  async function handleGoogleSignIn() {
    if (loading || authRequestInFlight.current) return;
    Keyboard.dismiss();

    if (!isSupabaseConfigured) {
      setIsError(true);
      setMessage(
        "Supabase environment variables are missing. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your .env file."
      );
      return;
    }

    authRequestInFlight.current = true;
    setInteractiveOAuthActive(true);
    setLoading(true);
    setGoogleLoading(true);
    setGoogleStatus("Opening Google...");
    setMessage("");
    setIsError(false);

    const linkHolder: { sub: { remove: () => void } | null } = { sub: null };

    try {
      const { data, error } = await withTimeout(
        supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: oauthRedirectUrl,
            skipBrowserRedirect: true,
            queryParams: {
              prompt: "select_account",
            },
          },
        }),
        AUTH_TIMEOUTS.OAUTH_INIT_MS,
        "Starting Google sign-in"
      );

      if (error) throw error;
      if (!data.url) {
        throw new Error("Google sign-in could not be started. Please try again.");
      }

      // Race WebBrowser.openAuthSessionAsync against Linking URL event AND a hard timeout.
      // On Android Chrome Custom Tabs, the deep link frequently fires before (or without)
      // openAuthSessionAsync resolving, which previously caused multi-minute hangs.
      const callbackUrlPromise = new Promise<
        { kind: "url"; url: string } | { kind: "cancel" }
      >((resolve, reject) => {
        let settled = false;
        let cancelGraceTimer: ReturnType<typeof setTimeout> | null = null;

        const clearTimers = () => {
          clearTimeout(browserTimer);
          if (cancelGraceTimer) {
            clearTimeout(cancelGraceTimer);
            cancelGraceTimer = null;
          }
        };

        const browserTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          clearTimers();
          reject(
            new Error(
              "Google sign-in timed out before returning to ServeNext."
            )
          );
        }, AUTH_TIMEOUTS.BROWSER_SESSION_MS);

        const settle = (value: { kind: "url"; url: string } | { kind: "cancel" }) => {
          if (settled) return;
          settled = true;
          clearTimers();
          resolve(value);
        };

        linkHolder.sub = Linking.addEventListener("url", ({ url }) => {
          if (isAuthCallbackUrl(url)) {
            try {
              WebBrowser.dismissAuthSession();
            } catch {
              // Ignore on platforms where dismissAuthSession is a no-op/unsupported
            }
            settle({ kind: "url", url });
          }
        });

        WebBrowser.openAuthSessionAsync(data.url, oauthRedirectUrl, {
          preferEphemeralSession: false,
          showInRecents: true,
        })
          .then((browserResult) => {
            if (settled) return;
            if (browserResult.type === "success" && browserResult.url) {
              settle({ kind: "url", url: browserResult.url });
              return;
            }
            if (
              browserResult.type === "cancel" ||
              browserResult.type === "dismiss"
            ) {
              // Give a tiny window for a simultaneous Linking deep-link event on Android
              cancelGraceTimer = setTimeout(
                () => settle({ kind: "cancel" }),
                400
              );
              return;
            }
            settle({ kind: "cancel" });
          })
          .catch((browserError) => {
            if (settled) return;
            settled = true;
            clearTimers();
            reject(browserError);
          });
      });

      const browserOutcome = await callbackUrlPromise;

      if (browserOutcome.kind === "cancel") {
        // Double-check whether a session arrived right as the sheet closed
        const check = await withTimeout(
          supabase.auth.getSession(),
          AUTH_TIMEOUTS.SESSION_CHECK_MS,
          "Checking session"
        ).catch(() => null);
        if (check?.data.session?.user) {
          const destination = await resolvePostAuthDestination(
            check.data.session.user,
            safeNextPath
          );
          redirectUser(destination);
        }
        return;
      }

      setGoogleStatus("Finishing sign-in...");
      const outcome = await completeAuthFromUrl(browserOutcome.url);

      if (outcome.kind === "authenticated") {
        setGoogleStatus("Opening ServeNext...");
        const destination = await resolvePostAuthDestination(
          outcome.user,
          safeNextPath
        );
        redirectUser(destination);
        return;
      }

      if (outcome.kind === "recovery") {
        redirectUser("/forgetpassword");
        return;
      }

      const { data: sessionData } = await withTimeout(
        supabase.auth.getSession(),
        AUTH_TIMEOUTS.SESSION_CHECK_MS,
        "Checking session"
      );
      if (sessionData.session?.user) {
        const destination = await resolvePostAuthDestination(
          sessionData.session.user,
          safeNextPath
        );
        redirectUser(destination);
        return;
      }

      throw new Error(
        `Could not complete Google sign-in. Make sure "${oauthRedirectUrl}" is allowed in Supabase Redirect URLs.`
      );
    } catch (error) {
      setIsError(true);
      setMessage(getFriendlyAuthError(error));
    } finally {
      linkHolder.sub?.remove();
      setInteractiveOAuthActive(false);
      authRequestInFlight.current = false;
      setLoading(false);
      setGoogleLoading(false);
      setGoogleStatus("Connecting with Google...");
    }
  }

  if (checkingSession) {
    return (
      <SafeAreaView
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: colors.bg }}
      >
        <Animated.View
          entering={FadeIn.duration(300)}
          className="items-center gap-4"
        >
          <View className="h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-[#7C3AED]">
            <Image
              source={require("@/assets/images/servenext-logo.png")}
              className="h-full w-full"
              resizeMode="cover"
            />
          </View>
          <Text
            className="text-xl font-extrabold tracking-tight"
            style={{ color: colors.text }}
          >
            ServeNext
          </Text>
          <View className="h-24 w-48">
            <Loading label="Checking your session..." />
          </View>
        </Animated.View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: colors.bg }}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 18,
            paddingVertical: 24,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={FadeInDown.duration(380).springify().damping(18)}
            layout={LinearTransition.duration(220)}
            className="mx-auto w-full max-w-[420px] rounded-[28px] border p-6"
            style={{
              backgroundColor: colors.card,
              borderColor: colors.border,
              shadowColor: isDark ? "#000000" : "#7C3AED",
              shadowOpacity: isDark ? 0.35 : 0.08,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 10 },
              elevation: 6,
            }}
          >
            {/* Brand Header */}
            <View className="mb-6 flex-row items-center justify-between">
              <View className="flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center overflow-hidden rounded-[14px] bg-[#7C3AED]">
                  <Image
                    source={require("@/assets/images/servenext-logo.png")}
                    className="h-full w-full"
                    resizeMode="cover"
                  />
                </View>
                <View>
                  <Text
                    className="text-[19px] font-extrabold tracking-tight"
                    style={{ color: colors.text }}
                  >
                    ServeNext
                  </Text>
                  <Text
                    className="text-[11px] font-medium"
                    style={{ color: colors.muted }}
                  >
                    Connected teams & services
                  </Text>
                </View>
              </View>
            </View>

            {/* Heading */}
            <View className="mb-5">
              <Text
                className="text-[28px] font-extrabold leading-[34px] tracking-tight"
                style={{ color: colors.text }}
              >
                {mode === "sign-in" ? "Welcome back" : "Create your account"}
              </Text>
              <Text
                className="mt-1.5 text-sm leading-5"
                style={{ color: colors.muted }}
              >
                {mode === "sign-in"
                  ? "Sign in to continue your conversations, queues, and updates."
                  : "Set up your ServeNext profile in seconds."}
              </Text>
            </View>

            {/* Mode Switcher */}
            <View
              className="mb-5 flex-row gap-1 rounded-[14px] border p-1"
              style={{
                backgroundColor: colors.tabBg,
                borderColor: colors.border,
              }}
            >
              {(["sign-in", "sign-up"] as AuthMode[]).map((item) => {
                const active = mode === item;
                return (
                  <Pressable
                    key={item}
                    onPress={() => switchMode(item)}
                    className="min-h-11 flex-1 items-center justify-center rounded-[11px]"
                    style={({ pressed }) => ({
                      backgroundColor: active
                        ? pressed
                          ? colors.primaryButtonPressed
                          : colors.primaryButton
                        : "transparent",
                      shadowColor: "#7C3AED",
                      shadowOpacity: active ? 0.3 : 0,
                      shadowRadius: 8,
                      shadowOffset: { width: 0, height: 3 },
                      elevation: active ? 4 : 0,
                    })}
                  >
                    <Text
                      className="text-[13px] font-extrabold"
                      style={{
                        color: active ? colors.onPrimaryButton : colors.muted,
                      }}
                    >
                      {item === "sign-in" ? "Sign in" : "Create account"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Continue with Google */}
            <Pressable
              disabled={loading}
              onPress={() => void handleGoogleSignIn()}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              className="mb-4 min-h-[50px] flex-row items-center justify-center gap-3 rounded-2xl border px-4"
              style={({ pressed }) => ({
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: loading && !googleLoading ? 0.5 : pressed ? 0.85 : 1,
                transform: [{ scale: pressed && !loading ? 0.99 : 1 }],
              })}
            >
              {googleLoading ? (
                <ActivityIndicator size="small" color={colors.purple} />
              ) : (
                <GoogleMark />
              )}
              <Text
                className="text-sm font-bold"
                style={{ color: colors.text }}
              >
                {googleLoading ? googleStatus : "Continue with Google"}
              </Text>
            </Pressable>

            {/* Divider */}
            <View className="mb-4 flex-row items-center gap-3">
              <View
                className="h-px flex-1"
                style={{ backgroundColor: colors.border }}
              />
              <Text
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: colors.muted }}
              >
                or with email
              </Text>
              <View
                className="h-px flex-1"
                style={{ backgroundColor: colors.border }}
              />
            </View>

            {/* Form Fields */}
            <View className="gap-3.5">
              {/* Email */}
              <View className="gap-1.5">
                <Text
                  className="text-xs font-bold"
                  style={{ color: colors.text }}
                >
                  Email address
                </Text>
                <View
                  className="min-h-[48px] flex-row items-center rounded-2xl border px-3.5"
                  style={{
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  }}
                >
                  <Mail size={18} color={colors.muted} />
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@example.com"
                    placeholderTextColor="#9CA3AF"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    editable={!loading}
                    className="min-h-[48px] flex-1 pl-3 text-sm"
                    style={{ color: colors.text }}
                  />
                </View>
              </View>

              {/* Password */}
              <View className="gap-1.5">
                <View className="flex-row items-center justify-between">
                  <Text
                    className="text-xs font-bold"
                    style={{ color: colors.text }}
                  >
                    Password
                  </Text>
                  {mode === "sign-in" && (
                    <Pressable
                      disabled={loading}
                      onPress={() => router.push("/forgetpassword" as Href)}
                      hitSlop={8}
                    >
                      <Text
                        className="text-xs font-bold"
                        style={{ color: colors.purple }}
                      >
                        Forgot password?
                      </Text>
                    </Pressable>
                  )}
                </View>
                <View
                  className="min-h-[48px] flex-row items-center rounded-2xl border pl-3.5 pr-1.5"
                  style={{
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  }}
                >
                  <Lock size={18} color={colors.muted} />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 8 characters"
                    placeholderTextColor="#9CA3AF"
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoComplete={
                      mode === "sign-in" ? "current-password" : "new-password"
                    }
                    textContentType={
                      mode === "sign-in" ? "password" : "newPassword"
                    }
                    returnKeyType={mode === "sign-in" ? "go" : "next"}
                    onSubmitEditing={
                      mode === "sign-in" ? () => void handleSubmit() : undefined
                    }
                    editable={!loading}
                    className="min-h-[48px] flex-1 px-3 text-sm"
                    style={{ color: colors.text }}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={10}
                    accessibilityLabel={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="h-9 w-9 items-center justify-center rounded-xl"
                  >
                    {showPassword ? (
                      <EyeOff size={18} color={colors.muted} />
                    ) : (
                      <Eye size={18} color={colors.muted} />
                    )}
                  </Pressable>
                </View>

                {/* Password strength meter on Sign Up */}
                {mode === "sign-up" && password.length > 0 && (
                  <View className="mt-1 flex-row items-center gap-2">
                    <View className="flex-1 flex-row gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <View
                          key={step}
                          className="h-1.5 flex-1 rounded-full"
                          style={{
                            backgroundColor:
                              passwordStrength.score >= step
                                ? passwordStrength.color
                                : colors.border,
                          }}
                        />
                      ))}
                    </View>
                    <Text
                      className="text-[11px] font-bold"
                      style={{ color: passwordStrength.color }}
                    >
                      {passwordStrength.label}
                    </Text>
                  </View>
                )}
              </View>

              {/* Confirm Password on Sign Up */}
              {mode === "sign-up" && (
                <Animated.View
                  entering={FadeInDown.duration(220)}
                  exiting={FadeOut.duration(150)}
                  className="gap-1.5"
                >
                  <Text
                    className="text-xs font-bold"
                    style={{ color: colors.text }}
                  >
                    Confirm password
                  </Text>
                  <View
                    className="min-h-[48px] flex-row items-center rounded-2xl border pl-3.5 pr-1.5"
                    style={{
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    }}
                  >
                    <Lock size={18} color={colors.muted} />
                    <TextInput
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      placeholder="Re-enter your password"
                      placeholderTextColor="#9CA3AF"
                      secureTextEntry={!showConfirmPassword}
                      autoCapitalize="none"
                      autoComplete="new-password"
                      textContentType="newPassword"
                      returnKeyType="go"
                      onSubmitEditing={() => void handleSubmit()}
                      editable={!loading}
                      className="min-h-[48px] flex-1 px-3 text-sm"
                      style={{ color: colors.text }}
                    />
                    <Pressable
                      onPress={() => setShowConfirmPassword((v) => !v)}
                      hitSlop={10}
                      className="h-9 w-9 items-center justify-center rounded-xl"
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={18} color={colors.muted} />
                      ) : (
                        <Eye size={18} color={colors.muted} />
                      )}
                    </Pressable>
                  </View>
                </Animated.View>
              )}

              {/* Feedback Message */}
              {message !== "" && (
                <Animated.View
                  entering={FadeIn.duration(200)}
                  className="flex-row items-start gap-2.5 rounded-2xl border px-3.5 py-3"
                  style={{
                    backgroundColor: isError
                      ? isDark
                        ? "#321A29"
                        : "#FEF2F2"
                      : isDark
                        ? "#201A35"
                        : "#F1EDFA",
                    borderColor: isError
                      ? isDark
                        ? "#7F1D1D"
                        : "#FECACA"
                      : colors.border,
                  }}
                >
                  {isError ? (
                    <AlertCircle size={17} color="#EF4444" style={{ marginTop: 1 }} />
                  ) : (
                    <CheckCircle2
                      size={17}
                      color={isDark ? "#A78BFA" : "#10B981"}
                      style={{ marginTop: 1 }}
                    />
                  )}
                  <Text
                    className="flex-1 text-xs leading-[18px]"
                    style={{
                      color: isError
                        ? isDark
                          ? "#FCA5A5"
                          : "#B91C1C"
                        : colors.text,
                    }}
                  >
                    {message}
                  </Text>
                </Animated.View>
              )}

              {/* Submit Button */}
              <Pressable
                disabled={loading}
                onPress={() => void handleSubmit()}
                accessibilityRole="button"
                className="mt-1 min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl"
                style={({ pressed }) => ({
                  backgroundColor: pressed
                    ? colors.primaryButtonPressed
                    : colors.primaryButton,
                  opacity: loading ? 0.8 : 1,
                  shadowColor: "#7C3AED",
                  shadowOpacity: 0.35,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 5,
                  transform: [{ scale: pressed && !loading ? 0.99 : 1 }],
                })}
              >
                {loading && !googleLoading ? (
                  <>
                    <ActivityIndicator
                      size="small"
                      color={colors.onPrimaryButton}
                    />
                    <Text
                      className="text-sm font-extrabold"
                      style={{ color: colors.onPrimaryButton }}
                    >
                      {mode === "sign-in"
                        ? "Signing in..."
                        : "Creating account..."}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text
                      className="text-sm font-extrabold"
                      style={{ color: colors.onPrimaryButton }}
                    >
                      {mode === "sign-in" ? "Sign in" : "Create account"}
                    </Text>
                    <ArrowRight size={18} color={colors.onPrimaryButton} />
                  </>
                )}
              </Pressable>
            </View>

            {/* Footer Trust Note */}
            <View className="mt-5 flex-row items-center justify-center gap-1.5">
              <ShieldCheck size={14} color={colors.muted} />
              <Text
                className="text-[11px] font-medium"
                style={{ color: colors.muted }}
              >
                Protected with secure session persistence
              </Text>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
