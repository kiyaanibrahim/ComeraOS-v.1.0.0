"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

export function SectionTabs({
  businessKey,
  label,
  tabs,
}: {
  businessKey: string
  label: string
  tabs: { label: string; path: string }[]
}) {
  const pathname = usePathname()
  return (
    <nav className="flex gap-6 border-b" aria-label={label}>
      {tabs.map((tab) => {
        const href = `/app/${businessKey}/${tab.path}`
        const active = pathname === href || pathname.startsWith(`${href}/`)
        return (
          <Link
            key={tab.path}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-0.5 pb-2 text-sm font-medium",
              active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

export function CatalogTabs({ businessKey }: { businessKey: string }) {
  return (
    <SectionTabs
      businessKey={businessKey}
      label="Catalog"
      tabs={[
        { label: "Products", path: "products" },
        { label: "Categories", path: "categories" },
      ]}
    />
  )
}

export function InventoryTabs({ businessKey }: { businessKey: string }) {
  return (
    <SectionTabs
      businessKey={businessKey}
      label="Inventory"
      tabs={[
        { label: "Inventory", path: "inventory" },
        { label: "Batches", path: "batches" },
      ]}
    />
  )
}
