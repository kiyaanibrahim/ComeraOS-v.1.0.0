import { categoryForWrite } from "@/lib/retail-category"
import { slugFromName } from "@/lib/businesses"
import { isNameTaken, uniqueBusinessMessage } from "@/lib/unique-name"
import { readCompanyLocale } from "@/lib/business-locale"
import { createClient } from "@/lib/supabase/client"
import type { SalesChannel, SetupData } from "@/components/setup/model"

type Client = ReturnType<typeof createClient>

export async function createSetupBusiness(
  supabase: Client,
  data: SetupData,
  name: string,
  industryId: string,
  retailCategory: string | null = data.company.retailCategory,
) {
  const { data: auth } = await supabase.auth.getUser()
  const user = auth.user
  if (!user) return { message: "Sign in before making changes." }

  let error: { message: string } | null = { message: "That business name already exists." }
  const base = slugFromName(name)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
    const siblings = data.businesses.filter((business) => business.industryId === industryId)
    const positions = siblings.map((business) => business.mapPosition)
    const mapPosition = positions.length === 0 ? 0 : Math.max(...positions) + 1
    const locale = readCompanyLocale(data.company.id)
    const industry = data.industries.find((row) => row.id === industryId)
    const result = await supabase.from("businesses").insert({
      name,
      slug,
      owner_id: user.id,
      company_id: data.company.id,
      industry_id: industryId,
      retail_category: categoryForWrite(retailCategory, industry?.name),
      map_position: mapPosition,
      timezone: locale.timezone,
      currency: locale.currency,
    })
    if (!result.error) return null
    error = { message: uniqueBusinessMessage(result.error) }
    if (result.error.code !== "23505" || isNameTaken(result.error)) break
  }
  return error
}

export async function ensureSetupInventory(
  supabase: Client,
  store: {
    id: string
    businessId: string
    placeId: string | null
    line: string
    isActive: boolean
  },
) {
  const existing = await supabase
    .from("locations")
    .select("id")
    .eq("business_id", store.businessId)
    .eq("parent_store_id", store.id)
    .eq("kind", "warehouse")
    .maybeSingle()
  if (existing.error) return { id: null as string | null, error: existing.error }
  if (existing.data) return { id: existing.data.id, error: null }

  const created = await supabase
    .from("locations")
    .insert({
      business_id: store.businessId,
      place_id: store.placeId,
      name: "Inventory",
      kind: "warehouse",
      address: { line: store.line },
      is_active: store.isActive,
      parent_store_id: store.id,
    })
    .select("id")
    .single()
  if (created.error || !created.data) {
    return { id: null as string | null, error: created.error ?? { message: "Couldn't add the inventory." } }
  }
  return { id: created.data.id, error: null }
}

export async function createSetupStore(
  supabase: Client,
  input: {
    businessId: string
    name: string
    channel: SalesChannel
    placeId?: string | null
    line?: string
  },
) {
  const created = await supabase
    .from("locations")
    .insert({
      business_id: input.businessId,
      place_id: input.placeId ?? null,
      name: input.name,
      kind: "store",
      address: { line: input.line?.trim() ?? "" },
      is_active: true,
      sales_channel: input.channel,
    })
    .select("id, business_id, place_id, address, is_active")
    .single()
  if (created.error || !created.data) {
    return { id: null as string | null, error: created.error ?? { message: "Couldn't add the store." } }
  }

  const address = created.data.address
  const line = address && typeof address === "object" && !Array.isArray(address) && typeof address.line === "string"
    ? address.line
    : ""
  const inventory = await ensureSetupInventory(supabase, {
    id: created.data.id,
    businessId: created.data.business_id,
    placeId: created.data.place_id,
    line,
    isActive: created.data.is_active,
  })
  if (inventory.error) return { id: created.data.id, error: inventory.error }
  return { id: created.data.id, error: null }
}

export async function createSetupRegister(
  supabase: Client,
  store: { id: string; businessId: string; warehouseId: string | null },
  name: string,
) {
  if (!store.warehouseId) return { message: "Add the store’s inventory or link a warehouse first." }
  const result = await supabase.from("registers").insert({
    business_id: store.businessId,
    location_id: store.id,
    warehouse_id: store.warehouseId,
    name,
  })
  return result.error
}
