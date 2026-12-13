import { redirect } from "next/navigation";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function getAllowedAdminEmails() {
  return (process.env.ADMIN_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined) {
  if (!email) {
    return false;
  }

  return getAllowedAdminEmails().includes(email.toLowerCase());
}

export async function getAdminSessionState() {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      user: null,
      authorized: false,
      email: null,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user }, error,
  } = await supabase.auth.getUser();

  return {
    configured: true,
    user: error ? null : user,
    authorized: !error && isAdminEmail(user?.email),
    email: error ? null : user?.email ?? null,
  };
}

export async function requireAdminSession() {
  const sessionState = await getAdminSessionState();

  if (!sessionState.configured) {
    return sessionState;
  }

  if (!sessionState.user) {
    redirect("/panel/login");
  }

  return sessionState;
}

export async function requireAuthorizedAdminSession() {
  const sessionState = await requireAdminSession();

  if (!sessionState.authorized) {
    redirect("/panel/login");
  }

  return sessionState;
}

export async function createAdminDataClient() {
  await requireAuthorizedAdminSession();

  if (isSupabaseAdminConfigured()) {
    return createSupabaseAdminClient();
  }

  return createSupabaseServerClient();
}

export async function createAdminMutationClient() {
  return createAdminDataClient();
}
