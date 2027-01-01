import { presentBusiness, type Business } from "@/lib/businesses"
import type { BusinessRecord } from "@/lib/flow/use-business"
import { createClient } from "@/lib/supabase/server"

export type ShellProfile = {
  id: string
  displayName: string
  email: string
}

export type ShellShortcut = {
  label: string
  path: string
}

export type BusinessShellData = {
  record: BusinessRecord
  capabilities: string[]
  shortcuts: ShellShortcut[]
  shortcutsCustomized: boolean
}

export type OsShellData = {
  userId: string | null
  phone: string | null
  profile: ShellProfile | null
  businesses: Business[]
}

export async function loadOsShell(): Promise<OsShellData> {
  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : ""
  const [profileResult, businessResult] = await Promise.all([
    userId
      ? supabase.from("profiles_directory").select("display_name, email, phone").eq("id", userId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("businesses").select("name, slug, company_id, retail_category, companies(name)").order("name"),
  ])
  const businesses = (businessResult.data ?? []).map((row) => {
    const company = Array.isArray(row.companies) ? row.companies[0] : row.companies
    return {
      ...presentBusiness(row),
      companyId: row.company_id,
      company: company?.name ?? "",
    }
  })
  return {
    userId,
    phone: profileResult.data?.phone ?? null,
    profile: userId
      ? {
          id: userId,
          displayName: profileResult.data?.display_name?.trim() || "",
          email: profileResult.data?.email || email,
        }
      : null,
    businesses,
  }
}

export async function loadBusinessShell(businessKey: string): Promise<BusinessShellData | null> {
  const supabase = await createClient()
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const query = supabase.from("businesses").select("id, name, slug, currency, timezone, retail_category")
  const lookup = uuidPattern.test(businessKey)
    ? await query.eq("id", businessKey).maybeSingle()
    : await query.eq("slug", businessKey).maybeSingle()
  if (lookup.error || !lookup.data) return null
  const [caps, shortcuts] = await Promise.all([
    supabase.from("business_capabilities").select("capability_key, enabled").eq("business_id", lookup.data.id),
    supabase.from("nav_shortcuts").select("label, path, position").eq("business_id", lookup.data.id).order("position"),
  ])
  const rows = shortcuts.data ?? []
  return {
    record: lookup.data,
    capabilities: (caps.data ?? []).filter((row) => row.enabled).map((row) => row.capability_key),
    shortcuts: rows.filter((row) => row.path).map((row) => ({ label: row.label, path: row.path })),
    shortcutsCustomized: rows.length > 0,
  }
}
