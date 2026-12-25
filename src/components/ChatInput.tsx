
import React, { useEffect, useRef, useState } from "react";

import {
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  ScrollView,
  ActivityIndicator,
  Keyboard,
} from "react-native";

import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import {
  Plus,
  Send,
  Image as ImageIcon,
  FileText,
  File as FileIcon,
  Music2,
  X,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
} from "lucide-react-native";

import type {
  MessageTextAlignment,
  MessageTextRun,
} from "@/lib/message-format";

// ============================================
// TYPES
// ============================================

export interface NativeChatAttachment {
  uri: string;
  name: string;
  type?: string | null;
  size?: number | null;
}

export interface ChatInputPayload {
  content: string;
  attachments: NativeChatAttachment[];
  text_alignment?: MessageTextAlignment;
  text_bold?: boolean;
  text_italic?: boolean;
  text_runs?: MessageTextRun[];
}

export interface ChatInputProps {
  onSend: (payload: ChatInputPayload) => void | Promise<void>;
  theme?: "light" | "dark";
  placeholder?: string;
  disabled?: boolean;
  isSending?: boolean;
  maxAttachments?: number;
  onSendError?: (error: unknown) => void;
  onTypingChange?: (isTyping: boolean) => void;
  contentMaxWidthClassName?: string;
}

type AttachmentKind = "image" | "pdf" | "file" | "audio";

interface AttachmentOption {
  type: AttachmentKind;
  label: string;
  description: string;
  icon: any;
}

// ============================================
// CONSTANTS
// ============================================

const ATTACHMENT_OPTIONS: AttachmentOption[] = [
  {
    type: "image",
    label: "Photos and images",
    description: "JPG, PNG, WEBP and more",
    icon: ImageIcon,
  },
  {
    type: "pdf",
    label: "PDF document",
    description: "Choose a PDF document",
    icon: FileText,
  },
  {
    type: "file",
    label: "Upload file",
    description: "Choose any file",
    icon: FileIcon,
  },
  {
    type: "audio",
    label: "Audio",
    description: "MP3, WAV and other audio",
    icon: Music2,
  },
];

const ALIGNMENT_OPTIONS: {
  value: MessageTextAlignment;
  label: string;
  icon: any;
}[] = [
  { value: "left", label: "Align left", icon: AlignLeft },
  { value: "center", label: "Center", icon: AlignCenter },
  { value: "right", label: "Right", icon: AlignRight },
  { value: "justify", label: "Justify", icon: AlignJustify },
];

// ============================================
// HELPERS
// ============================================

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(file: NativeChatAttachment) {
  if (file.type?.startsWith("image/")) {
    return ImageIcon;
  }

  if (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  ) {
    return FileText;
  }

  if (file.type?.startsWith("audio/")) {
    return Music2;
  }

  return FileIcon;
}

// ============================================
// CHAT INPUT COMPONENT
// ============================================

