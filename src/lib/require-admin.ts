import { router, type Href } from "expo-router";
import { getRoleDestinationWithUserId } from "@/lib/role-routing";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export async function requireAdminUser(
  requestedId: string | undefined,
  routePath: string
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    if (authError) {
      console.error("ServeNext admin session verification failed.", {
        code: authError.code,
        message: authError.message,
      });
    }
    router.replace("/" as Href);
    return null;
  }

  const { data: roleRecord, error: roleError } = await supabase
    .from("roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError) {
    console.error("Unable to verify the ServeNext admin role.", {
      code: roleError.code,
      message: roleError.message,
    });
    router.replace("/?error=role_check" as Href);
    return null;
  }

  const role = roleRecord?.role?.trim().toLowerCase();
  if (role !== "admin") {
    router.replace(
      (getRoleDestinationWithUserId(role, user.id) ?? "/") as Href
    );
    return null;
  }

  if (requestedId !== user.id) {
    router.replace(
      `${routePath}?id=${encodeURIComponent(user.id)}` as Href
    );
    return null;
  }

  return user;
}