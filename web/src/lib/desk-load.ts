import { loadBusinessRecord } from "@/lib/load-business"
import { createClient } from "@/lib/supabase/server"

export type ProductCatalog = {
  rows: {
    id: string
    sku: string
    barcode: string | null
    name: string
    description: string | null
    price: number
    cost: number
    weight_grams: number | null
    supplier_sku: string | null
    pack_size: string | null
    track_inventory: boolean
    is_visible: boolean
    sort_order: number
    status: string
    product_type: string
    parent_id: string | null
    brand_id: string | null
    category_id: string | null
    unit: string
    tax_mode: string
    tax_rate: number | null
    variant_key: string | null
  }[]
  brands: { id: string; name: string }[]
  categories: { id: string; name: string }[]
  imagePaths: { product_id: string; path: string; is_primary: boolean; sort_order: number }[]
  places: { id: string; name: string; kind: string; is_active: boolean; parent_store_id: string | null; fulfillment_warehouse_id: string | null }[]
  balances: { product_id: string; location_id: string; quantity: number }[]
}

export type InventoryCatalog = {
  balances: { product_id: string; location_id: string; quantity: number }[]
  movements: {
    id: string
    product_id: string
    location_id: string
    quantity: number
    reason: string
    reference: string | null
    created_at: string
  }[]
  products: {
    id: string
    sku: string
    name: string
    cost: number
    price: number
    product_type: string
    reorder_level: number
  }[]
  locations: { id: string; name: string; kind: string }[]
  imagePaths: { product_id: string; path: string; is_primary: boolean; sort_order: number }[]
}

export type PosCatalog = {
  products: {
    id: string
    sku: string
    barcode: string | null
    name: string
    price: number
    status: string
    category_id: string | null
    product_type: string
    parent_id: string | null
    tax_mode: string
    tax_rate: number | null
  }[]
  categories: { id: string; name: string }[]
  balances: { product_id: string; location_id: string; quantity: number }[]
  locations: { id: string; name: string; kind: string; parent_store_id?: string | null }[]
  registers: { id: string; name: string; location_id: string; warehouse_id: string; status: string }[]
  customers: {
    id: string
    name: string
    phone: string | null
    email: string | null
    address: string | null
    customer_type: string
    credit_limit: number
    status: string
  }[]
  bundles: { bundle_id: string; component_id: string; quantity: number }[]
  blocked: { product_id: string; location_id: string }[]
  settings: {
    tax_rate: number
    sell_below_zero: boolean
    accept_cash: boolean
    accept_card: boolean
    accept_bank_transfer: boolean
    credit_enabled: boolean
    default_credit_limit: number
    max_credit_limit: number
  } | null
}

export async function loadProductCatalog(businessKey: string): Promise<ProductCatalog | null> {
  const business = await loadBusinessRecord(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const [productRes, brandRes, categoryRes, imageRes, locationRes, balanceRes] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, sku, barcode, name, description, price, cost, weight_grams, supplier_sku, pack_size, track_inventory, is_visible, sort_order, status, product_type, parent_id, brand_id, category_id, unit, tax_mode, tax_rate, variant_key",
      )
      .eq("business_id", business.id)
      .order("sort_order")
      .order("name"),
    supabase.from("brands").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("categories").select("id, name").eq("business_id", business.id).order("name"),
    supabase.from("product_images").select("product_id, path, is_primary, sort_order").eq("business_id", business.id),
    supabase
      .from("locations")
      .select("id, name, kind, is_active, parent_store_id, fulfillment_warehouse_id")
      .eq("business_id", business.id)
      .order("name"),
    supabase.from("inventory_balances").select("product_id, location_id, quantity").eq("business_id", business.id),
  ])
  return {
    rows: (productRes.data as ProductCatalog["rows"] | null) ?? [],
    brands: brandRes.data ?? [],
    categories: categoryRes.data ?? [],
    imagePaths: imageRes.data ?? [],
    places: locationRes.data ?? [],
    balances: (balanceRes.data ?? []).map((row) => ({
      product_id: row.product_id,
      location_id: row.location_id,
      quantity: Number(row.quantity),
    })),
  }
}

