"use client"

import { useState } from "react"
import { ChevronDownIcon } from "lucide-react"

const items = [
  {
    q: "What is ComeraOS?",
    a: "ComeraOS is operational infrastructure: counter, procurement, stock, customers, storefront, accounts, reports, staff, and the node-based operations map, on one account.",
  },
  {
    q: "Do I still need a till, a shop builder, a freight sheet, and a second set of books?",
    a: "The counter, the online store, inventory, procurement, CRM, analytics, and accounting run on the same business. Partner with ComeraOS and the day stays in one system.",
  },
  {
    q: "How does procurement tracking work?",
    a: "Draft the order, name the supplier, then follow the shipment through the forwarder, freight, customs, and delivery. Carrier and tracking number stay on the shipment. Landing cost puts freight and duty on each SKU before stock is added.",
  },
  {
    q: "Who gets a portal?",
    a: "Owner, admin, manager, and staff each open the desks their role can use. Shoppers use the public storefront. Platform admin covers features, plans, health, audit, and users.",
  },
  {
    q: "What is the node-based org chart?",
    a: "The operations map draws the company, the businesses, the places, the warehouses, the registers, and the staff as nodes you can open, assign, and rearrange. It is the live setup of the company, not a slide.",
  },
  {
    q: "Can I try the desks before I sign up?",
    a: "Yes. The product windows on this page are the live ComeraOS desks, filled with Harbor Counter demo data. Click through the register the same way you would on the floor.",
  },
  {
    q: "Do the previews stay current?",
    a: "They do. Each window loads the same screens the app uses, so a desk change shows up here without a new screenshot.",
  },
  {
    q: "Does each business keep its own numbers?",
    a: "Yes. Sales, stock, staff, and billing belong to the business that is open. The owner view and the company map sit above that list.",
  },
  {
    q: "Can I run more than one shop?",
    a: "Owner keeps every business on the account, each with its own staff, registers, and billing, while the company map shows how they sit together.",
  },
  {
    q: "What does it cost?",
    a: "Starter, Complete, and Owner are $0 a month on this site. Start from Sign up and open the plan that matches the business.",
  },
]

export function LandingFaq() {
  const [open, setOpen] = useState(0)
  return (
    <div className="divide-y divide-border border-y border-border">
      {items.map((item, index) => {
        const expanded = open === index
        return (
          <div key={item.q}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-4 py-5 text-left"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? -1 : index)}
            >
              <span className="text-base font-medium tracking-tight">{item.q}</span>
              <ChevronDownIcon className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>
            {expanded ? <p className="pb-5 text-sm leading-6 text-muted-foreground">{item.a}</p> : null}
          </div>
        )
      })}
    </div>
  )
}
