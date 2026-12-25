interface AdminIdentity {
  id: string;
  email?: string | null;
  created_at?: string;
}

export function getAdminDestination(
  user: AdminIdentity | null | undefined
): string | null {
  const adminId = (
    process.env.EXPO_PUBLIC_ADMIN_ID ?? process.env.NEXT_PUBLIC_ADMIN_ID
  )?.trim();
  const adminEmail = (
    process.env.EXPO_PUBLIC_ADMIN_EMAIL ?? process.env.NEXT_PUBLIC_ADMIN_EMAIL
  )
    ?.trim()
    .toLowerCase();

  if (
    !user ||
    !adminId ||
    !adminEmail ||
    !user.email ||
    !user.created_at ||
    user.id.toLowerCase() !== adminId.toLowerCase() ||
    user.email.trim().toLowerCase() !== adminEmail
  ) {
    return null;
  }

  const query = new URLSearchParams({
    id: user.id,
    created_at: user.created_at,
  });
  return `/home/admin?${query.toString()}`;
}

export function getRoleDestination(role: string | null | undefined) {
  const normalizedRole = role?.trim().toLowerCase();
  if (normalizedRole === "admin") return "/home/admin";
  if (normalizedRole === "user" || normalizedRole === "customer") {
    return "/home";
  }
  if (!normalizedRole) return "/home";
  return "/home";
}

export function getRoleDestinationWithUserId(
  role: string | null | undefined,
  userId: string
) {
  const destination = getRoleDestination(role);
  return `${destination}?id=${encodeURIComponent(userId)}`;
}