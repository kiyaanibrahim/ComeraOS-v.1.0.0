import type { Metadata } from "next"
import { Suspense } from "react"

import { MarketingPage } from "@/components/landing/marketing-page"
import { currentDeskPath } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Hardware · ComeraOS",
  description: "Registers and counter hardware for ComeraOS.",
}

export default function HardwarePage() {
  return (
    <Suspense fallback={<MarketingPage title="Hardware" body="Registers and counter hardware for ComeraOS.">{null}</MarketingPage>}>
      <HardwareContent />
    </Suspense>
  )
}

async function HardwareContent() {
  const deskHref = await currentDeskPath()
  return (
    <MarketingPage
      deskHref={deskHref}
      title="Hardware"
      body="ComeraOS runs the register, the scanner, and the counter printer. A hardware catalogue is not listed yet."
    >
      <div className="rounded-3xl border border-border bg-card p-6">
        <p className="text-lg font-medium">Counter kit</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Registers already open inside a business. Device models and prices will appear on this page.
        </p>
      </div>
    </MarketingPage>
  )
}
