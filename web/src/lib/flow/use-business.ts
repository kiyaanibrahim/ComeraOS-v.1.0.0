"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { User } from "@supabase/supabase-js"

import { useShellBusiness, useShellData } from "@/components/shell/shell-data"
import { createClient } from "@/lib/supabase/client"
import type { Database } from "@/lib/supabase/database.types"

export type BusinessRecord = {
  id: string
  name: string
  slug: string
  currency: string
  timezone: string
  retail_category?: string | null
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function useBusiness(key: string | null) {
  const supabase = useMemo(() => createClient(), [])
  const seeded = useShellBusiness(key)
  const { profile } = useShellData()
  const [user, setUser] = useState<User | null>(
    profile ? ({ id: profile.id, email: profile.email } as User) : null,
  )
  const [business, setBusiness] = useState<BusinessRecord | null>(seeded)
  const [ready, setReady] = useState(Boolean(seeded))
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setError(null)
    if (seeded) {
      setBusiness(seeded)
      if (profile) setUser({ id: profile.id, email: profile.email } as User)
      setReady(true)
      return
    }
    const { data: claims } = await supabase.auth.getClaims()
    const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null
    const email = typeof claims?.claims?.email === "string" ? claims.claims.email : profile?.email ?? ""

    if (!userId) {
      setUser(null)
      setBusiness(null)
      setError("Sign in to open this business.")
      setReady(true)
      return
    }

    setUser({ id: userId, email } as User)

    if (!key) {
      setBusiness(null)
      setReady(true)
      return
    }

    const query = supabase.from("businesses").select("id, name, slug, currency, timezone, retail_category")
    const lookup = uuidPattern.test(key)
      ? await query.eq("id", key).maybeSingle()
      : await query.eq("slug", key).maybeSingle()

    if (lookup.error || !lookup.data) {
      setError(lookup.error?.message ?? "This business isn't available.")
      setBusiness(null)
      setReady(true)
      return
    }

    setBusiness(lookup.data)
    setReady(true)
  }, [key, profile, seeded, supabase])

  useEffect(() => {
    void reload()
  }, [reload])

  return { supabase, user, business: business ?? seeded, ready: ready || Boolean(seeded), error, reload, key }
}

export type FlowClient = ReturnType<typeof useBusiness>["supabase"]
export type FlowDatabase = Database
