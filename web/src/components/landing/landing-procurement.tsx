"use client"

import { useState } from "react"
import Link from "next/link"

import { ProductWindow } from "@/components/landing/product-window"

const stages = [
  { id: "supplier", label: "Supplier", note: "The order is placed and confirmed with the supplier." },
  { id: "forwarder", label: "Forwarder", note: "Warehouse handling stays on the same shipment." },
  { id: "freight", label: "Freight", note: "Air or sea cargo stays visible while it is in transit." },
  { id: "customs", label: "Customs", note: "Clearance and duty sit on the shipment before stock lands." },
  { id: "delivery", label: "Delivery", note: "Carrier, tracking number, and intake stay on the tracker." },
  { id: "inventory", label: "Inventory", note: "Receiving writes the on-hand quantity the floor can sell." },
]

export function LandingProcurement({
  shell,
  startHref,
}: {
  shell: string
  startHref: string
}) {
  const [active, setActive] = useState(stages[0]!.id)
  const current = stages.find((stage) => stage.id === active) ?? stages[0]!

  return (
    <section id="procurement" className="scroll-mt-24 py-20">
      <div className={`${shell} flex flex-col items-center text-center`}>
        <h2 className="mb-5 max-w-[560px] text-[24px] leading-[1.35] tracking-[-0.02em] min-[900px]:text-[28px]">
          Track the shipment until it is stock.
        </h2>
        <p className="max-w-[640px] text-[15px] leading-[1.6] text-muted-foreground min-[900px]:text-[16px]">
          Draft the order, name the supplier, then follow the goods through the forwarder, freight, customs, and final delivery. One tracker. One live desk.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href={startHref} className="inline-flex h-10 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background">
            Open the tracker
          </Link>
        </div>
        <div className="mt-8 flex max-w-full flex-wrap justify-center gap-1 rounded-full border border-border bg-background p-1">
          {stages.map((stage) => {
            const selected = stage.id === current.id
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setActive(stage.id)}
                className={`h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-300 ${
                  selected ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {stage.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className={`${shell} mt-10`}>
        <div className="relative flex min-h-[28rem] items-center justify-center overflow-hidden rounded-[20px] bg-muted px-3 py-6 min-[900px]:min-h-[640px] min-[900px]:px-10 min-[900px]:py-12">
          <div className="w-full">
            <ProductWindow path="procurement" label="Harbor Counter · Procurement" interactive />
          </div>
        </div>
        <p className="mt-4 text-center text-sm text-muted-foreground">{current.note}</p>
      </div>
    </section>
  )
}
