import type { SupabaseClient } from "@supabase/supabase-js"

type Membership = {
  role_key: string
  businesses: { name: string; slug: string } | { name: string; slug: string }[] | null
}

function businessOf(row: Membership) {
  const business = Array.isArray(row.businesses) ? row.businesses[0] : row.businesses
  if (!business?.name || !business.slug) return null
  return business
}

export async function landingPath(supabase: SupabaseClient): Promise<string> {
  const { data } = await supabase.auth.getUser()
  const userId = data.user?.id
  if (!userId) return "/app"

  const [owned, members] = await Promise.all([
    supabase.from("organizations").select("id").eq("owner_id", userId).limit(1),
    supabase
      .from("business_members")
      .select("role_key, businesses(name, slug)")
      .eq("user_id", userId)
      .eq("status", "active"),
  ])

  const rows = (members.data ?? []) as Membership[]
  const elevated = (owned.data?.length ?? 0) > 0 || rows.some((row) => row.role_key !== "staff")
  if (elevated) return "/app"

  const floor = rows
    .filter((row) => row.role_key === "staff")
    .map(businessOf)
    .filter((business) => business != null)
    .sort((a, b) => a.name.localeCompare(b.name))[0]

  return floor ? `/app/${floor.slug}` : "/app"
}
