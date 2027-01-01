"use client"

import { useEffect, useState } from "react"
import { motion, useReducedMotion } from "motion/react"

const stages = [
  { title: "Supplier", body: "Order placed and confirmed" },
  { title: "Forwarder", body: "Warehouse handling" },
  { title: "Freight", body: "Air cargo in transit" },
  { title: "Customs", body: "Clearance and duty" },
  { title: "Delivery", body: "Carrier, tracking, intake" },
  { title: "Inventory", body: "Stock the floor can sell" },
]

export function LandingJourney() {
  const reduce = useReducedMotion()
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (reduce) return
    const timer = window.setInterval(() => setActive((value) => (value + 1) % stages.length), 1600)
    return () => window.clearInterval(timer)
  }, [reduce])

  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      {stages.map((stage, index) => {
        const on = reduce || index <= active
        return (
          <motion.li
            key={stage.title}
            className={`rounded-2xl border p-4 ${on ? "border-foreground bg-foreground text-background" : "border-border bg-card"}`}
            animate={reduce ? undefined : { y: index === active ? -4 : 0 }}
            transition={{ duration: 0.35 }}
          >
            <p className={`text-xs font-medium ${on ? "text-background/70" : "text-muted-foreground"}`}>0{index + 1}</p>
            <p className="mt-2 text-sm font-medium">{stage.title}</p>
            <p className={`mt-1 text-xs leading-5 ${on ? "text-background/70" : "text-muted-foreground"}`}>{stage.body}</p>
          </motion.li>
        )
      })}
    </ol>
  )
}
