import { createSupabaseServerClient } from "@/lib/supabase-server";
import { parseGetMembersResult } from "@/lib/parseGetMembersResult";
import { AUTH_TIMEOUTS, withTimeout } from "@/lib/auth-utils";
import type { GetMembersResult } from "@/types";

const GROUP_LOGO_BUCKET = "attachments";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const SIGNED_URL_TIMEOUT_MS = 6_000;

function getRpcErrorMessage(error: {
  message: string;
  details?: string;
  hint?: string;
  code?: string;
}): string {
  return [
    error.message,
    error.details,
    error.hint,
    error.code ? `Code: ${error.code}` : undefined,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

async function resolveSignedImageUrl(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  path: string | null | undefined,
  label: string
): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;

  try {
    const { data: signedUrl, error: signedUrlError } = await withTimeout(
      supabase.storage
        .from(GROUP_LOGO_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS),
      SIGNED_URL_TIMEOUT_MS,
      `Signing ${label} image`
    );

    if (signedUrlError || !signedUrl?.signedUrl) {
      console.warn(`Could not create signed URL for ${label}:`, signedUrlError);
      return null;
    }

    return signedUrl.signedUrl;
  } catch (err) {
    console.warn(`Signed URL lookup skipped for ${label}:`, err);
    return null;
  }
}

export async function getMembers(userId: string): Promise<GetMembersResult> {
  if (!userId) throw new Error("User ID is required.");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await withTimeout(
    supabase.rpc("getMembers", {
      p_user_id: userId,
    }),
    AUTH_TIMEOUTS.DATA_LOAD_MS,
    "Loading conversations"
  );

  if (error) {
    console.error("Get members error:", error);
    throw new Error(getRpcErrorMessage(error));
  }

  if (data === null) {
    return { members: [], groups: [] };
  }

  const result = parseGetMembersResult(data);
  const [members, groups] = await Promise.all([
    Promise.all(
      result.members.map(async (member) => {
        const imageUrl = await resolveSignedImageUrl(
          supabase,
          member.profile_image,
          member.full_name || member.email || "Member"
        );
        return imageUrl === member.profile_image
          ? member
          : { ...member, profile_image: imageUrl };
      })
    ),
    Promise.all(
      result.groups.map(async (group) => {
        const logoUrl = await resolveSignedImageUrl(
          supabase,
          group.group_logo,
          group.name || "Group"
        );
        return logoUrl === group.group_logo
          ? group
          : { ...group, group_logo: logoUrl };
      })
    ),
  ]);

  return { ...result, members, groups };
}