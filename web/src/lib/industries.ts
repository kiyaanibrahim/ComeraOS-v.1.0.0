import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/lib/supabase/database.types"

export const retailIndustry = { value: "retail", label: "Retail" } as const

export const cafeIndustry = { label: "Restaurants/Cafe" } as const

export const industryOptions = [retailIndustry]

export function isRetailIndustry(name: string) {
  return name.trim().toLowerCase() === retailIndustry.label.toLowerCase()
}

type Client = SupabaseClient<Database>

export async function ensureRetailIndustry(supabase: Client, organizationId: string) {
  const existing = await supabase
    .from("organization_industries")
    .select("id, name")
    .eq("organization_id", organizationId)
    .order("name")
  if (existing.error) return { id: null as string | null, error: existing.error.message }
  const named = (existing.data ?? []).find((row) => row.name.trim().toLowerCase().includes("retail"))
  if (named) {
    if (named.name !== retailIndustry.label) {
      const renamed = await supabase.from("organization_industries").update({ name: retailIndustry.label }).eq("id", named.id)
      if (renamed.error) return { id: null, error: renamed.error.message }
    }
    return { id: named.id, error: null as string | null }
  }
  const created = await supabase
    .from("organization_industries")
    .insert({ organization_id: organizationId, name: retailIndustry.label })
    .select("id")
    .single()
  if (created.error || !created.data) {
    return { id: null, error: created.error?.message ?? "Couldn't save the retail industry." }
  }
  return { id: created.data.id, error: null }
}

export async function assignRetailIndustry(supabase: Client, organizationId: string) {
  const retail = await ensureRetailIndustry(supabase, organizationId)
  if (!retail.id) return retail
  const businesses = await supabase.from("businesses").select("id, industry_id").eq("organization_id", organizationId)
  if (businesses.error) return { id: retail.id, error: businesses.error.message }
  const ids = (businesses.data ?? []).filter((business) => business.industry_id !== retail.id).map((business) => business.id)
  if (ids.length === 0) return retail
  const assigned = await supabase.from("businesses").update({ industry_id: retail.id }).in("id", ids)
  if (assigned.error) return { id: retail.id, error: assigned.error.message }
  return retail
}
