"use client"

import { useEffect, useRef, useState } from "react"
import {
  BoxesIcon,
  ChartColumnIcon,
  PackageIcon,
  ShoppingBagIcon,
  StoreIcon,
  TruckIcon,
} from "lucide-react"

import { ProductWindow } from "@/components/landing/product-window"

const tabs = [
  {
    id: "pos",
    label: "POS",
    icon: ShoppingBagIcon,
    kicker: "Charge the ticket",
    title: "The register sells what is on hand.",
    body: "Open a session, add the SKU, take the payment, and print the bill. Stock, the ticket, and the day’s numbers move together.",
    feature: "Point of sale",
    detail: "Sell from the open register, keep walk-in and named customers on the ticket, and close the till against what posted.",
    path: "pos",
    caption: "POS: the live Harbor Counter register.",
  },
  {
    id: "procurement",
    label: "Procurement",
    icon: TruckIcon,
    kicker: "Track the shipment",
    title: "The goods stay visible until they are stock.",
    body: "Draft the order, name the supplier, then follow the forwarder, freight, customs, carrier, and tracking number through to receiving.",
    feature: "Shipment tracker",
    detail: "Freight, duty, and landing cost sit on the shipment before the floor can sell what arrived.",
    path: "procurement",
    caption: "Procurement: supplier through delivery on one tracker.",
  },
  {
    id: "inventory",
    label: "Inventory",
    icon: BoxesIcon,
    kicker: "Keep the balance",
    title: "What arrived is what the floor can sell.",
    body: "Counts, transfers, adjustments, IMEI, and batches write the same on-hand quantity the register reads.",
    feature: "Stock",
    detail: "Receipts and sales move one balance across warehouses and locations.",
    path: "inventory",
    caption: "Inventory: the live stock desk.",
  },
  {
    id: "storefront",
    label: "Storefront",
    icon: StoreIcon,
    kicker: "Publish the catalog",
    title: "The online shop is not a second product list.",
    body: "Themes, pages, blog, navigation, files, and campaigns sell the products the counter already holds.",
    feature: "Storefront",
    detail: "Online sales land back on the same business as the register.",
    path: "marketing",
    caption: "Storefront: themes, pages, and campaigns on the same catalog.",
  },
  {
    id: "accounts",
    label: "Accounts",
    icon: ChartColumnIcon,
    kicker: "Close the day",
    title: "The books stay with the desk that sold it.",
    body: "Revenue, purchasing, expenses, capital, accounting, and saved reports close on the business that posted the tickets.",
    feature: "Accounts",
    detail: "The day’s sales, buying, and expenses stay on one set of books.",
    path: "financials/revenue",
    caption: "Accounts: revenue on the same business.",
  },
  {
    id: "catalog",
    label: "Products",
    icon: PackageIcon,
    kicker: "One catalog",
    title: "Buying, POS, and the shop read the same SKU.",
    body: "Cost, price, categories, and IMEI live on the catalog the rest of the operation uses.",
    feature: "Products",
    detail: "A price or cost change is the same record the counter and the storefront open.",
    path: "products",
    caption: "Products: the catalog behind the counter and the shop.",
  },
]

export function LandingBuiltFor({ shell }: { shell: string }) {
  const [active, setActive] = useState(tabs[0]!.id)
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]!
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const blocks = [...root.querySelectorAll<HTMLElement>("[data-built]")]
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        const id = visible?.target.getAttribute("data-built")
        if (id) setActive(id)
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: [0.25, 0.5, 0.75] },
    )
    blocks.forEach((block) => observer.observe(block))
    return () => observer.disconnect()
  }, [])

  function goTo(id: string) {
    setActive(id)
    const block = scroller.current?.querySelector<HTMLElement>(`[data-built="${id}"]`)
    block?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  return (
    <section id="product" className="scroll-mt-24 py-20">
      <div className={shell}>
        <div className="mb-10 flex flex-col items-center text-center">
          <h2 className="mb-5 max-w-[560px] text-[24px] leading-[1.35] tracking-[-0.02em] min-[900px]:text-[28px]">
            Built for how your business actually runs
          </h2>
          <p className="max-w-[640px] text-balance text-[15px] leading-[1.6] text-muted-foreground min-[900px]:text-[16px]">
            One system to run the counter, procurement, stock, the storefront, and the books. For shops, warehouses, and companies that sell from the floor.
          </p>
        </div>

        <div className="sticky top-16 z-30 mb-14 hidden justify-center bg-background/95 py-3 backdrop-blur-sm min-[900px]:flex">
          <div className="rounded-full border border-border bg-background p-1 shadow-[0px_2px_12px_rgba(0,0,0,0.06)]">
            <div className="relative flex flex-wrap gap-1" role="tablist" aria-label="Desks">
              {tabs.map((tab) => {
                const Icon = tab.icon
                const selected = tab.id === current.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => goTo(tab.id)}
                    className={`relative z-10 inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-300 ${
                      selected ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div ref={scroller} className="hidden min-[900px]:grid min-[900px]:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] min-[900px]:items-start min-[900px]:gap-12">
          <div>
            {tabs.map((tab) => (
              <article key={tab.id} data-built={tab.id} className="flex min-h-[70vh] flex-col justify-center py-10">
                <BuiltCopy tab={tab} />
              </article>
            ))}
          </div>
          <div className="sticky top-[max(7.5rem,calc(50vh-min(18.5vw,273px)))]">
            <ProductWindow
              path={current.path}
              label={`Harbor Counter · ${current.label}`}
              interactive={current.path === "pos"}
              eager
            />
            <p className="mt-4 text-center text-sm text-muted-foreground">{current.caption}</p>
          </div>
        </div>

        <div className="grid gap-16 min-[900px]:hidden">
          {tabs.map((tab) => (
            <article key={tab.id} className="grid gap-6">
              <BuiltCopy tab={tab} />
              <ProductWindow path={tab.path} label={`Harbor Counter · ${tab.label}`} />
              <p className="text-center text-sm text-muted-foreground">{tab.caption}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function BuiltCopy({ tab }: { tab: (typeof tabs)[number] }) {
  const Icon = tab.icon
  return (
    <div>
      <p className="text-[13px] font-medium text-muted-foreground">{tab.kicker}</p>
      <h3 className="mt-3 max-w-[420px] text-[22px] leading-[1.3] tracking-[-0.02em] min-[900px]:text-[26px]">{tab.title}</h3>
      <p className="mt-4 max-w-[420px] text-[15px] leading-[1.6] text-muted-foreground min-[900px]:text-[16px]">{tab.body}</p>
      <div className="mt-8 flex items-start gap-3">
        <Icon className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="text-[15px] font-medium">{tab.feature}</p>
          <p className="mt-1 text-[14px] leading-[1.5] text-muted-foreground">{tab.detail}</p>
        </div>
      </div>
    </div>
  )
}
