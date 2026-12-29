export const generalRetailCategory = { value: "retail", label: "General" } as const

export const electronicsRetailCategory = { value: "electronics", label: "Electronics" } as const

export const foodBeverageRetailCategory = { value: "food_beverage", label: "Food and beverage" } as const

export const retailCategoryOptions = [generalRetailCategory, electronicsRetailCategory, foodBeverageRetailCategory]

export type RetailCategory = (typeof retailCategoryOptions)[number]["value"]

export type CategoryCapabilities = {
  imei: boolean
  expiry: boolean
  batches: boolean
  weight: boolean
  packSize: boolean
  flavourWeightPresets: boolean
}

export type CategoryTrack = {
  id: string
  name: string
  parent_id?: string | null
  tracks_imei?: boolean
}

const noCapabilities: CategoryCapabilities = {
  imei: false,
  expiry: false,
  batches: false,
  weight: false,
  packSize: false,
  flavourWeightPresets: false,
}

const retailCapabilities: Record<RetailCategory, CategoryCapabilities> = {
  retail: noCapabilities,
  electronics: { ...noCapabilities, imei: true },
  food_beverage: {
    imei: false,
    expiry: true,
    batches: true,
    weight: true,
    packSize: true,
    flavourWeightPresets: true,
  },
}

export function capabilitiesFor(
  category: string | null | undefined,
  industryName?: string | null,
): CategoryCapabilities {
  if (industryName && industryName.trim().toLowerCase() !== "retail") return noCapabilities
  if (category === "electronics" || category === "food_beverage" || category === "retail") {
    return retailCapabilities[category]
  }
  return noCapabilities
}

export function asRetailCategory(value: string | null | undefined): RetailCategory {
  return retailCategoryOptions.some((option) => option.value === value)
    ? (value as RetailCategory)
    : generalRetailCategory.value
}

export function categoryForWrite(value: string | null | undefined, industryName?: string | null) {
  if (industryName && industryName.trim().toLowerCase() !== "retail") return null
  return asRetailCategory(value)
}

export function categoryForBusiness(
  businessId: string | null | undefined,
  listed: { id: string; retailCategory?: string | null }[],
  record?: { slug?: string; id?: string; retail_category?: string | null } | null,
) {
  if (businessId) {
    const listedBusiness = listed.find((item) => item.id === businessId)
    if (listedBusiness) return listedBusiness.retailCategory ?? null
  }
  if (record && (!businessId || record.slug === businessId || record.id === businessId)) {
    return record.retail_category ?? null
  }
  return null
}

export function retailCategoryLabel(value: string | null | undefined) {
  if (!value) return ""
  return retailCategoryOptions.find((option) => option.value === value)?.label ?? ""
}

export function categoryTracksImei(categoryId: string | null | undefined, categories: CategoryTrack[]) {
  if (!categoryId) return false
  const category = categories.find((row) => row.id === categoryId)
  if (!category) return false
  if (category.tracks_imei) return true
  if (!category.parent_id) return false
  return Boolean(categories.find((row) => row.id === category.parent_id)?.tracks_imei)
}
