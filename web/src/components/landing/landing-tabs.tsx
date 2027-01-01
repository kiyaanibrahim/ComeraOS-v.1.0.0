"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

import { ProductWindow } from "@/components/landing/product-window"

const tabs = [
  { id: "pos", label: "POS", path: "pos", body: "The register sells only what is on hand at that location. Charge the ticket and stock, bills, and the day’s numbers move with it." },
  { id: "procurement", label: "Procurement", path: "procurement", body: "Draft the order, then track the supplier, forwarder, freight, customs, carrier, tracking number, and final delivery into inventory." },
  { id: "inventory", label: "Inventory", path: "inventory", body: "Receipts, counts, adjustments, and transfers write the same on-hand balance the floor can sell." },
  { id: "products", label: "Products", path: "products", body: "SKU, price, cost, categories, and IMEI live on the catalog that POS, buying, and the storefront all read." },
  { id: "crm", label: "Customers", path: "crm", body: "Walk-in and named customers sit beside the sale, with credit, history, and the next ticket on the same desk." },
  { id: "marketing", label: "Storefront", path: "marketing", body: "Themes, pages, blog, navigation, files, and campaigns run the online shop from the same catalog as the counter." },
  { id: "analytics", label: "Analytics", path: "analytics", body: "Sales, catalog, customers, payments, staff, stock, hourly, and locations stay on the business that posted them." },
  { id: "financials", label: "Accounts", path: "financials/revenue", body: "Revenue, purchasing, expenses, capital, and accounting close the day on the same desk that sold it." },
  { id: "reporting", label: "Reports", path: "reporting", body: "Saved reports for sales, tax, inventory, purchasing, payments, and staff, ready to export from the business." },
  { id: "staff", label: "Staff", path: "settings/staff", body: "Owners, admins, managers, and staff keep their own role on the business they work for." },
  { id: "settings", label: "Settings", path: "settings", body: "Taxes, duty, locations, registers, staff, print templates, and billing stay with the business they belong to." },
]

export function LandingTabs() {
  const [active, setActive] = useState(tabs[0]!.id)
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]!
  const reduce = useReducedMotion()

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap justify-center gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActive(tab.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tab.id === current.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          className="mx-auto max-w-2xl text-center"
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.28 }}
        >
          <h3 className="text-2xl font-medium tracking-tight sm:text-3xl">{current.label}</h3>
          <p className="mt-3 text-base leading-7 text-muted-foreground">{current.body}</p>
        </motion.div>
      </AnimatePresence>
      <ProductWindow path={current.path} eager />
    </div>
  )
}
