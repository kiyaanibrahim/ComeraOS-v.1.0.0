import { connection } from "next/server"

import { landingPath } from "@/lib/auth/landing"
import { createClient } from "@/lib/supabase/server"

export async function currentDeskPath() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null
  await connection()
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) return null
  return landingPath(supabase)
}
