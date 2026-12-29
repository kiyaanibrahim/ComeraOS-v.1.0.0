"use client"

import { useEffect, useState } from "react"

import type { FlowClient } from "@/lib/flow/use-business"

export function useCanManage(supabase: FlowClient, businessId: string | null) {
  const [canManage, setCanManage] = useState(true)

  useEffect(() => {
    if (!businessId) return
    let stopped = false
    void (async () => {
      const user = await supabase.auth.getUser()
      const userId = user.data.user?.id
      if (!userId) return
      const member = await supabase
        .from("business_members")
        .select("role_key")
        .eq("business_id", businessId)
        .eq("user_id", userId)
        .maybeSingle()
      if (stopped) return
      const role = member.data?.role_key
      setCanManage(role !== "staff")
    })()
    return () => {
      stopped = true
    }
  }, [businessId, supabase])

  return canManage
}
