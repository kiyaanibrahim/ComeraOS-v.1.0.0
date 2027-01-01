import type { AnalyticsSummary } from "@/components/analytics/summary-desk"
import type { InventoryCatalog, PosCatalog, ProductCatalog } from "@/lib/desk-load"
import type { HomeSnapshot } from "@/lib/home-analytics"
import { defaultHomeWidgets } from "@/lib/home-widgets"
import { dayLabel, runningTotals } from "@/lib/home-analytics"
import type { Business } from "@/lib/businesses"
import type { BusinessRecord } from "@/lib/flow/use-business"
import type { BusinessShellData, ShellProfile } from "@/lib/shell-data"

export const previewSlug = "harbor"
export const previewUserId = "11111111-1111-4111-8111-111111111111"
export const previewCompanyId = "12121212-1212-4121-8121-121212121212"
export const previewIndustryId = "13131313-1313-4131-8131-131313131313"
export const previewPlaceId = "14141414-1414-4141-8141-141414141414"
export const previewBusinessId = "22222222-2222-4222-8222-222222222222"
export const previewStoreId = "33333333-3333-4333-8333-333333333331"
export const previewWarehouseId = "33333333-3333-4333-8333-333333333332"
export const previewRegisterId = "44444444-4444-4444-8444-444444444441"
export const previewSessionId = "55555555-5555-4555-8555-555555555551"
export const previewCategoryId = "66666666-6666-4666-8666-666666666661"

const now = "2026-12-30T12:00:00.000Z"
const yesterday = "2026-12-29T15:35:00.000Z"

export const previewRecord: BusinessRecord = {
  id: previewBusinessId,
  name: "Harbor Counter",
  slug: previewSlug,
  currency: "MVR",
  timezone: "Indian/Maldives",
  retail_category: "electronics",
}

export const previewBusiness: Business = {
  id: previewSlug,
  name: "Harbor Counter",
  plan: "Complete",
  sales: 18420,
  openOrders: 2,
  staff: 3,
  billingStatus: "Current",
  company: "Harbor Pvt Ltd",
  retailCategory: "electronics",
}

export const previewProfile: ShellProfile = {
  id: previewUserId,
  displayName: "Aisha",
  email: "desk@harbor.example",
}

export const previewShell: BusinessShellData = {
  record: previewRecord,
  capabilities: ["procurement", "shipments", "analytics", "purchasing", "expenses", "capital", "accounting", "reporting"],
  shortcuts: [
    { label: "POS", path: "pos" },
    { label: "Products", path: "products" },
    { label: "Inventory", path: "inventory" },
  ],
  shortcutsCustomized: true,
}

type ProductSeed = {
  id: string
  sku: string
  name: string
  cost: number
  price: number
  stock: number
}

export const previewProducts: ProductSeed[] = [
  { id: "77777777-7777-4777-8777-777777777701", sku: "A05-4", name: "Galaxy A05 4/128GB", cost: 1662.2, price: 1886.15, stock: 4 },
  { id: "77777777-7777-4777-8777-777777777702", sku: "A05-6", name: "Galaxy A05 6/128GB", cost: 1603.93, price: 1971.88, stock: 3 },
  { id: "77777777-7777-4777-8777-777777777703", sku: "A06-6", name: "Galaxy A06 6/128GB", cost: 1709.03, price: 2057.61, stock: 0 },
  { id: "77777777-7777-4777-8777-777777777704", sku: "A16-4", name: "Galaxy A16 4G 6/128GB", cost: 2631.6, price: 2914.95, stock: 5 },
  { id: "77777777-7777-4777-8777-777777777705", sku: "A16-5", name: "Galaxy A16 5G 8/256GB", cost: 3155.17, price: 3900.89, stock: 2 },
  { id: "77777777-7777-4777-8777-777777777706", sku: "A35-8", name: "Galaxy A35 8/256GB", cost: 5114.76, price: 5229.77, stock: 2 },
  { id: "77777777-7777-4777-8777-777777777707", sku: "M15-6", name: "Galaxy M15 5G 6/128GB", cost: 2521.99, price: 2829.22, stock: 3 },
  { id: "77777777-7777-4777-8777-777777777708", sku: "TAB-A9", name: "Galaxy Tab A9 8/128GB", cost: 2259.65, price: 2497.19, stock: 1 },
]

