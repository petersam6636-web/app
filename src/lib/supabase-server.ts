import { supabase } from "@/lib/supabase";

export async function createSupabaseServerClient() {
  return supabase;
}
