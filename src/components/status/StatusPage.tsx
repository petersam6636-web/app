
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  ActivityIndicator,
  Alert,
  BackHandler,
} from "react-native";

import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio, Video, ResizeMode } from "expo-av";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  ImagePlus,
  Loader2,
  Music2,
  Pause,
  Plus,
  Play,
  Send,
  Sparkles,
  Trash2,
  Video as VideoIcon,
  X,
} from "lucide-react-native";

import { supabase } from "@/lib/supabase";
import { parseGetMembersResult } from "@/lib/parseGetMembersResult";

import ExpireSelector from "./ExpireSelector";

import StatusHome, {
  type StatusAttachment,
  type StatusGroup,
  type StatusItem,
  type StatusPerson,
} from "./StatusHome";

const db = supabase as any;

const STORAGE_BUCKET = "attachments";

const MAX_MEDIA_FILES = 10;
const DEFAULT_EXPIRY = 24 * 60;
const SIGNED_URL_SECONDS = 7 * 24 * 60 * 60;

const STATUS_CACHE_TTL_MS = 30_000;
const STATUS_SEEN_PREFIX = "chat-status-seen";

const BACKGROUNDS = [
  { name: "Purple", value: "#7C3AED" },
  { name: "Pink", value: "#BE185D" },
  { name: "Lime", value: "#4D7C0F" },
  { name: "Green", value: "#047857" },
  { name: "Yellow", value: "#A16207" },
  { name: "Coral", value: "#C2410C" },
];

type StatusPageProps = {
  userId: string;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  isDark: boolean;
  onBack?: () => void;
  onOverlayVisibilityChange?: (open: boolean) => void;
};

type RawProfile = {
  user_id: string;
  full_name?: string | null;
  profile_image?: string | null;
  avatar_url?: string | null;
  profile_picture?: string | null;
  name?: string | null;
};

type RawStatus = {
  id: string;
  user_id: string;
  attachments: unknown;
  content: string | null;
  created_at: string;
  expire_at: string;
};

type NativeFile = {
  uri: string;
  name: string;
  type: string;
  size: number;
};

type ViewerSlide = {
  status: StatusItem;
  media: StatusAttachment | null;
  music: StatusAttachment | null;
  style: StatusAttachment | null;
};

type StatusCacheEntry = {
  groups: StatusGroup[];
  updatedAt: number;
  currentUserName: string;
  currentUserAvatar: string | null;
};

const statusCache = new Map<string, StatusCacheEntry>();

function getStatusErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message
  ) {
    return error.message;
  }

  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return fallback;
}

function getProfileAvatar(profile: RawProfile) {
  return (
    profile.profile_image ||
    profile.avatar_url ||
    profile.profile_picture ||
    null
  );
}

function getProfileName(profile: RawProfile) {
  return profile.full_name || profile.name || "Member";
}

function getInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || "U";
}

function isVideoAttachment(
  attachment: StatusAttachment | null
) {
  if (!attachment) return false;

  return (
    attachment.type?.startsWith("video/") ||
    /\.(mp4|webm|mov|m4v)$/i.test(attachment.name || "")
  );
}

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getAttachmentArray(value: unknown): StatusAttachment[] {
  if (!Array.isArray(value)) return [];

  return value.filter(
    (item): item is StatusAttachment =>
      item !== null && typeof item === "object"
  );
}

function Avatar({
  name,
  image,
}: {
  name: string;
  image: string | null;
}) {
  return (
    <View className="h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#302448]">
      {image ? (
        <Image
          source={{ uri: image }}
          className="h-full w-full"
          resizeMode="cover"
        />
      ) : (
        <Text className="text-sm font-bold text-white">
          {getInitial(name)}
        </Text>
      )}
    </View>
  );
}

function safeFileName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 100);
}

async function getSignedAttachments(
  rawAttachments: StatusAttachment[]
): Promise<StatusAttachment[]> {
  return Promise.all(
    rawAttachments.map(async (attachment) => {
      if (attachment.kind === "style") {
        return attachment;
      }

      if (!attachment.path) {
        return {
          ...attachment,
          signedUrl:
            attachment.signedUrl ||
            (attachment as StatusAttachment & { url?: string }).url,
        };
      }

      const bucket = attachment.bucket || STORAGE_BUCKET;

      const { data, error } = await db.storage
        .from(bucket)
        .createSignedUrl(
          attachment.path,
          SIGNED_URL_SECONDS
        );

      if (error) {
        console.error(
          "Unable to create status file URL:",
          error.message
        );

        return attachment;
      }

      return {
        ...attachment,
        signedUrl: data?.signedUrl || undefined,
      };
    })
  );
}

async function uploadNativeFile(
  file: NativeFile,
  path: string
) {
  const response = await fetch(file.uri);

  if (!response.ok) {
    throw new Error(`Unable to read ${file.name}.`);
  }

  const arrayBuffer = await response.arrayBuffer();

  const { error } = await db.storage
    .from(STORAGE_BUCKET)
    .upload(path, arrayBuffer, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || "application/octet-stream",
    });

  if (error) throw error;
}