export const previewLocations = [
  { id: previewStoreId, name: "Harbor Counter", kind: "store", is_active: true, parent_store_id: null, fulfillment_warehouse_id: previewWarehouseId },
  { id: previewWarehouseId, name: "Harbor warehouse", kind: "warehouse", is_active: true, parent_store_id: previewStoreId, fulfillment_warehouse_id: null },
]

export const previewCustomers = [
  {
    id: "88888888-8888-4888-8888-888888888801",
    name: "Walk-in",
    phone: null,
    email: null,
    address: null,
    customer_type: "walk_in",
    credit_limit: 0,
    status: "active",
    notes: null,
    created_at: yesterday,
    updated_at: yesterday,
  },
  {
    id: "88888888-8888-4888-8888-888888888802",
    name: "Mariyam Ali",
    phone: "7771001",
    email: "mariyam@example.com",
    address: "Male'",
    customer_type: "retail",
    credit_limit: 2000,
    status: "active",
    notes: null,
    created_at: yesterday,
    updated_at: yesterday,
  },
  {
    id: "88888888-8888-4888-8888-888888888803",
    name: "Hassan Latheef",
    phone: "7771002",
    email: null,
    address: "Hulhumale",
    customer_type: "retail",
    credit_limit: 0,
    status: "active",
    notes: null,
    created_at: yesterday,
    updated_at: yesterday,
  },
]

function daysBack(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 30 - (count - 1 - index)))
    return date.toISOString().slice(0, 10)
  })
}

export function previewHomeHours() {
  return {
    today: Array.from({ length: 24 }, (_, hour) => (hour === 11 ? 1886.15 : hour === 16 ? 2914.95 : 0)),
    yesterday: Array.from({ length: 24 }, (_, hour) => (hour === 15 ? 2057.61 : 0)),
  }
}

export function previewHomePayload() {
  const snapshot = previewHomeSnapshot()
  const hours = previewHomeHours()
  return {
    currency: snapshot.currency,
    timezone: previewRecord.timezone,
    display_name: previewProfile.displayName,
    widgets: snapshot.widgets,
    places: snapshot.places,
    enabled_keys: snapshot.enabledKeys,
    selected_location: snapshot.selectedLocation,
    has_sales: true,
    days: snapshot.net.days,
    revenue: snapshot.net.revenue,
    counts: snapshot.net.counts,
    today_hours: hours.today,
    yesterday_hours: hours.yesterday,
    weekday_hours: hours.yesterday,
    month_customers: snapshot.month.customers,
    prior_customers: snapshot.month.customersPrior,
    month_units: snapshot.month.units,
    prior_units: snapshot.month.unitsPrior,
    month_refunds: snapshot.month.refunds,
    prior_refunds: snapshot.month.refundsPrior,
    month_voids: snapshot.month.voids,
    prior_voids: snapshot.month.voidsPrior,
    credit: snapshot.today.credit,
    top: snapshot.top,
    stock: snapshot.stock,
    floor: {
      open: snapshot.floor.open,
      closed: snapshot.floor.closed,
      locations: snapshot.floor.locations.map((place) => ({
        id: place.id,
        name: place.name,
        open: place.open,
        register: place.register,
        registerId: place.registerId,
        openedAt: place.open ? "2026-12-30T04:12:00.000Z" : null,
        revenue: place.revenue,
        bills: place.bills,
        yesterday: place.yesterday,
      })),
    },
  }
}