export default function ChatInput({
  onSend,
  theme = "light",
  placeholder = "Message...",
  disabled = false,
  isSending = false,
  maxAttachments = 10,
  onSendError,
  onTypingChange,
}: ChatInputProps) {
  const isDark = theme === "dark";

  // ============================================
  // STATES
  // ============================================

  const [content, setContent] = useState("");

  const [textAlignment, setTextAlignment] =
    useState<MessageTextAlignment>("left");

  const [textBold, setTextBold] = useState(false);
  const [textItalic, setTextItalic] = useState(false);

  const [attachments, setAttachments] = useState<
    NativeChatAttachment[]
  >([]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const busy = disabled || isSending || submitting;

  const canSend =
    content.trim().length > 0 || attachments.length > 0;

  // ============================================
  // COLORS
  // ============================================

  const textColor = isDark ? "#F5F3FF" : "#191329";
  const mutedColor = isDark ? "#AAA3BB" : "#706B80";

  const containerColor = isDark ? "#151225" : "#F1EDFA";
  const borderColor = isDark ? "#302844" : "#E8E2F0";

  const accentColor = isDark ? "#A78BFA" : "#7C3AED";

  // ============================================
  // TYPING HANDLER
  // ============================================

  const handleContentChange = (value: string) => {
    setContent(value);

    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    const isTyping = Boolean(value.trim());

    onTypingChange?.(isTyping);

    if (isTyping && onTypingChange) {
      typingTimerRef.current = setTimeout(() => {
        typingTimerRef.current = null;
        onTypingChange(false);
      }, 1800);
    }
  };

  // ============================================
  // CLEANUP
  // ============================================

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }

      onTypingChange?.(false);
    };
  }, [onTypingChange]);

  // ============================================
  // ADD ATTACHMENTS
  // ============================================

  const addFiles = (selectedFiles: NativeChatAttachment[]) => {
    if (busy || selectedFiles.length === 0) return;

    setAttachments((current) => {
      const seen = new Set(
        current.map(
          (file) =>
            `${file.name}-${file.size ?? 0}-${file.uri}`
        )
      );

      const next = [...current];

      for (const file of selectedFiles) {
        const key = `${file.name}-${file.size ?? 0}-${file.uri}`;

        if (
          seen.has(key) ||
          next.length >= maxAttachments
        ) {
          continue;
        }

        seen.add(key);
        next.push(file);
      }

      return next;
    });
  };

  // ============================================
  // OPEN IMAGE PICKER
  // ============================================

  const pickImages = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        return;
      }

      const result =
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          quality: 0.85,
        });

      if (result.canceled) return;

      const files: NativeChatAttachment[] =
        result.assets.map((asset, index) => ({
          uri: asset.uri,
          name:
            asset.fileName ??
            `image-${Date.now()}-${index}.jpg`,
          type: asset.mimeType ?? "image/jpeg",
          size: asset.fileSize ?? 0,
        }));

      addFiles(files);
    } catch (error) {
      console.error("Image selection failed:", error);
      onSendError?.(error);
    }
  };

  // ============================================
  // OPEN DOCUMENT PICKER
  // ============================================

  const pickDocuments = async (type: AttachmentKind) => {
    try {
      let allowedTypes: string[] | string = "*/*";

      if (type === "pdf") {
        allowedTypes = ["application/pdf"];
      }

      if (type === "audio") {
        allowedTypes = ["audio/*"];
      }

      const result =
        await DocumentPicker.getDocumentAsync({
          type: allowedTypes,
          multiple: true,
          copyToCacheDirectory: true,
        });

      if (result.canceled) return;

      const files: NativeChatAttachment[] =
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? "application/octet-stream",
          size: asset.size ?? 0,
        }));

      addFiles(files);
    } catch (error) {
      console.error("Document selection failed:", error);
      onSendError?.(error);
    }
  };

  // ============================================
  // OPEN ATTACHMENT MENU OPTIONS
  // ============================================

  const openFilePicker = async (type: AttachmentKind) => {
    if (busy || attachments.length >= maxAttachments) return;

    setMenuOpen(false);

    if (type === "image") {
      await pickImages();
      return;
    }

    await pickDocuments(type);
  };

  // ============================================
  // REMOVE ATTACHMENT
  // ============================================

  const removeAttachment = (index: number) => {
    setAttachments((current) =>
      current.filter((_, i) => i !== index)
    );
  };

  // ============================================
  // TEXT FORMATTING
  // ============================================

  const applyBold = () => {
    if (busy) return;
    setTextBold((current) => !current);
  };

  const applyItalic = () => {
    if (busy) return;
    setTextItalic((current) => !current);
  };

  const applyAlignment = (value: MessageTextAlignment) => {
    if (busy) return;

    setTextAlignment(value);
    setMenuOpen(false);
  };

  // ============================================
  // SEND MESSAGE
  // ============================================

  const handleSend = async () => {
    if (busy || !canSend) return;

    Keyboard.dismiss();

    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    onTypingChange?.(false);

    try {
      setSubmitting(true);

      const runs: MessageTextRun[] = content.trim()
        ? [
            {
              text: content,
              bold: textBold,
              italic: textItalic,
            },
          ]
        : [];

      await onSend({
        content,
        attachments: [...attachments],
        text_alignment: textAlignment,
        text_bold: textBold,
        text_italic: textItalic,
        text_runs: runs,
      });

      // Clear only after successful submission.

      setContent("");
      setTextAlignment("left");
      setTextBold(false);
      setTextItalic(false);
      setAttachments([]);
      setMenuOpen(false);
    } catch (error) {
      console.error("Message sending failed:", error);
      onSendError?.(error);
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================
  // UI
  // ============================================

  return (
    <View className="w-full px-3 pb-3">

      {/* MAIN CONTAINER */}

      <View
        className="w-full overflow-visible rounded-[28px]"
        style={{
          backgroundColor: containerColor,
          borderWidth: 1,
          borderColor,
          shadowColor: "#000",
          shadowOpacity: isDark ? 0.15 : 0.04,
          shadowRadius: 12,
          elevation: 2,
        }}
      >

        {/* ATTACHMENT MENU */}

        {menuOpen && (
          <View
            className="absolute bottom-full left-0 z-50 mb-3 w-[250px] rounded-xl p-2"
            style={{
              backgroundColor: isDark ? "#201A35" : "#FFFFFF",
              borderWidth: 1,
              borderColor,
              elevation: 12,
              shadowColor: "#000",
              shadowOpacity: 0.18,
              shadowRadius: 15,
            }}
          >
            <Text
              className="px-2 pb-2 pt-1 text-[10px] font-bold"
              style={{ color: mutedColor }}
            >
              ATTACH FILES
            </Text>

            {ATTACHMENT_OPTIONS.map((option) => {
              const Icon = option.icon;

              return (
                <Pressable
                  key={option.type}
                  disabled={
                    busy ||
                    attachments.length >= maxAttachments
                  }
                  onPress={() => openFilePicker(option.type)}
                  className="mb-1 flex-row items-center gap-3 rounded-lg px-2 py-2"
                  style={({ pressed }) => ({
                    backgroundColor: pressed
                      ? isDark
                        ? "#302844"
                        : "#F1EDFA"
                      : "transparent",
                    opacity:
                      attachments.length >= maxAttachments
                        ? 0.4
                        : 1,
                  })}
                >
                  <View
                    className="h-9 w-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: isDark
                        ? "#302844"
                        : "#F1EDFA",
                    }}
                  >
                    <Icon size={18} color={accentColor} />
                  </View>

                  <View className="min-w-0 flex-1">
                    <Text
                      className="text-xs font-semibold"
                      style={{ color: textColor }}
                    >
                      {option.label}
                    </Text>

                    <Text
                      className="text-[10px]"
                      style={{ color: mutedColor }}
                    >
                      {option.description}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            {/* TEXT FORMATTING */}

            <View
              className="mt-2 border-t pt-2"
              style={{ borderColor }}
            >
              <Text
                className="px-2 pb-2 text-[10px] font-bold"
                style={{ color: mutedColor }}
              >
                FORMAT TEXT
              </Text>

              {/* ALIGNMENT */}

              <View className="flex-row gap-1">
                {ALIGNMENT_OPTIONS.map(
                  ({ value, label, icon: Icon }) => {
                    const selected = textAlignment === value;

                    return (
                      <Pressable
                        key={value}
                        disabled={busy}
                        onPress={() => applyAlignment(value)}
                        accessibilityLabel={label}
                        className="h-9 flex-1 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: selected
                            ? "#7C3AED"
                            : "transparent",
                        }}
                      >
                        <Icon
                          size={17}
                          color={
                            selected
                              ? "#FFFFFF"
                              : accentColor
                          }
                        />
                      </Pressable>
                    );
                  }
                )}
              </View>

              {/* BOLD AND ITALIC */}

              <View className="mt-2 flex-row gap-2">
                <Pressable
                  disabled={busy}
                  onPress={applyBold}
                  className="h-9 flex-1 flex-row items-center justify-center gap-2 rounded-lg"
                  style={{
                    backgroundColor: textBold
                      ? "#7C3AED"
                      : isDark
                        ? "#302844"
                        : "#F1EDFA",
                  }}
                >
                  <Bold
                    size={16}
                    color={textBold ? "#FFFFFF" : accentColor}
                  />

                  <Text
                    className="text-xs font-semibold"
                    style={{
                      color: textBold ? "#FFFFFF" : accentColor,
                    }}
                  >
                    Bold
                  </Text>
                </Pressable>

                <Pressable
                  disabled={busy}
                  onPress={applyItalic}
                  className="h-9 flex-1 flex-row items-center justify-center gap-2 rounded-lg"
                  style={{
                    backgroundColor: textItalic
                      ? "#7C3AED"
                      : isDark
                        ? "#302844"
                        : "#F1EDFA",
                  }}
                >
                  <Italic
                    size={16}
                    color={
                      textItalic ? "#FFFFFF" : accentColor
                    }
                  />

                  <Text
                    className="text-xs font-semibold"
                    style={{
                      color: textItalic ? "#FFFFFF" : accentColor,
                    }}
                  >
                    Italic
                  </Text>
                </Pressable>
              </View>
            </View>

            <Text
              className="px-2 pb-1 pt-3 text-[9px]"
              style={{ color: mutedColor }}
            >
              Up to {maxAttachments} attachments
            </Text>
          </View>
        )}

        {/* ATTACHMENT PREVIEWS */}

        {attachments.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="px-3 pt-3"
          >
            <View className="flex-row gap-2">
              {attachments.map((file, index) => {
                const Icon = getFileIcon(file);
                const isImage = file.type?.startsWith("image/");

                return (
                  <View
                    key={`${file.uri}-${index}`}
                    className="max-w-[220px] flex-row items-center gap-2 rounded-xl px-2 py-2"
                    style={{
                      backgroundColor: isDark
                        ? "#FFFFFF12"
                        : "#FFFFFF",
                    }}
                  >
                    {isImage ? (
                      <Image
                        source={{ uri: file.uri }}
                        className="h-9 w-9 rounded-lg"
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        className="h-9 w-9 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: isDark
                            ? "#302844"
                            : "#F1EDFA",
                        }}
                      >
                        <Icon size={18} color={accentColor} />
                      </View>
                    )}

                    <View className="min-w-0 flex-1">
                      <Text
                        numberOfLines={1}
                        className="text-xs font-semibold"
                        style={{ color: textColor }}
                      >
                        {file.name}
                      </Text>

                      <Text
                        className="text-[10px]"
                        style={{ color: mutedColor }}
                      >
                        {formatFileSize(file.size ?? 0)}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => removeAttachment(index)}
                      className="h-7 w-7 items-center justify-center rounded-full"
                      hitSlop={8}
                    >
                      <X size={15} color={mutedColor} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}

        {/* INPUT ROW */}

        <View className="flex-row items-end gap-2 px-2 py-2">

          {/* ATTACHMENT BUTTON */}

          <Pressable
            disabled={
              busy ||
              attachments.length >= maxAttachments
            }
            onPress={() => {
              Keyboard.dismiss();
              setMenuOpen((current) => !current);
            }}
            accessibilityLabel="Add attachment"
            className="h-10 w-10 shrink-0 items-center justify-center rounded-full"
            style={{
              opacity:
                attachments.length >= maxAttachments ? 0.4 : 1,
            }}
          >
            <Plus
              size={23}
              color={accentColor}
              style={{
                transform: [
                  { rotate: menuOpen ? "45deg" : "0deg" },
                ],
              }}
            />
          </Pressable>

          {/* MESSAGE INPUT */}

          <View className="min-w-0 flex-1 justify-center">
            <TextInput
              value={content}
              onChangeText={handleContentChange}
              placeholder={placeholder}
              placeholderTextColor={mutedColor}
              editable={!busy}
              multiline
              maxLength={10000}
              textAlignVertical="center"
              className="min-h-[40px] max-h-[150px] px-1 py-2 text-sm"
              style={{
                color: textColor,
                textAlign: textAlignment,
                fontWeight: textBold ? "bold" : "normal",
                fontStyle: textItalic ? "italic" : "normal",
                opacity: busy ? 0.6 : 1,
              }}
            />
          </View>

          {/* SEND BUTTON */}

          <Pressable
            onPress={() => void handleSend()}
            disabled={!canSend || busy}
            accessibilityLabel="Send message"
            className="h-10 w-10 shrink-0 items-center justify-center rounded-full"
            style={({ pressed }) => ({
              backgroundColor:
                !canSend || busy
                  ? isDark
                    ? "#FFFFFF20"
                    : "#E8E2F0"
                  : isDark
                    ? "#8B5CF6"
                    : "#7C3AED",
              transform: [
                { scale: pressed && canSend && !busy ? 0.95 : 1 },
              ],
            })}
          >
            {busy && (isSending || submitting) ? (
              <ActivityIndicator
                size="small"
                color={isDark ? "#F5F3FF" : "#FFFFFF"}
              />
            ) : (
              <Send
                size={19}
                color={
                  !canSend || busy
                    ? mutedColor
                    : "#FFFFFF"
                }
              />
            )}
          </Pressable>
        </View>
      </View>

      {/* CLOSE MENU WHEN TAPPING OUTSIDE */}

      {menuOpen && (
        <Pressable
          onPress={() => setMenuOpen(false)}
          className="absolute inset-0 -z-10"
        />
      )}
    </View>
  );
}
