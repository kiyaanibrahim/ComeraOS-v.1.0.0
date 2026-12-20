import type { Metadata } from "next"
import { Suspense } from "react"

import { MarketingPage } from "@/components/landing/marketing-page"
import { currentDeskPath } from "@/lib/auth/session"
import { cafeIndustry, retailIndustry } from "@/lib/industries"

export const metadata: Metadata = {
  title: "Industries · ComeraOS",
  description: "The trades ComeraOS is opening for.",
}

export default function IndustriesPage() {
  return (
    <Suspense fallback={<MarketingPage title="Industries" body="The trades ComeraOS is opening for.">{null}</MarketingPage>}>
      <IndustriesContent />
    </Suspense>
  )
}

async function IndustriesContent() {
  const deskHref = await currentDeskPath()
  return (
    <MarketingPage
      deskHref={deskHref}
      title="Industries"
      body="ComeraOS starts with the trades a counter actually runs. More industries will open here."
    >
      <ul className="grid gap-4">
        <li className="rounded-3xl border border-border bg-card p-6">
          <p className="text-lg font-medium">{retailIndustry.label}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sell from stock on hand, receive shipments, and keep the books with the same desk.
          </p>
        </li>
        <li className="rounded-3xl border border-border bg-card p-6">
          <p className="text-lg font-medium">{cafeIndustry.label}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Coming later.</p>
        </li>
      </ul>
    </MarketingPage>
  )
}
