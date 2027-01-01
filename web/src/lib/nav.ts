import { deskPathname } from "@/lib/desk-path"
import { capabilitiesFor } from "@/lib/retail-category"
import type { ShellLayer } from "@/lib/shell"

export type NavItem = {
  label: string
  href: string
}

export type NavSection = {
  title: string
  items: NavItem[]
  drill?: boolean
  keywords?: string[]
}

export type NavModule = {
  id: string
  title: string
  backHref: string
  items: NavItem[]
}

export function coreNav(businessId: string, retailCategory?: string | null): NavSection[] {
  const base = `/app/${businessId}`
  return [
    {
      title: "Home",
      items: [{ label: "Overview", href: base }],
    },
    ...businessModules(businessId, retailCategory).map((module) => ({
      title: module.title,
      drill: module.drill !== false,
      keywords: module.keywords,
      items: module.items,
    })),
  ]
}

export function settingsItems(businessId: string): NavItem[] {
  const base = `/app/${businessId}/settings`
  return [
    { label: "Overview", href: base },
    { label: "Business config", href: `${base}/settings` },
    { label: "Taxes", href: `${base}/taxes` },
    { label: "Duty rates", href: `${base}/duty` },
    { label: "Credit", href: `${base}/credit` },
    { label: "Locations", href: `${base}/locations` },
    { label: "Registers", href: `${base}/registers` },
    { label: "Print templates", href: `${base}/print-templates` },
    { label: "Staff", href: `${base}/staff` },
    { label: "Payment & billing", href: `${base}/billing` },
  ]
}

export const adminNav: NavSection[] = [
  {
    title: "Admin",
    items: [
      { label: "Overview", href: "/app/admin" },
      { label: "Features", href: "/app/admin/capabilities" },
      { label: "Enabled features", href: "/app/admin/capabilities/list" },
      { label: "Plans", href: "/app/admin/catalogue" },
      { label: "POS registers", href: "/app/admin/register" },
      { label: "POS sessions", href: "/app/admin/register-sessions" },
      { label: "Health", href: "/app/admin/health" },
      { label: "Audit", href: "/app/admin/integrity" },
      { label: "Users", href: "/app/admin/userbase" },
    ],
  },
]

export const accountNav: NavSection[] = [
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/app/account" },
      { label: "Account", href: "/app/account/settings" },
    ],
  },
]

export function navForShell(shell: {
  layer: ShellLayer
  businessId: string | null
  retailCategory?: string | null
}): NavSection[] {
  if (shell.layer === "home" && shell.businessId) return coreNav(shell.businessId, shell.retailCategory)
  if (shell.layer === "admin") return adminNav
  if (shell.layer === "account") return accountNav
  return []
}

function pathOnly(value: string) {
  return (value.split("?")[0] ?? value).replace(/\/$/, "") || "/"
}

export function isNavActive(pathname: string, href: string, hrefs: string[]) {
  const path = pathOnly(deskPathname(pathname))
  const target = pathOnly(deskPathname(href))
  if (path === target) return true
  if (/\/procurement\/new$/.test(path) && /\/procurement\/drafts$/.test(target)) return true
  if (/\/procurement\/new$/.test(path) && /\/procurement$/.test(target)) return false
  if (/^\/app\/[^/]+$/.test(target)) return false
  if (!path.startsWith(`${target}/`)) return false
  return !hrefs.some((other) => {
    const candidate = pathOnly(deskPathname(other))
    if (candidate.length <= target.length) return false
    return path === candidate || path.startsWith(`${candidate}/`)
  })
}

type NavModuleMatch = NavModule & { roots: string[]; keywords: string[]; drill?: boolean; keys?: string[] }

export type ExtensionModule = NavModuleMatch & { keys: string[]; detail: string }

export const EXTENSIONS_CHANGED = "comera-extensions"

