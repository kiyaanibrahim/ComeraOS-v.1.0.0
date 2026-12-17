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

export function coreNav(businessId: string): NavSection[] {
  const base = `/app/${businessId}`
  return [
    {
      title: "Home",
      items: [{ label: "Overview", href: base }],
    },
    ...businessModules(businessId).map((module) => ({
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
    { label: "Locations", href: `${base}/locations` },
    { label: "Registers", href: `${base}/registers` },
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
      { label: "Profile Overview", href: "/app/account" },
      { label: "Personal Information", href: "/app/account/personal" },
      { label: "Security & Privacy", href: "/app/account/security" },
      { label: "Account Settings", href: "/app/account/settings" },
    ],
  },
]

export function navForShell(shell: {
  layer: ShellLayer
  businessId: string | null
}): NavSection[] {
  if (shell.layer === "home" && shell.businessId) return coreNav(shell.businessId)
  if (shell.layer === "admin") return adminNav
  if (shell.layer === "account") return accountNav
  return []
}

function pathOnly(value: string) {
  return (value.split("?")[0] ?? value).replace(/\/$/, "") || "/"
}

export function isNavActive(pathname: string, href: string, hrefs: string[]) {
  const path = pathOnly(pathname)
  const target = pathOnly(href)
  if (path === target) return true
  if (/^\/app\/[^/]+$/.test(target)) return false
  if (!path.startsWith(`${target}/`)) return false
  return !hrefs.some((other) => {
    const candidate = pathOnly(other)
    if (candidate.length <= target.length) return false
    return path === candidate || path.startsWith(`${candidate}/`)
  })
}

type NavModuleMatch = NavModule & { roots: string[]; keywords: string[]; drill?: boolean; keys?: string[] }

export type ExtensionModule = NavModuleMatch & { keys: string[]; detail: string }

export const EXTENSIONS_CHANGED = "comera-extensions"

function businessModules(businessId: string): NavModuleMatch[] {
  const base = `/app/${businessId}`
  return [
    {
      id: "pos",
      title: "Point of Sale",
      keywords: ["pos", "point of sale"],
      backHref: base,
      roots: [`${base}/pos`],
      items: [
        { label: "Sell", href: `${base}/pos` },
        { label: "Register", href: `${base}/pos/register` },
        { label: "Register Sessions", href: `${base}/pos/sessions` },
        { label: "Bill History", href: `${base}/pos/bills` },
      ],
    },
    {
      id: "products",
      title: "Products",
      keywords: ["products", "catalog", "catalogue", "categories"],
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
      keywords: ["inventory"],
      backHref: base,
      roots: [`${base}/inventory`, `${base}/batches`],
      items: [
        { label: "Inventory", href: `${base}/inventory` },
        { label: "Batches", href: `${base}/batches` },
      ],
    },
    {
      id: "customers",
      title: "Customers",
      keywords: ["customers", "crm"],
      backHref: base,
      roots: [`${base}/crm`],
      items: [{ label: "Customers", href: `${base}/crm` }],
    },
    {
      id: "reporting",
      title: "Reports",
      keywords: ["reporting", "reports"],
      drill: false,
      backHref: base,
      roots: [`${base}/reporting`],
      items: [{ label: "Reports", href: `${base}/reporting` }],
    },
    {
      id: "analytics",
      title: "Analytics",
      keywords: ["analytics"],
      drill: false,
      backHref: base,
      roots: [`${base}/analytics`],
      items: [{ label: "Analytics", href: `${base}/analytics` }],
    },
    {
      id: "settings",
      title: "Business settings",
      keywords: ["settings", "business"],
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
      id: "online",
      title: "Online orders",
      detail: "Orders placed outside the register, on the same products and stock.",
      keys: ["online"],
      keywords: ["online", "online orders"],
      drill: false,
      backHref: base,
      roots: [`${base}/online`],
      items: [{ label: "Online orders", href: `${base}/online` }],
    },
    {
      id: "sales",
      title: "Sales",
      detail: "Quotes, orders, and payments that are not rung at the register.",
      keys: ["orders", "quotations", "payments"],
      keywords: ["sales", "quotes", "orders", "payments"],
      backHref: base,
      roots: [`${base}/orders`, `${base}/quotes`, `${base}/payments`],
      items: [
        { label: "Quotes", href: `${base}/quotes` },
        { label: "Orders", href: `${base}/orders` },
        { label: "Payments", href: `${base}/payments` },
      ],
    },
    {
      id: "procurement",
      title: "Procurement",
      detail: "Suppliers, purchase orders, receiving, and purchasing cost.",
      keys: ["procurement", "shipments"],
      keywords: ["procurement"],
      backHref: base,
      roots: [`${base}/procurement`, `${base}/shipments`],
      items: [
        { label: "Shipment Tracker", href: `${base}/procurement` },
        { label: "Draft Orders", href: `${base}/procurement/drafts` },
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
  ]
}

function catalogueModule(businessId: string): NavModuleMatch {
  const base = `/app/${businessId}`
  return {
    id: "extensions",
    title: "Extensions",
    keywords: ["extensions", "modules"],
    drill: false,
    backHref: base,
    roots: [`${base}/extensions`, `${base}/modules`],
    items: [{ label: "Extensions", href: `${base}/extensions` }],
  }
}

function matchedModules(businessId: string): NavModuleMatch[] {
  return [...businessModules(businessId), ...extensionModules(businessId), catalogueModule(businessId)]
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

export function moduleByTitle(businessId: string | null, title: string) {
  const modules = [...(businessId ? matchedModules(businessId) : []), ...platformModules()]
  return modules.find((module) => module.title === title) ?? null
}

export function matchModule(pathname: string, businessId: string | null) {
  const path = pathOnly(pathname)
  const modules = [...(businessId ? matchedModules(businessId) : []), ...platformModules()]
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