export default function StatusPage({
  userId,
  currentUserName = "You",
  currentUserAvatar = null,
  isDark,
  onBack,
  onOverlayVisibilityChange,
}: StatusPageProps) {
  // -------------------------------------------------------
  // THEME
  // -------------------------------------------------------

  const colors = {
    background: isDark ? "#090714" : "#F8F7FC",
    card: isDark ? "#151225" : "#FFFFFF",
    border: isDark ? "#302844" : "#E8E2F0",
    heading: isDark ? "#F5F3FF" : "#191329",
    text: isDark ? "#AAA3BB" : "#706B80",
    purple: "#7C3AED",
    lightPurple: "#A78BFA",
  };

  // -------------------------------------------------------
  // STATUS DATA
  // -------------------------------------------------------

  const [groups, setGroups] = useState<StatusGroup[]>(
    () => statusCache.get(userId)?.groups ?? []
  );

  const [loading, setLoading] = useState(
    () => !statusCache.has(userId)
  );

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const currentUser: StatusPerson = {
    user_id: userId,
    full_name: currentUserName,
    avatar_url: currentUserAvatar,
  };

  // -------------------------------------------------------
  // CREATE STATUS STATE
  // -------------------------------------------------------

  const [composerOpen, setComposerOpen] = useState(false);

  const [composerStep, setComposerStep] = useState<
    "content" | "expiry"
  >("content");

  const [mediaFiles, setMediaFiles] = useState<NativeFile[]>([]);
  const [musicFile, setMusicFile] = useState<NativeFile | null>(null);

  const [content, setContent] = useState("");

  const [expiryMinutes, setExpiryMinutes] =
    useState(DEFAULT_EXPIRY);

  const [selectedBackground, setSelectedBackground] =
    useState(BACKGROUNDS[0].value);

  const [uploading, setUploading] = useState(false);

  // -------------------------------------------------------
  // VIEWER STATE
  // -------------------------------------------------------

  const [viewerUserId, setViewerUserId] =
    useState<string | null>(null);

  const [viewerIndex, setViewerIndex] = useState(0);
  const viewerIndexRef = useRef(0);

  const [viewerProgress, setViewerProgress] = useState(0);

  const [isMusicPlaying, setIsMusicPlaying] = useState(false);

  const musicSoundRef = useRef<Audio.Sound | null>(null);

  const videoRef = useRef<Video | null>(null);

  // -------------------------------------------------------
  // NOTIFICATIONS
  // -------------------------------------------------------

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => {
      setNotice(null);
    }, 3500);

    return () => clearTimeout(timer);
  }, [notice]);

  // -------------------------------------------------------
  // OVERLAY VISIBILITY
  // -------------------------------------------------------

  useEffect(() => {
    onOverlayVisibilityChange?.(
      composerOpen || Boolean(viewerUserId)
    );
  }, [
    composerOpen,
    viewerUserId,
    onOverlayVisibilityChange,
  ]);

  useEffect(() => {
    return () => {
      onOverlayVisibilityChange?.(false);
    };
  }, [onOverlayVisibilityChange]);

  // -------------------------------------------------------
  // LOAD MEMBERS AND THEIR ACTIVE STATUSES
  // -------------------------------------------------------

  const loadEverything = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!userId) return;

      const cached = statusCache.get(userId);

      const matchesCurrentUser =
        cached?.currentUserName === currentUserName &&
        cached.currentUserAvatar === currentUserAvatar;

      if (cached && matchesCurrentUser) {
        setGroups(cached.groups);

        if (
          !force &&
          Date.now() - cached.updatedAt < STATUS_CACHE_TTL_MS
        ) {
          setLoading(false);
          return;
        }
      }

      try {
        setLoading(true);
        setError(null);

        const {
          data: membersData,
          error: membersError,
        } = await db.rpc("getMembers", {
          p_user_id: userId,
        });

        if (membersError) throw membersError;

        const parsedMembers =
          membersData === null
            ? { members: [] }
            : parseGetMembersResult(membersData);

        const linkedMembers: RawProfile[] = await Promise.all(
          parsedMembers.members.map(async (member: any) => {
            const imagePath = member.profile_image;

            if (
              !imagePath ||
              /^https?:\/\//i.test(imagePath)
            ) {
              return {
                user_id: member.user_id,
                full_name: member.full_name,
                profile_image: imagePath ?? null,
              };
            }

            const {
              data: signedImage,
              error: signedImageError,
            } = await db.storage
              .from(STORAGE_BUCKET)
              .createSignedUrl(imagePath, 60 * 60);

            if (signedImageError) {
              console.error(
                "Could not create a status profile image URL:",
                signedImageError
              );

              return {
                user_id: member.user_id,
                full_name: member.full_name,
                profile_image: null,
              };
            }

            return {
              user_id: member.user_id,
              full_name: member.full_name,
              profile_image: signedImage.signedUrl,
            };
          })
        );

        const allProfiles: RawProfile[] = [
          {
            user_id: userId,
            full_name: currentUserName,
            profile_image: currentUserAvatar,
          },
          ...linkedMembers,
        ];

        const uniqueProfiles = new Map<string, RawProfile>();

        for (const profile of allProfiles) {
          if (profile.user_id) {
            uniqueProfiles.set(profile.user_id, profile);
          }
        }

        const userIds = Array.from(uniqueProfiles.keys());

        if (userIds.length === 0) {
          statusCache.set(userId, {
            groups: [],
            updatedAt: Date.now(),
            currentUserName,
            currentUserAvatar,
          });

          setGroups([]);
          return;
        }

        const {
          data: statusRows,
          error: statusError,
        } = await db
          .from("status")
          .select(
            "id, user_id, attachments, content, created_at, expire_at"
          )
          .in("user_id", userIds)
          .gt("expire_at", new Date().toISOString())
          .order("created_at", { ascending: true });

        if (statusError) throw statusError;

        const rawRows = (statusRows || []) as RawStatus[];

        const hydratedRows = await Promise.all(
          rawRows.map(async (row) => {
            const attachments = getAttachmentArray(
              row.attachments
            );

            const signedAttachments =
              await getSignedAttachments(attachments);

            const status: StatusItem = {
              id: row.id,
              user_id: row.user_id,
              attachments: signedAttachments,
              content: row.content,
              created_at: row.created_at,
              expire_at: row.expire_at,
            };

            return status;
          })
        );

        const grouped = new Map<string, StatusItem[]>();

        for (const status of hydratedRows) {
          const existing = grouped.get(status.user_id) || [];
          existing.push(status);
          grouped.set(status.user_id, existing);
        }

        const nextGroups: StatusGroup[] = [];

        for (const [ownerId, profile] of uniqueProfiles) {
          const statuses = grouped.get(ownerId) || [];

          if (ownerId !== userId && statuses.length === 0) {
            continue;
          }

          const latest =
            statuses.length > 0
              ? statuses[statuses.length - 1].created_at
              : "";

          let hasUnseen = false;

          if (ownerId !== userId && latest) {
            const seenKey =
              `${STATUS_SEEN_PREFIX}-${userId}-${ownerId}`;

            const lastSeen = await AsyncStorage.getItem(seenKey);

            hasUnseen =
              !lastSeen ||
              new Date(latest).getTime() >
                new Date(lastSeen).getTime();
          }

          nextGroups.push({
            user_id: ownerId,
            full_name: getProfileName(profile),
            avatar_url: getProfileAvatar(profile),
            statuses,
            hasUnseen,
          });
        }

        nextGroups.sort((a, b) => {
          const aLatest =
            a.statuses[a.statuses.length - 1]?.created_at || "";

          const bLatest =
            b.statuses[b.statuses.length - 1]?.created_at || "";

          return (
            new Date(bLatest || 0).getTime() -
            new Date(aLatest || 0).getTime()
          );
        });

        statusCache.set(userId, {
          groups: nextGroups,
          updatedAt: Date.now(),
          currentUserName,
          currentUserAvatar,
        });

        setGroups(nextGroups);
      } catch (err) {
        console.error("Status loading error:", err);

        setError(
          getStatusErrorMessage(
            err,
            "Unable to load statuses."
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [userId, currentUserName, currentUserAvatar]
  );

  useEffect(() => {
    void loadEverything();
  }, [loadEverything]);

  // -------------------------------------------------------
  // REALTIME SUBSCRIPTION
  // -------------------------------------------------------

  useEffect(() => {
    if (!userId) return;

    const channel = db
      .channel(`status-feed-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "status",
        },
        () => {
          void loadEverything({ force: true });
        }
      )
      .subscribe((status: string) => {
        if (status === "CHANNEL_ERROR") {
          console.error(
            "Status Realtime subscription failed."
          );
        }
      });

    return () => {
      void db.removeChannel(channel);
    };
  }, [userId, loadEverything]);

  // -------------------------------------------------------
  // OPEN AND MARK STATUS AS VIEWED
  // -------------------------------------------------------

  const openStatus = async (targetUserId: string) => {
    const targetGroup = groups.find(
      (group) => group.user_id === targetUserId
    );

    if (!targetGroup || targetGroup.statuses.length === 0) {
      return;
    }

    const lastStatus =
      targetGroup.statuses[targetGroup.statuses.length - 1];

    const seenKey =
      `${STATUS_SEEN_PREFIX}-${userId}-${targetUserId}`;

    try {
      await AsyncStorage.setItem(
        seenKey,
        lastStatus.created_at
      );
    } catch (storageError) {
      console.error("Unable to save viewed status:", storageError);
    }

    const cached = statusCache.get(userId);

    if (cached) {
      statusCache.set(userId, {
        ...cached,
        groups: cached.groups.map((group) =>
          group.user_id === targetUserId
            ? { ...group, hasUnseen: false }
            : group
        ),
      });
    }

    setGroups((previous) =>
      previous.map((group) =>
        group.user_id === targetUserId
          ? { ...group, hasUnseen: false }
          : group
      )
    );

    const newestOwnStatusIndex =
      targetUserId === userId
        ? targetGroup.statuses.slice(0, -1).reduce(
            (slideCount, status) =>
              slideCount +
              Math.max(
                1,
                status.attachments.filter(
                  (attachment) =>
                    attachment.kind === "media"
                ).length
              ),
            0
          )
        : 0;

    viewerIndexRef.current = newestOwnStatusIndex;
    setViewerIndex(newestOwnStatusIndex);
    setViewerProgress(0);
    setViewerUserId(targetUserId);
  };

  // -------------------------------------------------------
  // SELECT PHOTOS AND VIDEOS
  // -------------------------------------------------------

  const handleMediaSelection = async () => {
    try {
      const availableSlots =
        MAX_MEDIA_FILES - mediaFiles.length;

      if (availableSlots <= 0) {
        setNotice(
          `You can add up to ${MAX_MEDIA_FILES} media files.`
        );
        return;
      }

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        setError(
          "Please allow photo library access to select media."
        );
        return;
      }

      const result =
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images", "videos"],
          allowsMultipleSelection: true,
          selectionLimit: availableSlots,
          quality: 0.9,
          videoMaxDuration: 60,
        });

      if (result.canceled || !result.assets.length) {
        return;
      }

      const selected: NativeFile[] = result.assets.map(
        (asset, index) => ({
          uri: asset.uri,
          name:
            asset.fileName ||
            `status-media-${Date.now()}-${index}.${
              asset.type === "video" ? "mp4" : "jpg"
            }`,
          type:
            asset.mimeType ||
            (asset.type === "video"
              ? "video/mp4"
              : "image/jpeg"),
          size: asset.fileSize || 0,
        })
      );

      setMediaFiles((previous) => [
        ...previous,
        ...selected.slice(0, availableSlots),
      ]);

      if (result.assets.length > availableSlots) {
        setNotice(
          `You can add up to ${MAX_MEDIA_FILES} media files.`
        );
      }
    } catch (err) {
      setError(
        getStatusErrorMessage(
          err,
          "Unable to select media."
        )
      );
    }
  };

  const removeMedia = (index: number) => {
    setMediaFiles((previous) =>
      previous.filter((_, i) => i !== index)
    );
  };

  // -------------------------------------------------------
  // SELECT BACKGROUND MUSIC
  // -------------------------------------------------------

  const handleMusicSelection = async () => {
    try {
      const result =
        await DocumentPicker.getDocumentAsync({
          type: "audio/*",
          copyToCacheDirectory: true,
          multiple: false,
        });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];

      if (
        asset.mimeType &&
        !asset.mimeType.startsWith("audio/")
      ) {
        setNotice("Please select an audio file.");
        return;
      }

      setMusicFile({
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || "audio/mpeg",
        size: asset.size || 0,
      });
    } catch (err) {
      setError(
        getStatusErrorMessage(
          err,
          "Unable to select music."
        )
      );
    }
  };

  // -------------------------------------------------------
  // RESET COMPOSER
  // -------------------------------------------------------

  const resetComposer = () => {
    setMediaFiles([]);
    setMusicFile(null);
    setContent("");
    setExpiryMinutes(DEFAULT_EXPIRY);
    setSelectedBackground(BACKGROUNDS[0].value);
    setComposerStep("content");
    setComposerOpen(false);
  };

  // -------------------------------------------------------
  // CREATE STATUS
  // -------------------------------------------------------

  const handleCreateStatus = async () => {
    if (!userId) {
      setError("You must be logged in to post a status.");
      return;
    }

    if (!content.trim() && mediaFiles.length === 0) {
      setError(
        "Add some text, a photo or a video first."
      );
      return;
    }

    if (mediaFiles.length > MAX_MEDIA_FILES) {
      setError(
        `You can upload up to ${MAX_MEDIA_FILES} media files at once.`
      );
      return;
    }

    setUploading(true);
    setError(null);
    setNotice(null);

    const uploadedPaths: string[] = [];

    try {
      const fileAttachments: StatusAttachment[] = [];

      // Upload media one at a time.
      for (const file of mediaFiles) {
        const path =
          `${userId}/status/${Date.now()}-` +
          `${Crypto.randomUUID()}-${safeFileName(file.name)}`;

        await uploadNativeFile(file, path);

        uploadedPaths.push(path);

        fileAttachments.push({
          kind: "media",
          bucket: STORAGE_BUCKET,
          path,
          name: file.name,
          type: file.type,
          size: file.size,
        });
      }

      // Upload optional background music.
      if (musicFile) {
        const musicPath =
          `${userId}/status/${Date.now()}-` +
          `${Crypto.randomUUID()}-${safeFileName(musicFile.name)}`;

        await uploadNativeFile(musicFile, musicPath);

        uploadedPaths.push(musicPath);

        fileAttachments.push({
          kind: "music",
          bucket: STORAGE_BUCKET,
          path: musicPath,
          name: musicFile.name,
          type: musicFile.type,
          size: musicFile.size,
        });
      }

      const attachmentsPayload = [
        ...fileAttachments,
        {
          kind: "style",
          background: selectedBackground,
        },
      ];

      const expireAt = new Date(
        Date.now() + expiryMinutes * 60_000
      ).toISOString();

      const { error: rpcError } = await db.rpc(
        "createStatus",
        {
          p_user_id: userId,
          p_attachments: attachmentsPayload,
          p_content: content.trim() || null,
          p_expire_at: expireAt,
        }
      );

      if (rpcError) throw rpcError;

      resetComposer();

      setNotice("Your status has been posted successfully.");

      await loadEverything({ force: true });
    } catch (err) {
      console.error("Status creation error:", err);

      if (uploadedPaths.length > 0) {
        const { error: cleanupError } = await db.storage
          .from(STORAGE_BUCKET)
          .remove(uploadedPaths);

        if (cleanupError) {
          console.error(
            "Status upload cleanup failed:",
            cleanupError.message
          );
        }
      }

      setError(
        getStatusErrorMessage(
          err,
          "Unable to create your status."
        )
      );
    } finally {
      setUploading(false);
    }
  };

  // -------------------------------------------------------
  // PREPARE STATUS VIEWER
  // -------------------------------------------------------

  const viewerGroup = useMemo(
    () =>
      groups.find(
        (group) => group.user_id === viewerUserId
      ) || null,
    [groups, viewerUserId]
  );

  const viewerSlides = useMemo<ViewerSlide[]>(() => {
    if (!viewerGroup) return [];

    return viewerGroup.statuses.flatMap<ViewerSlide>((status) => {
      const media = status.attachments.filter(
        (attachment) => attachment.kind === "media"
      );

      const music =
        status.attachments.find(
          (attachment) => attachment.kind === "music"
        ) || null;

      const style =
        status.attachments.find(
          (attachment) => attachment.kind === "style"
        ) || null;

      if (media.length === 0) {
        return [
          {
            status,
            media: null,
            music,
            style,
          },
        ];
      }

      return media.map((attachment) => ({
        status,
        media: attachment,
        music,
        style,
      }));
    });
  }, [viewerGroup]);

  const currentSlide = viewerSlides[viewerIndex] || null;

  // -------------------------------------------------------
  // MUSIC PLAYBACK
  // -------------------------------------------------------

  const stopMusic = useCallback(async () => {
    const sound = musicSoundRef.current;

    if (!sound) return;

    try {
      await sound.stopAsync();
      await sound.unloadAsync();
    } catch {
      // The sound may already have been unloaded.
    }

    musicSoundRef.current = null;
    setIsMusicPlaying(false);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadMusic() {
      await stopMusic();

      if (!currentSlide?.music?.signedUrl) return;

      try {
        const { sound } = await Audio.Sound.createAsync(
          { uri: currentSlide.music.signedUrl },
          {
            shouldPlay: true,
            isLooping: true,
          },
          (status) => {
            if (status.isLoaded) {
              setIsMusicPlaying(status.isPlaying);
            }
          }
        );

        if (cancelled) {
          await sound.unloadAsync();
          return;
        }

        musicSoundRef.current = sound;
      } catch (err) {
        setError(
          getStatusErrorMessage(
            err,
            "Background music could not be played."
          )
        );
      }
    }

    void loadMusic();

    return () => {
      cancelled = true;
      void stopMusic();
    };
  }, [
    currentSlide?.status.id,
    currentSlide?.music?.signedUrl,
    stopMusic,
  ]);

  const toggleMusic = async () => {
    const sound = musicSoundRef.current;
    if (!sound) return;

    try {
      const status = await sound.getStatusAsync();

      if (!status.isLoaded) return;

      if (status.isPlaying) {
        await sound.pauseAsync();
      } else {
        await sound.playAsync();
      }
    } catch (err) {
      setError(
        getStatusErrorMessage(
          err,
          "Could not control background music."
        )
      );
    }
  };

  // -------------------------------------------------------
  // VIEWER NAVIGATION
  // -------------------------------------------------------

  const goNext = useCallback(() => {
    const nextIndex = viewerIndexRef.current + 1;

    if (nextIndex >= viewerSlides.length) {
      viewerIndexRef.current = 0;
      setViewerIndex(0);
      setViewerUserId(null);
      return;
    }

    viewerIndexRef.current = nextIndex;
    setViewerIndex(nextIndex);
    setViewerProgress(0);
  }, [viewerSlides.length]);

  const goPrevious = () => {
    const previousIndex = Math.max(
      0,
      viewerIndexRef.current - 1
    );

    if (previousIndex !== viewerIndexRef.current) {
      viewerIndexRef.current = previousIndex;
      setViewerIndex(previousIndex);
      setViewerProgress(0);
    }
  };

  // -------------------------------------------------------
  // STATUS AUTO-ADVANCE
  // -------------------------------------------------------

  useEffect(() => {
    if (!viewerUserId || !currentSlide) return;

    setViewerProgress(0);

    if (isVideoAttachment(currentSlide.media)) {
      return;
    }

    const startedAt = Date.now();

    const interval = setInterval(() => {
      const progress = Math.min(
        100,
        ((Date.now() - startedAt) / 5000) * 100
      );

      setViewerProgress(progress);
    }, 50);

    const slideIndex = viewerIndex;

    const timer = setTimeout(() => {
      if (viewerIndexRef.current === slideIndex) {
        goNext();
      }
    }, 5000);

    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [
    viewerUserId,
    viewerIndex,
    currentSlide?.status.id,
    currentSlide?.media?.path,
    goNext,
  ]);

  useEffect(() => {
    if (viewerUserId && viewerSlides.length === 0) {
      viewerIndexRef.current = 0;
      setViewerUserId(null);
      setViewerIndex(0);
    }
  }, [viewerUserId, viewerSlides.length]);

  // -------------------------------------------------------
  // ANDROID BACK BUTTON
  // -------------------------------------------------------

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (viewerUserId) {
          setViewerUserId(null);
          return true;
        }

        if (composerOpen) {
          if (!uploading) {
            resetComposer();
          }
          return true;
        }

        return false;
      }
    );

    return () => subscription.remove();
  }, [viewerUserId, composerOpen, uploading]);

  // -------------------------------------------------------
  // CLEAN UP AUDIO
  // -------------------------------------------------------

  useEffect(() => {
    return () => {
      void stopMusic();
    };
  }, [stopMusic]);

  // -------------------------------------------------------
  // RENDER
  // -------------------------------------------------------

  return (
    <View
      className="flex-1"
      style={{ backgroundColor: colors.background }}
    >
      <StatusHome
        currentUser={currentUser}
        groups={groups}
        loading={loading}
        isDark={isDark}
        onBack={onBack}
        onAddStatus={() => {
          setError(null);
          setNotice(null);
          setComposerStep("content");
          setComposerOpen(true);
        }}
        onOpenStatus={openStatus}
        onRefresh={() => void loadEverything({ force: true })}
      />

      {/* Error notification */}
      {error && (
        <View className="absolute bottom-5 left-4 right-4 z-50 flex-row items-center justify-between gap-3 rounded-2xl border border-red-400/20 bg-[#17131A] p-4">
          <Text className="flex-1 text-sm text-red-300">
            {error}
          </Text>

          <Pressable onPress={() => setError(null)}>
            <X size={18} color="#AAA3BB" />
          </Pressable>
        </View>
      )}

      {/* Success notification */}
      {notice && (
        <View
          className="absolute left-4 right-4 top-5 z-50 flex-row items-center justify-between gap-3 rounded-2xl border p-4"
          style={{
            backgroundColor: colors.card,
            borderColor: colors.border,
          }}
        >
          <View className="flex-1 flex-row items-center gap-2">
            <Check size={17} color="#7C3AED" />

            <Text
              className="flex-1 text-sm"
              style={{ color: colors.heading }}
            >
              {notice}
            </Text>
          </View>

          <Pressable onPress={() => setNotice(null)}>
            <X size={17} color={colors.text} />
          </Pressable>
        </View>
      )}

      {/* ===================================================
          STATUS CREATOR
      =================================================== */}

      <Modal
        visible={composerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!uploading) resetComposer();
        }}
      >
        <View className="flex-1 justify-center bg-black/70 px-3 py-5">
          <View
            className="max-h-[94%] overflow-hidden rounded-[28px] border"
            style={{
              backgroundColor: colors.card,
              borderColor: colors.border,
            }}
          >
            {/* Composer header */}
            <View
              className="flex-row items-center justify-between border-b px-5 py-4"
              style={{ borderColor: colors.border }}
            >
              <View className="flex-1 flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-2xl bg-[#7C3AED]/10">
                  <Sparkles size={20} color="#A78BFA" />
                </View>

                <View className="flex-1">
                  <Text
                    className="text-lg font-bold"
                    style={{ color: colors.heading }}
                  >
                    Create a status
                  </Text>

                  <Text
                    className="mt-0.5 text-xs"
                    style={{ color: colors.text }}
                  >
                    {composerStep === "content"
                      ? "Step 1 of 2 · Add your moment"
                      : "Step 2 of 2 · Choose when it expires"}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={resetComposer}
                disabled={uploading}
                className="h-10 w-10 items-center justify-center rounded-xl"
              >
                <X
                  size={20}
                  color={colors.text}
                />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: 20, paddingBottom: 28 }}
            >
              {composerStep === "content" ? (
                <View className="gap-5">
                  {/* Profile */}
                  <View className="flex-row items-center gap-3">
                    <Avatar
                      name={currentUserName}
                      image={currentUserAvatar}
                    />

                    <View>
                      <Text
                        className="text-sm font-bold"
                        style={{ color: colors.heading }}
                      >
                        {currentUserName}
                      </Text>

                      <Text
                        className="text-xs"
                        style={{ color: colors.text }}
                      >
                        Sharing a new status
                      </Text>
                    </View>
                  </View>

                  {/* Text content */}
                  <View>
                    <Text
                      className="mb-2 text-xs font-bold uppercase tracking-widest"
                      style={{ color: colors.text }}
                    >
                      Write something
                    </Text>

                    <TextInput
                      value={content}
                      onChangeText={setContent}
                      maxLength={3000}
                      multiline
                      textAlignVertical="top"
                      placeholder="What's happening?"
                      placeholderTextColor={colors.text}
                      className="min-h-28 rounded-2xl border p-4 text-sm leading-6"
                      style={{
                        backgroundColor: isDark
                          ? "#090714"
                          : "#F8F7FC",
                        borderColor: colors.border,
                        color: colors.heading,
                      }}
                    />

                    <Text
                      className="mt-2 text-right text-[10px]"
                      style={{ color: colors.text }}
                    >
                      {content.length}/3000
                    </Text>
                  </View>

                  {/* Background styles */}
                  <View>
                    <Text
                      className="mb-3 text-xs font-bold uppercase tracking-widest"
                      style={{ color: colors.text }}
                    >
                      Background style
                    </Text>

                    <Text
                      className="mb-3 text-[10px]"
                      style={{ color: colors.text }}
                    >
                      For text-only updates
                    </Text>

                    <View className="flex-row flex-wrap gap-2">
                      {BACKGROUNDS.map((background) => {
                        const selected =
                          selectedBackground === background.value;

                        return (
                          <Pressable
                            key={background.name}
                            onPress={() =>
                              setSelectedBackground(background.value)
                            }
                            className="h-12 flex-1 items-center justify-center rounded-xl border-2"
                            style={{
                              minWidth: "28%",
                              backgroundColor: background.value,
                              borderColor: selected
                                ? "#C4B5FD"
                                : colors.border,
                            }}
                          >
                            {selected && (
                              <Check size={19} color="#FFFFFF" />
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {/* Media selection */}
                  <View>
                    <View className="mb-3 flex-row items-center justify-between">
                      <Text
                        className="text-xs font-bold uppercase tracking-widest"
                        style={{ color: colors.text }}
                      >
                        Photos and videos
                      </Text>

                      <Text
                        className="text-[10px]"
                        style={{ color: colors.text }}
                      >
                        {mediaFiles.length}/{MAX_MEDIA_FILES} selected
                      </Text>
                    </View>

                    <Pressable
                      onPress={handleMediaSelection}
                      disabled={
                        uploading ||
                        mediaFiles.length >= MAX_MEDIA_FILES
                      }
                      className="min-h-24 items-center justify-center gap-2 rounded-2xl border border-dashed border-[#A78BFA]/50 bg-[#7C3AED]/10 p-4"
                    >
                      <ImagePlus size={22} color="#A78BFA" />

                      <Text className="text-sm font-bold text-[#A78BFA]">
                        Add photos or videos
                      </Text>

                      <Text
                        className="text-[10px]"
                        style={{ color: colors.text }}
                      >
                        Select up to {MAX_MEDIA_FILES} files
                      </Text>
                    </Pressable>

                    {/* Selected media */}
                    {mediaFiles.length > 0 && (
                      <View className="mt-3 flex-row flex-wrap gap-3">
                        {mediaFiles.map((file, index) => {
                          const isVideo = file.type.startsWith("video/");

                          return (
                            <View
                              key={`${file.name}-${index}`}
                              className="overflow-hidden rounded-2xl border"
                              style={{
                                width: "47%",
                                backgroundColor: colors.background,
                                borderColor: colors.border,
                              }}
                            >
                              <View className="h-32 items-center justify-center bg-[#201A35]">
                                {isVideo ? (
                                  <VideoIcon
                                    size={30}
                                    color="#C4B5FD"
                                  />
                                ) : (
                                  <Image
                                    source={{ uri: file.uri }}
                                    className="h-full w-full"
                                    resizeMode="cover"
                                  />
                                )}

                                <Pressable
                                  onPress={() => removeMedia(index)}
                                  className="absolute right-2 top-2 h-8 w-8 items-center justify-center rounded-xl bg-black/70"
                                >
                                  <Trash2
                                    size={14}
                                    color="#FFFFFF"
                                  />
                                </Pressable>
                              </View>

                              <Text
                                numberOfLines={1}
                                className="p-2 text-[10px]"
                                style={{ color: colors.text }}
                              >
                                {file.name}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  {/* Background music */}
                  <View
                    className="rounded-2xl border p-4"
                    style={{ borderColor: colors.border }}
                  >
                    <View className="mb-3 flex-row items-center gap-2">
                      <Music2 size={18} color="#A78BFA" />

                      <Text
                        className="text-sm font-semibold"
                        style={{ color: colors.heading }}
                      >
                        Background music
                      </Text>

                      <Text
                        className="text-[10px]"
                        style={{ color: colors.text }}
                      >
                        Optional
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-3">
                      <View className="flex-1">
                        <Text
                          numberOfLines={1}
                          className="text-xs font-semibold"
                          style={{ color: colors.heading }}
                        >
                          {musicFile
                            ? musicFile.name
                            : "No music selected"}
                        </Text>

                        <Text
                          className="mt-1 text-[10px]"
                          style={{ color: colors.text }}
                        >
                          Choose an audio file
                        </Text>
                      </View>

                      {musicFile && (
                        <Pressable
                          onPress={() => setMusicFile(null)}
                          className="p-2"
                        >
                          <Trash2 size={17} color="#EF4444" />
                        </Pressable>
                      )}

                      <Pressable
                        onPress={handleMusicSelection}
                        disabled={uploading}
                        className="rounded-xl bg-[#7C3AED]/15 px-3 py-2.5"
                      >
                        <Text className="text-xs font-bold text-[#A78BFA]">
                          {musicFile ? "Change" : "Choose"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  {/* Continue */}
                  <Pressable
                    onPress={() => {
                      if (
                        !content.trim() &&
                        mediaFiles.length === 0
                      ) {
                        setError(
                          "Add text or at least one photo or video first."
                        );
                        return;
                      }

                      setError(null);
                      setComposerStep("expiry");
                    }}
                    className="min-h-12 flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-5"
                  >
                    <Text className="text-sm font-semibold text-white">
                      Continue to expiry
                    </Text>

                    <ArrowRight size={17} color="#FFFFFF" />
                  </Pressable>
                </View>
              ) : (
                <View className="gap-5">
                  <ExpireSelector
                    valueMinutes={expiryMinutes}
                    onChange={setExpiryMinutes}
                    disabled={uploading}
                    isDark={isDark}
                  />

                  <View
                    className="rounded-2xl border p-4"
                    style={{
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    }}
                  >
                    <Text
                      className="text-xs font-semibold"
                      style={{ color: colors.heading }}
                    >
                      Your status
                    </Text>

                    <Text
                      numberOfLines={2}
                      className="mt-1 text-sm"
                      style={{ color: colors.text }}
                    >
                      {content.trim() ||
                        `${mediaFiles.length} photo${
                          mediaFiles.length === 1 ? "" : "s"
                        } or video${
                          mediaFiles.length === 1 ? "" : "s"
                        }`}
                    </Text>
                  </View>

                  <View className="flex-row gap-3">
                    <Pressable
                      disabled={uploading}
                      onPress={() => setComposerStep("content")}
                      className="min-h-12 flex-1 items-center justify-center rounded-xl border"
                      style={{ borderColor: colors.border }}
                    >
                      <Text
                        className="text-sm font-semibold"
                        style={{ color: colors.text }}
                      >
                        Back
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={handleCreateStatus}
                      disabled={uploading}
                      className="min-h-12 flex-[2] flex-row items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4"
                      style={{
                        opacity: uploading ? 0.6 : 1,
                      }}
                    >
                      {uploading ? (
                        <>
                          <ActivityIndicator color="#FFFFFF" />

                          <Text className="text-sm font-semibold text-white">
                            Sharing...
                          </Text>
                        </>
                      ) : (
                        <>
                          <Send size={17} color="#FFFFFF" />

                          <Text className="text-sm font-semibold text-white">
                            Share status
                          </Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ===================================================
          FULL-SCREEN STATUS VIEWER
      =================================================== */}

      <Modal
        visible={Boolean(viewerUserId && viewerGroup && currentSlide)}
        animationType="fade"
        presentationStyle="fullScreen"
        onRequestClose={() => setViewerUserId(null)}
      >
        <View className="flex-1 bg-black">
          {currentSlide && viewerGroup && (
            <>
              {/* Media or text background */}
              {currentSlide.media &&
              isVideoAttachment(currentSlide.media) ? (
                currentSlide.media.signedUrl ? (
                  <Video
                    ref={videoRef}
                    key={`${currentSlide.status.id}-${currentSlide.media.path}`}
                    source={{
                      uri: currentSlide.media.signedUrl,
                    }}
                    style={{
                      position: "absolute",
                      width: "100%",
                      height: "100%",
                    }}
                    resizeMode={ResizeMode.CONTAIN}
                    shouldPlay
                    useNativeControls
                    onError={() =>
                      setError(
                        "This video could not be played. Try refreshing the status or checking your connection."
                      )
                    }
                    onPlaybackStatusUpdate={(status) => {
                      if (!status.isLoaded) return;

                      if (
                        status.durationMillis &&
                        status.durationMillis > 0
                      ) {
                        setViewerProgress(
                          (status.positionMillis /
                            status.durationMillis) *
                            100
                        );
                      }

                      if (status.didJustFinish) {
                        goNext();
                      }
                    }}
                  />
                ) : (
                  <View className="flex-1 items-center justify-center bg-[#0B1220]">
                    <Text className="text-sm text-slate-400">
                      Unable to load this video.
                    </Text>
                  </View>
                )
              ) : currentSlide.media ? (
                currentSlide.media.signedUrl ? (
                  <Image
                    source={{
                      uri: currentSlide.media.signedUrl,
                    }}
                    resizeMode="contain"
                    className="absolute h-full w-full"
                  />
                ) : (
                  <View className="flex-1 items-center justify-center bg-[#0B1220]">
                    <Text className="text-sm text-slate-400">
                      Unable to load this image.
                    </Text>
                  </View>
                )
              ) : (
                <View
                  className="absolute inset-0 items-center justify-center p-10"
                  style={{
                    backgroundColor:
                      currentSlide.style?.background ||
                      "#1E3A8A",
                  }}
                >
                  <Text className="text-center text-3xl font-bold leading-10 text-white">
                    {currentSlide.status.content}
                  </Text>
                </View>
              )}

              {/* Progress bars */}
              <View className="absolute left-4 right-4 top-4 z-20 flex-row gap-1.5">
                {viewerSlides.map((slide, index) => {
                  const fill =
                    index < viewerIndex
                      ? 100
                      : index > viewerIndex
                        ? 0
                        : viewerProgress;

                  return (
                    <View
                      key={`${slide.status.id}-${index}`}
                      className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25"
                    >
                      <View
                        className="h-full rounded-full bg-white"
                        style={{ width: `${fill}%` }}
                      />
                    </View>
                  );
                })}
              </View>

              {/* User information */}
              <View className="absolute left-4 right-4 top-9 z-20 flex-row items-center justify-between gap-3">
                <View className="flex-1 flex-row items-center gap-3">
                  <Avatar
                    name={viewerGroup.full_name}
                    image={viewerGroup.avatar_url}
                  />

                  <View className="flex-1">
                    <Text
                      numberOfLines={1}
                      className="text-sm font-bold text-white"
                    >
                      {viewerGroup.full_name}
                    </Text>

                    <Text className="mt-0.5 text-[10px] text-white/60">
                      {formatTime(currentSlide.status.created_at)}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => setViewerUserId(null)}
                  className="h-10 w-10 items-center justify-center rounded-full bg-black/50"
                >
                  <X size={20} color="#FFFFFF" />
                </Pressable>
              </View>

              {/* Navigation controls */}
              <View className="absolute bottom-36 left-0 right-0 top-28 z-10 flex-row">
                <Pressable
                  onPress={goPrevious}
                  disabled={viewerIndex === 0}
                  className="flex-1"
                />

                <Pressable
                  onPress={goNext}
                  className="flex-1"
                />
              </View>

              {/* Music controls */}
              {currentSlide.music?.signedUrl && (
                <View className="absolute bottom-24 right-4 z-30 max-w-[240px] flex-row items-center gap-2 rounded-2xl border border-white/10 bg-black/70 p-2">
                  <Music2 size={14} color="#C4B5FD" />

                  <Text
                    numberOfLines={1}
                    className="flex-1 text-[10px] text-white"
                  >
                    {currentSlide.music.name || "Background music"}
                  </Text>

                  <Pressable
                    onPress={toggleMusic}
                    className="h-8 w-8 items-center justify-center rounded-full bg-white/10"
                  >
                    {isMusicPlaying ? (
                      <Pause size={15} color="#FFFFFF" />
                    ) : (
                      <Play size={15} color="#FFFFFF" />
                    )}
                  </Pressable>
                </View>
              )}

              {/* Caption */}
              {currentSlide.media &&
                currentSlide.status.content && (
                  <View className="absolute bottom-8 left-5 right-5 z-20 rounded-2xl bg-black/60 p-4">
                    <Text className="text-center text-sm leading-6 text-white">
                      {currentSlide.status.content}
                    </Text>
                  </View>
                )}

              {/* Media indicator */}
              {currentSlide.media && (
                <View className="absolute bottom-7 left-5 z-20 flex-row items-center gap-2">
                  {isVideoAttachment(currentSlide.media) ? (
                    <VideoIcon size={13} color="#FFFFFF99" />
                  ) : (
                    <ImagePlus size={13} color="#FFFFFF99" />
                  )}

                  <Text className="text-[10px] font-medium text-white/60">
                    {viewerIndex + 1} / {viewerSlides.length}
                  </Text>
                </View>
              )}
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}