function businessModules(businessId: string, retailCategory?: string | null): NavModuleMatch[] {
  const base = `/app/${businessId}`
  const batches = capabilitiesFor(retailCategory).batches
  return [
    {
      id: "pos",
      title: "Point of Sale",
      keywords: ["pos", "point of sale", "quotations", "quotes", "online", "online sales"],
      backHref: base,
      roots: [`${base}/pos`, `${base}/quotes`, `${base}/online`],
      items: [
        { label: "Sell", href: `${base}/pos` },
        { label: "Register", href: `${base}/pos/register` },
        { label: "Register Sessions", href: `${base}/pos/sessions` },
        { label: "Bill History", href: `${base}/pos/bills` },
        { label: "Online sales", href: `${base}/online` },
        { label: "Quotations", href: `${base}/quotes` },
      ],
    },
    {
      id: "customers",
      title: "Customers",
      keywords: ["customers", "crm"],
      drill: false,
      backHref: base,
      roots: [`${base}/crm`],
      items: [{ label: "Customers", href: `${base}/crm` }],
    },
    {
      id: "products",
      title: "Products",
      keywords: ["products", "catalog", "catalogue", "categories"],
      drill: false,
      backHref: base,
      roots: [`${base}/products`, `${base}/catalog`, `${base}/categories`],
      items: [
        { label: "Products", href: `${base}/products` },
        { label: "Categories", href: `${base}/categories` },
      ],
    },
    {
      id: "inventory",
      title: "Inventory",
      keywords: ["inventory", "imei", "suppliers", "counts", "adjustments", "transfers"],
      drill: true,
      backHref: base,
      roots: [`${base}/inventory`, `${base}/batches`],
      items: [
        { label: "Stock", href: `${base}/inventory` },
        { label: "Suppliers", href: `${base}/inventory/suppliers` },
        { label: "Stock counts", href: `${base}/inventory/counts` },
        { label: "Adjustments", href: `${base}/inventory/adjustments` },
        { label: "Transfers", href: `${base}/inventory/transfers` },
        ...(batches ? [{ label: "Batches", href: `${base}/batches` }] : []),
      ],
    },
    {
      id: "marketing",
      title: "Marketing",
      keywords: ["marketing", "storefront", "theme", "cms", "website", "campaigns"],
      drill: true,
      backHref: base,
      roots: [`${base}/marketing`],
      items: [
        { label: "Overview", href: `${base}/marketing` },
        { label: "Your themes", href: `${base}/marketing/themes` },
        { label: "Customize", href: `${base}/marketing/editor` },
        { label: "Pages", href: `${base}/marketing/pages` },
        { label: "Blog posts", href: `${base}/marketing/blog` },
        { label: "Navigation", href: `${base}/marketing/navigation` },
        { label: "Files", href: `${base}/marketing/files` },
        { label: "Analytics", href: `${base}/marketing/analytics` },
        { label: "Campaigns", href: `${base}/marketing/campaigns` },
        { label: "Preferences", href: `${base}/marketing/preferences` },
      ],
    },
    {
      id: "settings",
      title: "Business settings",
      keywords: ["settings", "business", "credit"],
      backHref: base,
      roots: [`${base}/settings`, `${base}/locations`],
      items: settingsItems(businessId),
    },
  ]
}

export function extensionModules(businessId: string): ExtensionModule[] {
  const base = `/app/${businessId}`
  return [
    {
      id: "procurement",
      title: "Procurement",
      detail: "Inbound shipments and draft purchase orders.",
      keys: ["procurement", "shipments"],
      keywords: ["procurement", "shipments", "purchasing"],
      backHref: base,
      roots: [`${base}/procurement`, `${base}/shipments`],
      items: [
        { label: "Shipment Tracker", href: `${base}/procurement` },
        { label: "Draft Orders", href: `${base}/procurement/drafts` },
      ],
    },
    {
      id: "analytics",
      title: "Analytics",
      detail: "Sales, catalog, customers, payments, staff, and stock.",
      keys: ["analytics"],
      keywords: ["analytics", "summary", "products", "brands", "categories", "suppliers", "customers", "inventory", "payments", "staff", "hourly", "locations"],
      backHref: base,
      roots: [`${base}/analytics`],
      items: [
        { label: "Summary", href: `${base}/analytics` },
        { label: "Products", href: `${base}/analytics/products` },
        { label: "Brands", href: `${base}/analytics/brands` },
        { label: "Categories", href: `${base}/analytics/categories` },
        { label: "Suppliers", href: `${base}/analytics/suppliers` },
        { label: "Customers", href: `${base}/analytics/customers` },
        { label: "Inventory", href: `${base}/analytics/inventory` },
        { label: "Payments", href: `${base}/analytics/payments` },
        { label: "Staff", href: `${base}/analytics/staff` },
        { label: "Hourly", href: `${base}/analytics/hourly` },
        { label: "Locations", href: `${base}/analytics/locations` },
      ],
    },
    {
      id: "financials",
      title: "Financials",
      detail: "Revenue, purchasing, expenses, capital, and accounting.",
      keys: ["purchasing", "expenses", "capital", "accounting"],
      keywords: ["financials", "finance", "accounting"],
      backHref: base,
      roots: [`${base}/financials`],
      items: [
        { label: "Revenue", href: `${base}/financials/revenue` },
        { label: "Purchasing", href: `${base}/financials/purchasing` },
        { label: "Expenses", href: `${base}/financials/expenses` },
        { label: "Capital", href: `${base}/financials/capital` },
        { label: "Accounting", href: `${base}/financials/accounting` },
      ],
    },
    {
      id: "reporting",
      title: "Reports",
      detail: "Saved reports for this business.",
      keys: ["reporting"],
      keywords: ["reporting", "reports", "sales", "tax", "mira", "inventory", "transfers", "purchasing", "product", "payments", "employees"],
      drill: false,
      backHref: base,
      roots: [`${base}/reporting`],
      items: [{ label: "Reports", href: `${base}/reporting` }],
    },
  ]
}

