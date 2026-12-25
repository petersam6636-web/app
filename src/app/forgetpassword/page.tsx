
import { useEffect, useState } from "react";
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
import { ArrowRight, LockKeyhole } from "lucide-react-native";
import { useRouter, type Href } from "expo-router";
import * as Linking from "expo-linking";
import { useColorScheme } from "nativewind";
import { supabase } from "@/lib/supabase-client";

type AuthState = "request" | "update";

export default function ForgetPasswordScreen() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();

  const isDark = colorScheme === "dark";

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
    text: isDark ? "#F5F3FF" : "#191329",
    muted: isDark ? "#AAA3BB" : "#706B80",
    border: isDark ? "#302844" : "#E8E2F0",
    purple: isDark ? "#A78BFA" : "#7C3AED",
  };

  // Listen for Supabase password recovery
  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        active &&
        event === "PASSWORD_RECOVERY" &&
        session
      ) {
        setCanReset(true);
        setMessage("");
        setIsError(false);
      }
    });

    // Check existing recovery session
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

  // Request password reset
  async function handleRequestReset() {
    if (loading) return;

    if (!email.trim()) {
      setIsError(true);
      setMessage("Please enter your email address.");
      return;
    }

    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: Linking.createURL("forgetpassword", {
              scheme: "servenext",
            }),
          }
        );

      if (error) throw error;

      setMessage(
        "If an account exists for that email, a password reset link is on its way."
      );
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn't send the reset link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // Update password
  async function handleUpdatePassword() {
    if (loading) return;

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
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      setMessage(
        "Your password has been updated. Taking you to sign in..."
      );

      setTimeout(() => {
        router.replace("/" as Href);
      }, 900);
    } catch (error) {
      setIsError(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn't update your password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // Reusable input styling
  const inputClass =
    "min-h-12 w-full rounded-xl border border-[#E8E2F0] bg-white px-[14px] text-sm text-[#191329] dark:border-[#302844] dark:bg-[#151225] dark:text-[#F5F3FF]";

  const labelClass =
    "text-xs font-semibold text-[#191329] dark:text-[#F5F3FF]";

  return (
    <SafeAreaView className="flex-1 bg-[#F8F7FC] dark:bg-[#090714]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerClassName="flex-grow items-center justify-center gap-[22px] px-5 pb-5 pt-9 max-[480px]:px-[14px] max-[480px]:pt-7"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Recovery Card */}
          <Animated.View
            entering={FadeInDown.duration(400)}
            className="w-full max-w-[440px] rounded-3xl border border-[#E8E2F0] bg-white p-[38px] shadow-xl dark:border-[#302844] dark:bg-[#151225] max-[480px]:mt-[6vh] max-[480px]:rounded-[20px] max-[480px]:px-[22px] max-[480px]:py-7"
          >
            {/* Brand */}
            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="flex-row items-center gap-2.5"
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
            <View className="mb-6 mt-[34px]">
              <Text className="text-[10px] font-bold tracking-[2px] text-[#7C3AED] dark:text-[#A78BFA]">
                ACCOUNT RECOVERY
              </Text>

              <Text className="mb-[7px] mt-[9px] text-[30px] font-bold leading-[36px] tracking-tight text-[#191329] dark:text-[#F5F3FF]">
                {canReset
                  ? "Choose a new password"
                  : "Forgot your password?"}
              </Text>

              <Text className="text-sm leading-[23px] text-[#706B80] dark:text-[#AAA3BB]">
                {canReset
                  ? "Create a new password to secure your account."
                  : "Enter your email and we'll send you a secure reset link."}
              </Text>
            </View>

            {/* Form */}
            <View className="mt-[23px] gap-[17px]">

              {!canReset ? (
                /* Email input */
                <View className="gap-2">
                  <Text className={labelClass}>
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
                    className={inputClass}
                  />
                </View>
              ) : (
                <>
                  {/* New password */}
                  <View className="gap-2">
                    <Text className={labelClass}>
                      New password
                    </Text>

                    <View className="min-h-12 flex-row items-center rounded-xl border border-[#E8E2F0] bg-white dark:border-[#302844] dark:bg-[#151225]">
                      <TextInput
                        value={password}
                        onChangeText={setPassword}
                        placeholder="At least 8 characters"
                        placeholderTextColor="#AAA3BB"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoComplete="new-password"
                        textContentType="newPassword"
                        className="min-h-12 flex-1 px-[14px] text-sm text-[#191329] dark:text-[#F5F3FF]"
                      />

                      <Pressable
                        onPress={() =>
                          setShowPassword(!showPassword)
                        }
                        className="mr-2 h-9 w-9 items-center justify-center"
                      >
                        <Text className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                          {showPassword ? "Hide" : "Show"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Confirm password */}
                  <View className="gap-2">
                    <Text className={labelClass}>
                      Confirm new password
                    </Text>

                    <View className="min-h-12 flex-row items-center rounded-xl border border-[#E8E2F0] bg-white dark:border-[#302844] dark:bg-[#151225]">
                      <TextInput
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        placeholder="Enter your new password again"
                        placeholderTextColor="#AAA3BB"
                        secureTextEntry={!showConfirmPassword}
                        autoCapitalize="none"
                        autoComplete="new-password"
                        textContentType="newPassword"
                        className="min-h-12 flex-1 px-[14px] text-sm text-[#191329] dark:text-[#F5F3FF]"
                      />

                      <Pressable
                        onPress={() =>
                          setShowConfirmPassword(!showConfirmPassword)
                        }
                        className="mr-2 h-9 w-9 items-center justify-center"
                      >
                        <Text className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                          {showConfirmPassword ? "Hide" : "Show"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              )}

              {/* Feedback */}
              {message !== "" && (
                <View
                  className={`rounded-[10px] border px-3 py-[11px] ${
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

              {/* Submit */}
              <Pressable
                disabled={loading}
                onPress={
                  canReset
                    ? handleUpdatePassword
                    : handleRequestReset
                }
                className={`min-h-[50px] flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] dark:bg-[#A78BFA] ${
                  loading ? "opacity-75" : "active:opacity-80"
                }`}
              >
                {loading ? (
                  <>
                    <ActivityIndicator
                      size="small"
                      color={isDark ? "#1B1530" : "#FFFFFF"}
                    />

                    <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                      {canReset
                        ? "Updating password..."
                        : "Sending link..."}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text className="text-sm font-bold text-white dark:text-[#1B1530]">
                      {canReset
                        ? "Update password"
                        : "Send reset link"}
                    </Text>

                    <ArrowRight
                      size={18}
                      color={isDark ? "#1B1530" : "#FFFFFF"}
                    />
                  </>
                )}
              </Pressable>
            </View>

            {/* Back to sign in */}
            <Pressable
              onPress={() => router.replace("/" as Href)}
              className="mt-[18px] self-start"
            >
              <Text className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                Back to sign in
              </Text>
            </Pressable>

            {/* Security information */}
            <View className="mt-[23px] flex-row items-center justify-center gap-[7px]">
              <LockKeyhole
                size={15}
                color={colors.muted}
              />

              <Text className="text-center text-[11px] text-[#706B80] dark:text-[#AAA3BB]">
                Password reset links are sent securely by Supabase.
              </Text>
            </View>
          </Animated.View>

          {/* Footer */}
          <Text className="text-xs text-[#706B80] dark:text-[#AAA3BB]">
            A little more connected, every day.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