export function previewHomeSnapshot(): HomeSnapshot {
  const days = daysBack(30)
  const revenue = days.map((_, index) => (index === 28 ? 2057.61 : index > 22 ? 840 + index * 18 : 0))
  const counts = days.map((_, index) => (revenue[index]! > 0 ? 1 : 0) as number)
  const { today: todayHours, yesterday: yesterdayHours } = previewHomeHours()
  return {
    greeting: "Good evening, Aisha",
    dateLine: "Wednesday 30 December",
    currency: "MVR",
    base: `/preview/${previewSlug}`,
    businessId: previewBusinessId,
    widgets: defaultHomeWidgets,
    layoutSaved: true,
    analyticsHref: `/preview/${previewSlug}/analytics`,
    places: previewLocations.map((place) => ({ id: place.id, name: place.name })),
    selectedLocation: null,
    net: {
      days,
      labels: days.map(dayLabel),
      revenue,
      counts,
      totalRevenue: revenue.reduce((sum, value) => sum + value, 0),
      totalCount: counts.reduce((sum, value) => sum + value, 0),
      todayRevenue: 4801.1,
      todayCount: 2,
      todayLabel: dayLabel("2026-12-30"),
    },
    today: {
      soFar: 4801.1,
      yesterdayNow: 2057.61,
      weekdayNow: 1640,
      yesterdayFull: 2057.61,
      credit: 0,
      bills: 2,
      nowHour: 18,
      weekdayName: "Wednesday",
      todayRunning: runningTotals(todayHours, 18),
      yesterdayRunning: runningTotals(yesterdayHours, null).map((value) => value ?? 0),
      weekdayRunning: runningTotals(yesterdayHours, null).map((value) => value ?? 0),
    },
    month: {
      label: "December 2026",
      customers: 12,
      customersPrior: 9,
      units: 18,
      unitsPrior: 11,
      refunds: 0,
      refundsPrior: 0,
      voids: 0,
      voidsPrior: 0,
    },
    top: previewProducts.slice(0, 4).map((product, index) => ({
      name: product.name,
      revenue: product.price * (index === 0 ? 3 : 1),
      sold: index === 0 ? 3 : 1,
      trend: days.map((_, day) => (day > 24 ? (index + 1) * 200 : 0)),
    })),
    stock: { low: 1, inTransit: 1, ready: 0, drafts: 1 },
    floor: {
      open: 1,
      closed: 1,
      locations: [
        {
          id: previewStoreId,
          name: "Harbor Counter",
          open: true,
          register: "Front register",
          registerId: previewRegisterId,
          since: "9:12 am",
          openHours: 9,
          revenue: 4801.1,
          bills: 2,
          yesterday: 2057.61,
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          name: "Harbor annex",
          open: false,
          register: "Annex register",
          registerId: null,
          since: null,
          openHours: null,
          revenue: 0,
          bills: 0,
          yesterday: 0,
        },
      ],
    },
    enabledKeys: previewShell.capabilities,
  }
}

export function previewProductCatalog(): ProductCatalog {
  return {
    rows: previewProducts.map((product, index) => ({
      id: product.id,
      sku: product.sku,
      barcode: `89000000000${index}`,
      name: product.name,
      description: null,
      price: product.price,
      cost: product.cost,
      weight_grams: null,
      supplier_sku: null,
      pack_size: null,
      track_inventory: true,
      is_visible: true,
      sort_order: index,
      status: "active",
      product_type: "standard",
      parent_id: null,
      brand_id: null,
      category_id: previewCategoryId,
      unit: "pcs",
      tax_mode: "exclusive",
      tax_rate: 0,
      variant_key: null,
    })),
    brands: [],
    categories: [{ id: previewCategoryId, name: "Phones", parent_id: null, tracks_imei: false }],
    imagePaths: [],
    places: previewLocations,
    balances: previewProducts.flatMap((product) => [
      { product_id: product.id, location_id: previewStoreId, quantity: product.stock },
      { product_id: product.id, location_id: previewWarehouseId, quantity: product.stock },
    ]),
  }
}