export type FloorApp = {
  id: string
  title: string
  href: string
  detail: string
  keys: string[] | null
}

export function floorApps(businessId: string, retailCategory?: string | null): FloorApp[] {
  const base = `/app/${businessId}`
  const core: FloorApp[] = [
    { id: "pos", title: "POS", href: `${base}/pos`, detail: "Sell at the register.", keys: null },
    { id: "customers", title: "Customers", href: `${base}/crm`, detail: "People who buy from this business.", keys: null },
    { id: "products", title: "Products", href: `${base}/products`, detail: "The catalog on this floor.", keys: null },
    {
      id: "inventory",
      title: "Inventory",
      href: `${base}/inventory`,
      detail: capabilitiesFor(retailCategory).batches ? "On-hand stock and batches." : "On-hand stock.",
      keys: null,
    },
    { id: "marketing", title: "Marketing", href: `${base}/marketing`, detail: "Storefront, CMS, and online sales.", keys: null },
    { id: "settings", title: "Settings", href: `${base}/settings`, detail: "Config, taxes, staff, and registers.", keys: null },
  ]
  const optional = extensionModules(businessId).map((module) => ({
    id: module.id,
    title: module.title,
    href: module.items[0]?.href ?? base,
    detail: module.detail,
    keys: module.keys,
  }))
  return [...core, ...optional]
}

export function homeApps(businessId: string, enabled: Iterable<string>, retailCategory?: string | null): FloorApp[] {
  const on = new Set(enabled)
  const installed = floorApps(businessId, retailCategory).filter((app) => app.keys == null || app.keys.every((key) => on.has(key)))
  const settings = installed.filter((app) => app.id === "settings")
  const rest = installed.filter((app) => app.id !== "settings")
  return [
    ...rest,
    ...settings,
    {
      id: "apps",
      title: "Apps",
      href: `/app/${businessId}/apps`,
      detail: "Install and remove floor apps.",
      keys: null,
    },
  ]
}

function catalogueModule(businessId: string): NavModuleMatch {
  const base = `/app/${businessId}`
  return {
    id: "apps",
    title: "Apps",
    keywords: ["apps", "extensions", "modules"],
    drill: false,
    backHref: base,
    roots: [`${base}/apps`, `${base}/extensions`, `${base}/modules`],
    items: [{ label: "Apps", href: `${base}/apps` }],
  }
}

function matchedModules(businessId: string, retailCategory?: string | null): NavModuleMatch[] {
  return [...businessModules(businessId, retailCategory), ...extensionModules(businessId), catalogueModule(businessId)]
}

function platformModules(): NavModuleMatch[] {
  return [
    {
      id: "admin",
      title: "Admin",
      keywords: ["admin"],
      backHref: "/app",
      roots: ["/app/admin"],
      items: adminNav[0]?.items ?? [],
    },
    {
      id: "account",
      title: "Account",
      keywords: ["account"],
      backHref: "/app",
      roots: ["/app/account"],
      items: accountNav[0]?.items ?? [],
    },
  ]
}

export function moduleByTitle(businessId: string | null, title: string, retailCategory?: string | null) {
  const modules = [...(businessId ? matchedModules(businessId, retailCategory) : []), ...platformModules()]
  return modules.find((module) => module.title === title) ?? null
}

export function matchModule(pathname: string, businessId: string | null, retailCategory?: string | null) {
  const path = pathOnly(deskPathname(pathname))
  const modules = [...(businessId ? matchedModules(businessId, retailCategory) : []), ...platformModules()]
  let match: { module: NavModule; length: number } | null = null
  for (const module of modules) {
    for (const root of module.roots) {
      const target = pathOnly(root)
      const hit = path === target || path.startsWith(`${target}/`)
      if (!hit || (match && target.length <= match.length)) continue
      match = { module, length: target.length }
    }
  }
  return match?.module ?? null
}

export function matchNav(pathname: string, sections: NavSection[]) {
  const items = sections.flatMap((section) =>
    section.items.map((item) => ({
      section: section.title,
      sectionHref: section.items[0]?.href ?? "/app",
      ...item,
    })),
  )
  const hrefs = items.map((item) => item.href)
  return items
    .filter((item) => isNavActive(pathname, item.href, hrefs))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
