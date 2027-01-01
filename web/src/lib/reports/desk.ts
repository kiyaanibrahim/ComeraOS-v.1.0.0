import { loadBusinessRecord } from "@/lib/load-business"
import { parseReportRange, todayInZone, type ReportRange, type ReportSearch } from "@/lib/reports/range"
import { createClient } from "@/lib/supabase/server"

export type ReportsDeskData = {
  businessKey: string
  timezone: string
  today: string
  taxId: string
  range: ReportRange
  places: { id: string; name: string }[]
  categories: { id: string; name: string }[]
  brands: { id: string; name: string }[]
  suppliers: { id: string; name: string }[]
  customers: { id: string; name: string }[]
  users: { id: string; name: string }[]
  changeTypes: string[]
  purchaseStatuses: string[]
}

export async function loadReportsDesk(businessKey: string, search: ReportSearch = {}): Promise<ReportsDeskData | null> {
  const business = await loadBusinessRecord(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const timezone = business.timezone || "Indian/Maldives"
  const range = parseReportRange(search, timezone)

  const [places, categories, brands, suppliers, customers, members, settings, movements, purchaseOrders] = await Promise.all([
    supabase.from("locations").select("id, name").eq("business_id", business.id).eq("is_active", true).order("name"),
    supabase.from("categories").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("brands").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("suppliers").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("customers").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("business_members").select("user_id").eq("business_id", business.id).eq("status", "active"),
    supabase.from("business_settings").select("tax_id").eq("business_id", business.id).maybeSingle(),
    supabase.from("inventory_movements").select("reason").eq("business_id", business.id).limit(500),
    supabase.from("purchase_orders").select("status").eq("business_id", business.id).limit(200),
  ])

  const userIds = [...new Set((members.data ?? []).map((row) => row.user_id))]
  const profiles =
    userIds.length > 0
      ? await supabase.from("profiles_directory").select("id, display_name, email").in("id", userIds)
      : { data: [] as { id: string; display_name: string; email: string | null }[] }

  const changeTypes = [...new Set((movements.data ?? []).map((row) => row.reason).filter(Boolean))].sort()
  const purchaseStatuses = [...new Set((purchaseOrders.data ?? []).map((row) => row.status).filter(Boolean))].sort()

  return {
    businessKey,
    timezone,
    today: todayInZone(timezone),
    taxId: settings.data?.tax_id?.trim() || "",
    range,
    places: places.data ?? [],
    categories: categories.data ?? [],
    brands: brands.data ?? [],
    suppliers: suppliers.data ?? [],
    customers: customers.data ?? [],
    users: (profiles.data ?? [])
      .filter((row): row is typeof row & { id: string } => Boolean(row.id))
      .map((row) => ({
        id: row.id,
        name: row.display_name || row.email || "User",
      })),
    changeTypes,
    purchaseStatuses,
  }
}
