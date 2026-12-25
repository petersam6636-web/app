
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  ArrowRight,
  Eye,
  EyeOff,
} from "lucide-react-native";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { supabase } from "@/lib/supabase-client";
import { getAdminDestination } from "@/lib/role-routing";

WebBrowser.maybeCompleteAuthSession();

type AuthMode = "sign-in" | "sign-up";

export default function RegisterScreen() {
  const router = useRouter();
  const redirectStarted = useRef(false);

  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const redirectTo = Linking.createURL("auth/callback", {
    scheme: "servenext",
  });

  const redirectUser = useCallback(
    (destination: string) => {
      if (redirectStarted.current) return;

      redirectStarted.current = true;
      router.replace(destination as Href);
    },
    [router]
  );

  // Check existing Supabase session
  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        active &&
        (event === "INITIAL_SESSION" || event === "SIGNED_IN") &&
        session
      ) {
        redirectUser(
          getAdminDestination(session.user) ?? "/home"
        );
      }
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;

      if (error) {
        setIsError(true);
        setMessage("We couldn't verify your session. Please try again.");
      } else if (data.session) {
        redirectUser(
          getAdminDestination(data.session.user) ?? "/home"
        );
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [redirectUser]);

  // Email authentication
  async function handleSubmit() {
    if (loading) return;

    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      if (mode === "sign-in") {
        const { data, error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

        if (error) throw error;

        redirectUser(
          getAdminDestination(data.user) ?? "/home"
        );

        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: redirectTo,
        },
      });

      if (error) throw error;

      if (data.session) {
        redirectUser(
          getAdminDestination(data.session.user) ?? "/home"
        );
        return;
      }

      setMessage(
        "Check your email for a link to finish creating your account."
      );
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn't complete that request. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // Google OAuth for Expo / React Native
  async function handleGoogleSignIn() {
    if (loading) return;

    setLoading(true);
    setGoogleLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const { data, error } =
        await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
            skipBrowserRedirect: true,
          },
        });

      if (error) throw error;
      if (!data.url) throw new Error("Google login URL was not created.");

      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectTo
      );

      if (result.type !== "success" || !result.url) {
        return;
      }

      const callbackUrl = new URL(result.url);
      const code = callbackUrl.searchParams.get("code");

      if (code) {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.exchangeCodeForSession(code);

        if (sessionError) throw sessionError;

        if (sessionData.user) {
          redirectUser(
            getAdminDestination(sessionData.user) ?? "/home"
          );
        }

        return;
      }

      // Handle OAuth responses using access and refresh tokens
      const hashParams = new URLSearchParams(
        callbackUrl.hash.replace(/^#/, "")
      );

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      if (accessToken && refreshToken) {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

        if (sessionError) throw sessionError;

        redirectUser(
          getAdminDestination(sessionData.user) ?? "/home"
        );
      } else {
        throw new Error("Could not complete Google authentication.");
      }
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn't sign in with Google. Please try again."
      );
    } finally {
      setLoading(false);
      setGoogleLoading(false);
    }
  }

  const isDark = false;

  const colors = {
    text: isDark ? "#F5F3FF" : "#191329",
    muted: isDark ? "#AAA3BB" : "#706B80",
    card: isDark ? "#151225" : "#FFFFFF",
    border: isDark ? "#302844" : "#E8E2F0",
    input: isDark ? "#151225" : "#FFFFFF",
    tabBackground: isDark ? "#201A35" : "#F1EDFA",
    activeTab: isDark ? "#151225" : "#FFFFFF",
    purple: isDark ? "#A78BFA" : "#7C3AED",
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F8F7FC] dark:bg-[#090714]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerClassName="flex-grow items-center justify-center px-4 py-5"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={FadeInDown.duration(400)}
            className="w-full max-w-[400px] rounded-2xl border border-[#E8E2F0] bg-white p-5 shadow-2xl dark:border-[#302844] dark:bg-[#151225]"
          >
            {/* Logo and brand */}
            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="mb-5 flex-row items-center gap-2.5"
            >
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-[#7C3AED]">
                <Text className="text-xl font-black text-white">
                  S
                </Text>
              </View>

              <Text className="text-[17px] font-bold tracking-tight text-[#191329] dark:text-[#F5F3FF]">
                ServeNext
              </Text>
            </Pressable>

            {/* Heading */}
            <View className="mb-4">
              <Text className="mb-1.5 text-[26px] font-bold leading-[32px] text-[#191329] dark:text-[#F5F3FF]">
                {mode === "sign-in"
                  ? "Welcome back"
                  : "Create your account"}
              </Text>

              <Text className="text-sm leading-6 text-[#706B80] dark:text-[#AAA3BB]">
                {mode === "sign-in"
                  ? "Sign in to pick up where you left off."
                  : "A few details and you're ready to get started."}
              </Text>
            </View>

            {/* Authentication tabs */}
            <View className="mb-4 flex-row gap-1 rounded-[13px] bg-[#F1EDFA] p-1 dark:bg-[#201A35]">
              <Pressable
                onPress={() => {
                  setMode("sign-in");
                  setMessage("");
                }}
                className={`min-h-10 flex-1 items-center justify-center rounded-[10px] ${
                  mode === "sign-in"
                    ? "bg-white shadow-sm dark:bg-[#151225]"
                    : "bg-transparent"
                }`}
              >
                <Text
                  className={`text-[13px] font-semibold ${
                    mode === "sign-in"
                      ? "text-[#191329] dark:text-[#F5F3FF]"
                      : "text-[#706B80] dark:text-[#AAA3BB]"
                  }`}
                >
                  Sign in
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setMode("sign-up");
                  setMessage("");
                }}
                className={`min-h-10 flex-1 items-center justify-center rounded-[10px] ${
                  mode === "sign-up"
                    ? "bg-white shadow-sm dark:bg-[#151225]"
                    : "bg-transparent"
                }`}
              >
                <Text
                  className={`text-[13px] font-semibold ${
                    mode === "sign-up"
                      ? "text-[#191329] dark:text-[#F5F3FF]"
                      : "text-[#706B80] dark:text-[#AAA3BB]"
                  }`}
                >
                  Create account
                </Text>
              </Pressable>
            </View>

            {/* Google button */}
            <View className="mb-4 gap-3">
              <Pressable
                disabled={loading}
                onPress={handleGoogleSignIn}
                className="min-h-11 flex-row items-center justify-center gap-2.5 rounded-xl border border-[#E8E2F0] bg-white dark:border-[#302844] dark:bg-[#151225]"
              >
                {googleLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.purple}
                  />
                ) : (
                  <Text className="text-[19px] font-bold text-[#4285F4]">
                    G
                  </Text>
                )}

                <Text className="text-[13px] font-semibold text-[#191329] dark:text-[#F5F3FF]">
                  {googleLoading
                    ? "Connecting to Google..."
                    : "Continue with Google"}
                </Text>
              </Pressable>

              {/* Divider */}
              <View className="flex-row items-center gap-3">
                <View className="h-px flex-1 bg-[#E8E2F0] dark:bg-[#302844]" />

                <Text className="text-[11px] text-[#706B80] dark:text-[#AAA3BB]">
                  or continue with email
                </Text>

                <View className="h-px flex-1 bg-[#E8E2F0] dark:bg-[#302844]" />
              </View>
            </View>

            {/* Email */}
            <View className="mb-3 gap-2">
              <Text className="text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
                Email address
              </Text>

              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor="#AAA3BB"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                className="min-h-11 rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm text-[#191329] dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF]"
              />
            </View>

            {/* Password */}
            <View className="mb-2 gap-2">
              <Text className="text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]">
                Password
              </Text>

              <View className="min-h-11 flex-row items-center rounded-xl border border-[#E8E2F0] bg-white dark:border-[#302844] dark:bg-[#151225]">
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 8 characters"
                  placeholderTextColor="#AAA3BB"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete={
                    mode === "sign-in"
                      ? "current-password"
                      : "new-password"
                  }
                  textContentType={
                    mode === "sign-in"
                      ? "password"
                      : "newPassword"
                  }
                  className="min-h-11 flex-1 px-[14px] text-sm text-[#191329] dark:text-[#F5F3FF]"
                />

                <Pressable
                  onPress={() =>
                    setShowPassword((visible) => !visible)
                  }
                  hitSlop={10}
                  className="mr-2 h-[34px] w-[34px] items-center justify-center rounded-lg"
                >
                  {showPassword ? (
                    <EyeOff size={18} color="#706B80" />
                  ) : (
                    <Eye size={18} color="#706B80" />
                  )}
                </Pressable>
              </View>
            </View>

            {/* Forgot password */}
            {mode === "sign-in" && (
              <View className="mb-3 mt-1 items-end">
                <Pressable
                  onPress={() =>
                    router.push("/forgetpassword" as Href)
                  }
                >
                  <Text className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                    Forgot password?
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Feedback message */}
            {message !== "" && (
              <View
                className={`mb-3 rounded-[10px] border px-3 py-[11px] ${
                  isError
                    ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-[#321A29]"
                    : "border-[#E8E2F0] bg-[#F1EDFA] dark:border-[#302844] dark:bg-[#201A35]"
                }`}
              >
                <Text
                  className={`text-xs leading-5 ${
                    isError
                      ? "text-red-700 dark:text-red-300"
                      : "text-[#191329] dark:text-[#F5F3FF]"
                  }`}
                >
                  {message}
                </Text>
              </View>
            )}

            {/* Submit button */}
            <Pressable
              disabled={loading}
              onPress={handleSubmit}
              className={`min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] dark:bg-[#A78BFA] ${
                loading ? "opacity-75" : "active:opacity-80"
              }`}
            >
              {loading ? (
                <>
                  <ActivityIndicator
                    size="small"
                    color="#FFFFFF"
                  />

                  <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                    {mode === "sign-in"
                      ? "Signing in..."
                      : "Creating account..."}
                  </Text>
                </>
              ) : (
                <>
                  <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                    {mode === "sign-in"
                      ? "Sign in"
                      : "Create account"}
                  </Text>

                  <ArrowRight
                    size={18}
                    color={isDark ? "#1B1530" : "#FFFFFF"}
                  />
                </>
              )}
            </Pressable>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