export function previewInventoryCatalog(): InventoryCatalog {
  return {
    balances: previewProducts.flatMap((product) => [
      { product_id: product.id, location_id: previewStoreId, quantity: product.stock, updated_at: yesterday },
      { product_id: product.id, location_id: previewWarehouseId, quantity: Math.max(product.stock, 1), updated_at: yesterday },
    ]),
    sales: [{ product_id: previewProducts[2]!.id, quantity: 1 }],
    movements: [
      {
        id: "99999999-9999-4999-8999-999999999901",
        product_id: previewProducts[2]!.id,
        location_id: previewStoreId,
        quantity: -1,
        reason: "pos_sale",
        reference: "ORD-0001",
        created_at: yesterday,
      },
      {
        id: "99999999-9999-4999-8999-999999999902",
        product_id: previewProducts[0]!.id,
        location_id: previewWarehouseId,
        quantity: 4,
        reason: "procurement_receipt",
        reference: "SHP-0001",
        created_at: yesterday,
      },
    ],
    products: previewProducts.map((product) => ({
      id: product.id,
      sku: product.sku,
      barcode: null,
      name: product.name,
      cost: product.cost,
      price: product.price,
      product_type: "standard",
      reorder_level: 1,
      track_imei: false,
    })),
    locations: previewLocations.map((place) => ({
      id: place.id,
      name: place.name,
      kind: place.kind,
      parent_store_id: place.parent_store_id,
    })),
    imagePaths: [],
    imeis: [],
  }
}

export function previewPosCatalog(): PosCatalog {
  return {
    products: previewProducts.map((product) => ({
      id: product.id,
      sku: product.sku,
      barcode: null,
      name: product.name,
      price: product.price,
      status: "active",
      category_id: previewCategoryId,
      product_type: "standard",
      parent_id: null,
      tax_mode: "exclusive",
      tax_rate: 0,
      track_imei: false,
      track_expiry: false,
    })),
    categories: [{ id: previewCategoryId, name: "Phones" }],
    imeis: [],
    batches: [],
    balances: previewProducts.map((product) => ({
      product_id: product.id,
      location_id: previewStoreId,
      quantity: product.stock,
    })),
    locations: previewLocations.map((place) => ({
      id: place.id,
      name: place.name,
      kind: place.kind,
      parent_store_id: place.parent_store_id,
    })),
    registers: [
      {
        id: previewRegisterId,
        name: "Front register",
        location_id: previewStoreId,
        warehouse_id: previewStoreId,
        status: "active",
      },
    ],
    customers: previewCustomers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      customer_type: customer.customer_type,
      credit_limit: customer.credit_limit,
      status: customer.status,
    })),
    bundles: [],
    blocked: [],
    settings: {
      tax_rate: 0,
      sell_below_zero: false,
      accept_cash: true,
      accept_card: true,
      accept_bank_transfer: true,
      credit_enabled: true,
      default_credit_limit: 0,
      max_credit_limit: 5000,
    },
  }
}

export function previewAnalyticsSummary(): { summary: AnalyticsSummary; daily: { day: string; revenue: number; sales: number; cost: number; profit: number; tax: number; discount: number; tickets: number }[] } {
  const days = daysBack(30)
  const daily = days.map((day, index) => {
    const revenue = index === 28 ? 2057.61 : index === 29 ? 4801.1 : index > 22 ? 640 : 0
    const cost = revenue * 0.82
    return {
      day,
      revenue,
      sales: revenue,
      cost,
      profit: revenue - cost,
      tax: 0,
      discount: 0,
      tickets: revenue > 0 ? 1 : 0,
    }
  })
  const revenue = daily.reduce((sum, row) => sum + row.revenue, 0)
  const cost = daily.reduce((sum, row) => sum + row.cost, 0)
  const tickets = daily.reduce((sum, row) => sum + row.tickets, 0)
  return {
    summary: {
      revenue,
      prior_revenue: revenue * 0.7,
      cost,
      prior_cost: cost * 0.7,
      profit: revenue - cost,
      prior_profit: (revenue - cost) * 0.7,
      discount: 0,
      prior_discount: 0,
      tax: 0,
      prior_tax: 0,
      sales: revenue,
      prior_sales: revenue * 0.7,
      tickets,
      prior_tickets: Math.max(1, tickets - 2),
      refund_bills: 0,
      prior_refund_bills: 0,
      refund_amount: 0,
      prior_refund_amount: 0,
      void_bills: 0,
      prior_void_bills: 0,
      avg_ticket: tickets ? revenue / tickets : 0,
      prior_avg_ticket: 1800,
      avg_daily_sales: revenue / 30,
      prior_avg_daily_sales: (revenue * 0.7) / 30,
    },
    daily,
  }
}

