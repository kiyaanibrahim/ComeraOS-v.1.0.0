import { loadVisibleBusiness } from "@/lib/load-business"
import { parseAnalyticsRange, type AnalyticsSearch } from "@/lib/analytics-range"
import { createClient } from "@/lib/supabase/server"

export type AnalyticsPlace = { id: string; name: string }

export type AnalyticsContext = {
  businessId: string
  slug: string
  name: string
  currency: string
  timezone: string
  places: AnalyticsPlace[]
  range: ReturnType<typeof parseAnalyticsRange>
}

export async function loadAnalyticsContext(
  businessKey: string,
  search: AnalyticsSearch,
): Promise<AnalyticsContext | null> {
  const business = await loadVisibleBusiness(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const lookup = await supabase
    .from("businesses")
    .select("id, currency, timezone")
    .eq("slug", business.id)
    .maybeSingle()
  if (!lookup.data) return null
  const places = await supabase
    .from("locations")
    .select("id, name")
    .eq("business_id", lookup.data.id)
    .eq("kind", "store")
    .eq("is_active", true)
    .order("name")
  const timezone = lookup.data.timezone || "Indian/Maldives"
  const range = parseAnalyticsRange(search, timezone)
  const known = new Set((places.data ?? []).map((place) => place.id))
  return {
    businessId: lookup.data.id,
    slug: business.id,
    name: business.name,
    currency: lookup.data.currency || "MVR",
    timezone,
    places: places.data ?? [],
    range: {
      ...range,
      location: range.location && known.has(range.location) ? range.location : null,
    },
  }
}

export function analyticsArgs(context: AnalyticsContext) {
  return {
    p_business_id: context.businessId,
    p_from: context.range.from,
    p_to: context.range.to,
    ...(context.range.location ? { p_location_id: context.range.location } : {}),
  }
}
