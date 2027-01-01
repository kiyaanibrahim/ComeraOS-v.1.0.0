const items = [
  "POS",
  "Registers",
  "Sessions",
  "Bills",
  "Quotes",
  "Online sales",
  "Products",
  "Categories",
  "Inventory",
  "Suppliers",
  "Counts",
  "Transfers",
  "IMEI",
  "Batches",
  "Procurement",
  "Draft orders",
  "Shipments",
  "Forwarder",
  "Freight",
  "Customs",
  "Duty",
  "Landing cost",
  "CRM",
  "Credit",
  "Storefront",
  "Themes",
  "CMS",
  "Campaigns",
  "Analytics",
  "Revenue",
  "Expenses",
  "Capital",
  "Accounting",
  "Reports",
  "Staff",
  "Locations",
  "Taxes",
  "Org chart",
  "Owner desk",
]

export function LandingMarquee() {
  const loop = [...items, ...items]
  return (
    <div className="landing-marquee border-y border-border py-5">
      <div className="landing-marquee-track px-5">
        {loop.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="rounded-full border border-border bg-card px-4 py-2 text-sm text-muted-foreground"
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  )
}
