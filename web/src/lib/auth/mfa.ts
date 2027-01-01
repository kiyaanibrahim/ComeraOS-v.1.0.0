import type { SupabaseClient } from "@supabase/supabase-js"

import { landingPath } from "@/lib/auth/landing"

export async function needsMfaChallenge(supabase: SupabaseClient) {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error || !data) return false
  return data.nextLevel === "aal2" && data.currentLevel !== "aal2"
}

export async function deskAfterAuth(supabase: SupabaseClient) {
  const desk = await landingPath(supabase)
  return (await needsMfaChallenge(supabase)) ? mfaChallengePath(desk) : desk
}

export function safeInternalPath(value: string | null | undefined, fallback = "/app") {
  if (!value) return fallback
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback
}

export function mfaChallengePath(next?: string | null) {
  const destination = safeInternalPath(next)
  return `/login/mfa?next=${encodeURIComponent(destination)}`
}