export const previewTables: Record<string, Record<string, unknown>[]> = {
  businesses: [
    {
      ...previewRecord,
      company_id: previewCompanyId,
      industry_id: previewIndustryId,
      map_position: 0,
    },
  ],
  business_members: [{ business_id: previewBusinessId, user_id: previewUserId, role_key: "owner", status: "active" }],
  business_capabilities: previewShell.capabilities.map((capability_key) => ({
    business_id: previewBusinessId,
    capability_key,
    enabled: true,
  })),
  business_settings: [
    {
      business_id: previewBusinessId,
      tax_rate: 0,
      sell_below_zero: false,
      accept_cash: true,
      accept_card: true,
      accept_bank_transfer: true,
      credit_enabled: true,
      default_credit_limit: 0,
      max_credit_limit: 5000,
    },
  ],
  products: previewProductCatalog().rows.map((row) => ({
    ...row,
    business_id: previewBusinessId,
    reorder_level: 1,
    track_imei: false,
  })),
  categories: [{ id: previewCategoryId, business_id: previewBusinessId, name: "Phones", parent_id: null, tracks_imei: false }],
  brands: [],
  locations: previewLocations.map((place) => ({
    ...place,
    business_id: previewBusinessId,
    place_id: previewPlaceId,
    address: "Male'",
    sales_channel: place.kind === "store" ? "both" : null,
    stock_warehouse_id: place.kind === "store" ? previewWarehouseId : null,
  })),
  inventory_balances: previewInventoryCatalog().balances.map((row) => ({ ...row, business_id: previewBusinessId })),
  inventory_movements: previewInventoryCatalog().movements.map((row) => ({ ...row, business_id: previewBusinessId })),
  product_images: [],
  product_imeis: [],
  product_locations: [],
  bundle_components: [],
  batches: [],
  registers: [
    {
      id: previewRegisterId,
      business_id: previewBusinessId,
      name: "Front register",
      location_id: previewStoreId,
      warehouse_id: previewStoreId,
      status: "active",
    },
  ],
  register_sessions: [
    {
      id: previewSessionId,
      business_id: previewBusinessId,
      register_id: previewRegisterId,
      opening_cash: 500,
      opened_at: "2026-12-30T04:12:00.000Z",
      opened_by: previewUserId,
      status: "open",
    },
  ],
  customers: previewCustomers.map((customer) => ({ ...customer, business_id: previewBusinessId })),
  orders: [
    {
      id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      business_id: previewBusinessId,
      number: "ORD-0002",
      status: "completed",
      source: "pos",
      total: 1886.15,
      tax: 0,
      customer_id: previewCustomers[1]!.id,
      location_id: previewStoreId,
      created_at: "2026-12-30T06:20:00.000Z",
    },
    {
      id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      business_id: previewBusinessId,
      number: "ORD-0001",
      status: "completed",
      source: "pos",
      total: 2057.61,
      tax: 0,
      customer_id: null,
      location_id: previewStoreId,
      created_at: yesterday,
    },
  ],
  order_lines: [
    {
      id: "bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      business_id: previewBusinessId,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      product_id: previewProducts[2]!.id,
      quantity: 1,
      orders: { status: "completed", created_at: yesterday },
    },
    {
      id: "bbbbbbb1-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      business_id: previewBusinessId,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      product_id: previewProducts[0]!.id,
      quantity: 1,
      orders: { status: "completed", created_at: "2026-12-30T06:20:00.000Z" },
    },
  ],
  bills: [
    {
      id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc1",
      business_id: previewBusinessId,
      number: "INV-0002",
      customer_id: previewCustomers[1]!.id,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      status: "paid",
      subtotal: 1886.15,
      discount: 0,
      tax: 0,
      total: 1886.15,
      created_at: "2026-12-30T06:20:00.000Z",
      issued_at: "2026-12-30T06:20:00.000Z",
      updated_at: "2026-12-30T06:20:00.000Z",
    },
    {
      id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc2",
      business_id: previewBusinessId,
      number: "INV-0001",
      customer_id: null,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      status: "paid",
      subtotal: 2057.61,
      discount: 0,
      tax: 0,
      total: 2057.61,
      created_at: yesterday,
      issued_at: yesterday,
      updated_at: yesterday,
    },
  ],
  bill_lines: [
    {
      id: "ddddddd1-dddd-4ddd-8ddd-ddddddddddd1",
      business_id: previewBusinessId,
      bill_id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc2",
      description: previewProducts[2]!.name,
      quantity: 1,
      unit_price: 2057.61,
      line_total: 2057.61,
    },
    {
      id: "ddddddd1-dddd-4ddd-8ddd-ddddddddddd2",
      business_id: previewBusinessId,
      bill_id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc1",
      description: previewProducts[0]!.name,
      quantity: 1,
      unit_price: 1886.15,
      line_total: 1886.15,
    },
  ],
  payments: [
    {
      id: "eeeeeee1-eeee-4eee-8eee-eeeeeeeeeee1",
      business_id: previewBusinessId,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      bill_id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc1",
      amount: 1886.15,
      status: "succeeded",
      method: "card",
      created_at: "2026-12-30T06:20:00.000Z",
    },
    {
      id: "eeeeeee1-eeee-4eee-8eee-eeeeeeeeeee2",
      business_id: previewBusinessId,
      order_id: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      bill_id: "ccccccc1-cccc-4ccc-8ccc-ccccccccccc2",
      amount: 2057.61,
      status: "succeeded",
      method: "cash",
      created_at: yesterday,
    },
  ],
  shipments: [
    {
      id: "fffffff1-ffff-4fff-8fff-fffffffffff1",
      business_id: previewBusinessId,
      reference: "SHP-0002",
      name: "December replenishment",
      direction: "inbound",
      status: "in_transit",
      stage: "handed_to_freight",
      location_id: previewWarehouseId,
      supplier_id: "99999999-9999-4999-8999-999999999901",
      carrier: "Air freight",
      tracking_number: "HB-20441",
      allocation_method: "value",
      merchandise_total: 12640.4,
      created_at: now,
      updated_at: now,
    },
    {
      id: "fffffff1-ffff-4fff-8fff-fffffffffff2",
      business_id: previewBusinessId,
      reference: "SHP-0001",
      name: "Opening stock",
      direction: "inbound",
      status: "received",
      stage: "received",
      location_id: previewWarehouseId,
      supplier_id: "99999999-9999-4999-8999-999999999901",
      carrier: "Air freight",
      tracking_number: "HB-19802",
      allocation_method: "value",
      merchandise_total: 25010.18,
      created_at: yesterday,
      updated_at: yesterday,
    },
  ],
  shipment_lines: [
    {
      id: "fffffff2-ffff-4fff-8fff-fffffffffff1",
      shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff1",
      product_id: "77777777-7777-4777-8777-777777777704",
      sku: "A16-4",
      name: "Galaxy A16 4G 6/128GB",
      quantity: 6,
      quantity_received: 0,
      unit_cost: 2106.73,
      sell_price: 2914.95,
      unit_weight_grams: 200,
      unit_landing_cost: 2556.73,
    },
    {
      id: "fffffff2-ffff-4fff-8fff-fffffffffff2",
      shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff2",
      product_id: "77777777-7777-4777-8777-777777777703",
      sku: "A06-6",
      name: "Galaxy A06 6/128GB",
      quantity: 9,
      quantity_received: 9,
      unit_cost: 2778.91,
      sell_price: 2057.61,
      unit_weight_grams: 190,
      unit_landing_cost: 3145.58,
    },
  ],
  shipment_charges: [
    { shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff1", amount: 1800, recoverable: false, cost_group: "freight" },
    { shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff1", amount: 900, recoverable: false, cost_group: "clearance" },
    { shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff2", amount: 2200, recoverable: false, cost_group: "freight" },
    { shipment_id: "fffffff1-ffff-4fff-8fff-fffffffffff2", amount: 1100, recoverable: false, cost_group: "clearance" },
  ],
  stock_holds: [],
  sale_returns: [],
  nav_shortcuts: previewShell.shortcuts.map((shortcut, position) => ({
    business_id: previewBusinessId,
    label: shortcut.label,
    path: shortcut.path,
    position,
  })),
  profiles: [{ id: previewUserId, display_name: "Aisha", email: "desk@harbor.example" }],
  profiles_directory: [{ id: previewUserId, display_name: "Aisha", email: "desk@harbor.example" }],
  suppliers: [
    {
      id: "99999999-9999-4999-8999-999999999901",
      business_id: previewBusinessId,
      name: "Male wholesale",
      phone: "7772000",
      email: "buy@harbor.example",
    },
  ],
  purchase_orders: [],
  quotations: [],
  quotation_lines: [],
  print_templates: [],
  revenues: [],
  expenses: [],
  expense_schedules: [],
  expense_payments: [],
  home_layouts: [],
  subscriptions: [],
  companies: [
    {
      id: previewCompanyId,
      name: "Harbor Pvt Ltd",
      kind: "company",
      owner_id: previewUserId,
      retail_category: "electronics",
    },
  ],
  company_industries: [{ id: previewIndustryId, company_id: previewCompanyId, name: "Retail" }],
  company_employees: [
    {
      id: "15151515-1515-4151-8151-151515151511",
      company_id: previewCompanyId,
      display_name: "Aisha Rasheed",
      email: "desk@harbor.example",
      phone: "7771000",
      job_title: "Owner",
      reports_to_id: null,
    },
    {
      id: "15151515-1515-4151-8151-151515151512",
      company_id: previewCompanyId,
      display_name: "Hassan Latheef",
      email: "hassan@harbor.example",
      phone: "7771002",
      job_title: "Cashier",
      reports_to_id: "15151515-1515-4151-8151-151515151511",
    },
    {
      id: "15151515-1515-4151-8151-151515151513",
      company_id: previewCompanyId,
      display_name: "Mariyam Ali",
      email: "mariyam@harbor.example",
      phone: "7771001",
      job_title: "Store lead",
      reports_to_id: "15151515-1515-4151-8151-151515151511",
    },
  ],
  places: [{ id: previewPlaceId, business_id: previewBusinessId, name: "Harbor Counter", address: "Male'" }],
  employee_store_assignments: [
    { employee_id: "15151515-1515-4151-8151-151515151512", location_id: previewStoreId },
    { employee_id: "15151515-1515-4151-8151-151515151513", location_id: previewStoreId },
  ],
  employee_company_assignments: [{ employee_id: "15151515-1515-4151-8151-151515151511", company_id: previewCompanyId }],
  employee_business_assignments: [
    { employee_id: "15151515-1515-4151-8151-151515151512", business_id: previewBusinessId },
    { employee_id: "15151515-1515-4151-8151-151515151513", business_id: previewBusinessId },
  ],
  employee_register_assignments: [{ employee_id: "15151515-1515-4151-8151-151515151512", register_id: previewRegisterId }],
}