export async function loadInventoryCatalog(businessKey: string): Promise<InventoryCatalog | null> {
  const business = await loadBusinessRecord(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const [balanceRes, movementRes, productRes, locationRes, imageRes] = await Promise.all([
    supabase.from("inventory_balances").select("product_id, location_id, quantity").eq("business_id", business.id),
    supabase
      .from("inventory_movements")
      .select("id, product_id, location_id, quantity, reason, reference, created_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("products")
      .select("id, sku, name, cost, price, product_type, reorder_level")
      .eq("business_id", business.id)
      .in("product_type", ["standard", "variant"]),
    supabase.from("locations").select("id, name, kind").eq("business_id", business.id).order("name"),
    supabase.from("product_images").select("product_id, path, is_primary, sort_order").eq("business_id", business.id),
  ])
  return {
    balances: (balanceRes.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })),
    movements: (movementRes.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })),
    products: (productRes.data ?? []).map((row) => ({
      ...row,
      cost: Number(row.cost),
      price: Number(row.price),
      reorder_level: Number(row.reorder_level),
    })),
    locations: locationRes.data ?? [],
    imagePaths: imageRes.data ?? [],
  }
}

export async function loadPosCatalog(businessKey: string): Promise<PosCatalog | null> {
  const business = await loadBusinessRecord(businessKey)
  if (!business) return null
  const supabase = await createClient()
  const [productRes, categoryRes, balanceRes, locationRes, registerRes, customerRes, settingsRes, bundleRes, saleRes] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, sku, barcode, name, price, status, category_id, product_type, parent_id, tax_mode, tax_rate")
        .eq("business_id", business.id)
        .eq("status", "active")
        .order("name"),
      supabase.from("categories").select("id, name").eq("business_id", business.id).order("name"),
      supabase.from("inventory_balances").select("product_id, location_id, quantity").eq("business_id", business.id),
      supabase.from("locations").select("id, name, kind, parent_store_id").eq("business_id", business.id).order("name"),
      supabase
        .from("registers")
        .select("id, name, location_id, warehouse_id, status")
        .eq("business_id", business.id)
        .eq("status", "active")
        .order("name"),
      supabase
        .from("customers")
        .select("id, name, phone, email, address, customer_type, credit_limit, status")
        .eq("business_id", business.id)
        .order("name")
        .limit(1000),
      supabase
        .from("business_settings")
        .select("tax_rate, sell_below_zero, accept_cash, accept_card, accept_bank_transfer, credit_enabled, default_credit_limit, max_credit_limit")
        .eq("business_id", business.id)
        .maybeSingle(),
      supabase.from("bundle_components").select("bundle_id, component_id, quantity").eq("business_id", business.id),
      supabase
        .from("product_locations")
        .select("product_id, location_id, applicable")
        .eq("business_id", business.id)
        .eq("applicable", false),
    ])
  const settings = settingsRes.data
  return {
    products: (productRes.data as PosCatalog["products"] | null) ?? [],
    categories: categoryRes.data ?? [],
    balances: (balanceRes.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })),
    locations: locationRes.data ?? [],
    registers: (registerRes.data ?? []).filter(
      (row): row is PosCatalog["registers"][number] => Boolean(row.location_id && row.warehouse_id),
    ),
    customers: (customerRes.data ?? []).map((row) => ({ ...row, credit_limit: Number(row.credit_limit) })),
    bundles: (bundleRes.data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) })),
    blocked: (saleRes.data ?? []).map((row) => ({ product_id: row.product_id, location_id: row.location_id })),
    settings: settings
      ? {
          tax_rate: Number(settings.tax_rate ?? 0),
          sell_below_zero: Boolean(settings.sell_below_zero),
          accept_cash: settings.accept_cash !== false,
          accept_card: settings.accept_card !== false,
          accept_bank_transfer: settings.accept_bank_transfer !== false,
          credit_enabled: settings.credit_enabled !== false,
          default_credit_limit: Number(settings.default_credit_limit ?? 0),
          max_credit_limit: Number(settings.max_credit_limit ?? 0),
        }
      : null,
  }
}
