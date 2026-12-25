import { useEffect, useRef, useState } from "react";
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
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LockKeyhole,
  Mail,
} from "lucide-react-native";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { useColorScheme } from "nativewind";

import { supabase } from "@/lib/supabase-client";
import {
  completeAuthFromUrl,
  getFriendlyAuthError,
  getResetRedirectUrl,
  isValidEmail,
} from "@/lib/auth-utils";

export default function ForgetPasswordScreen() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const url = Linking.useURL();
  const isDark = colorScheme === "dark";
  const processedUrlsRef = useRef<Set<string>>(new Set());

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [canReset, setCanReset] = useState(false);
  const [loading, setLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const colors = {
    bg: isDark ? "#090714" : "#F8F7FC",
    card: isDark ? "#151225" : "#FFFFFF",
    surface: isDark ? "#0F0C1C" : "#F8F7FC",
    text: isDark ? "#F5F3FF" : "#191329",
    muted: isDark ? "#AAA3BB" : "#706B80",
    border: isDark ? "#302844" : "#E8E2F0",
    purple: isDark ? "#A78BFA" : "#7C3AED",
    onPurple: isDark ? "#1B1530" : "#FFFFFF",
  };

  // Listen for Supabase password recovery deep link and auth event
  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && event === "PASSWORD_RECOVERY" && session) {
        setCanReset(true);
        setMessage("");
        setIsError(false);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) {
        setCanReset(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!url || processedUrlsRef.current.has(url)) return;
    if (!url.includes("forgetpassword") && !url.includes("recovery")) return;

    processedUrlsRef.current.add(url);
    void completeAuthFromUrl(url)
      .then((outcome) => {
        if (outcome.kind === "recovery" || outcome.kind === "authenticated") {
          setCanReset(true);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((error) => {
        setIsError(true);
        setMessage(getFriendlyAuthError(error));
      });
  }, [url]);

  async function handleRequestReset() {
    if (loading) return;
    Keyboard.dismiss();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setIsError(true);
      setMessage("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        { redirectTo: getResetRedirectUrl() }
      );
      if (error) throw error;

      setMessage(
        "If an account exists for that email, a secure reset link is on its way to open directly in ServeNext."
      );
    } catch (error) {
      setIsError(true);
      setMessage(getFriendlyAuthError(error));
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword() {
    if (loading) return;
    Keyboard.dismiss();

    setMessage("");
    setIsError(false);

    if (password.length < 8) {
      setIsError(true);
      setMessage("Your password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setIsError(true);
      setMessage("Those passwords don't match.");
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      setMessage("Your password has been updated. Taking you to sign in...");
      setTimeout(() => {
        router.replace("/" as Href);
      }, 900);
    } catch (error) {
      setIsError(true);
      setMessage(getFriendlyAuthError(error));
    } finally {
      setLoading(false);
    }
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
            entering={FadeInDown.duration(360).springify().damping(18)}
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
            {/* Brand */}
            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="flex-row items-center gap-2.5 self-start"
            >
              <View className="h-10 w-10 overflow-hidden rounded-xl bg-[#7C3AED]">
                <Image
                  source={require("@/assets/images/servenext-logo.png")}
                  className="h-full w-full"
                  resizeMode="cover"
                />
              </View>
              <Text
                className="text-[18px] font-extrabold tracking-tight"
                style={{ color: colors.text }}
              >
                ServeNext
              </Text>
            </Pressable>

            {/* Heading */}
            <View className="mb-6 mt-7">
              <Text
                className="text-[10px] font-extrabold uppercase tracking-[2px]"
                style={{ color: colors.purple }}
              >
                Account Recovery
              </Text>
              <Text
                className="mt-2 text-[27px] font-extrabold leading-[33px] tracking-tight"
                style={{ color: colors.text }}
              >
                {canReset ? "Choose a new password" : "Forgot your password?"}
              </Text>
              <Text
                className="mt-1.5 text-sm leading-5"
                style={{ color: colors.muted }}
              >
                {canReset
                  ? "Create a strong new password to protect your account."
                  : "Enter your email and we'll send a secure link that opens directly in the app."}
              </Text>
            </View>

            {/* Form */}
            <View className="gap-4">
              {!canReset ? (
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
                      returnKeyType="send"
                      onSubmitEditing={() => void handleRequestReset()}
                      className="min-h-[48px] flex-1 pl-3 text-sm"
                      style={{ color: colors.text }}
                    />
                  </View>
                </View>
              ) : (
                <>
                  <View className="gap-1.5">
                    <Text
                      className="text-xs font-bold"
                      style={{ color: colors.text }}
                    >
                      New password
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
                        value={password}
                        onChangeText={setPassword}
                        placeholder="At least 8 characters"
                        placeholderTextColor="#9CA3AF"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoComplete="new-password"
                        textContentType="newPassword"
                        className="min-h-[48px] flex-1 px-3 text-sm"
                        style={{ color: colors.text }}
                      />
                      <Pressable
                        onPress={() => setShowPassword((v) => !v)}
                        hitSlop={10}
                        className="h-9 w-9 items-center justify-center rounded-xl"
                      >
                        {showPassword ? (
                          <EyeOff size={18} color={colors.muted} />
                        ) : (
                          <Eye size={18} color={colors.muted} />
                        )}
                      </Pressable>
                    </View>
                  </View>

                  <View className="gap-1.5">
                    <Text
                      className="text-xs font-bold"
                      style={{ color: colors.text }}
                    >
                      Confirm new password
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
                        placeholder="Re-enter your new password"
                        placeholderTextColor="#9CA3AF"
                        secureTextEntry={!showConfirmPassword}
                        autoCapitalize="none"
                        autoComplete="new-password"
                        textContentType="newPassword"
                        onSubmitEditing={() => void handleUpdatePassword()}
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
                  </View>
                </>
              )}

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

              <Pressable
                disabled={loading}
                onPress={() =>
                  void (canReset ? handleUpdatePassword() : handleRequestReset())
                }
                className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl"
                style={({ pressed }) => ({
                  backgroundColor: colors.purple,
                  opacity: loading ? 0.78 : pressed ? 0.88 : 1,
                })}
              >
                {loading ? (
                  <>
                    <ActivityIndicator size="small" color={colors.onPurple} />
                    <Text
                      className="text-sm font-extrabold"
                      style={{ color: colors.onPurple }}
                    >
                      {canReset ? "Updating password..." : "Sending link..."}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text
                      className="text-sm font-extrabold"
                      style={{ color: colors.onPurple }}
                    >
                      {canReset ? "Update password" : "Send reset link"}
                    </Text>
                    <ArrowRight size={18} color={colors.onPurple} />
                  </>
                )}
              </Pressable>
            </View>

            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="mt-5 flex-row items-center justify-center gap-1.5 py-1"
            >
              <ArrowLeft size={15} color={colors.purple} />
              <Text
                className="text-xs font-bold"
                style={{ color: colors.purple }}
              >
                Back to sign in
              </Text>
            </Pressable>

            <View className="mt-5 flex-row items-center justify-center gap-1.5">
              <LockKeyhole size={14} color={colors.muted} />
              <Text
                className="text-[11px]"
                style={{ color: colors.muted }}
              >
                Password resets are handled securely by Supabase.
              </Text>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
