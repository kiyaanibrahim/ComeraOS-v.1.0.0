import type { Metadata } from "next"
import { Suspense } from "react"

import { LandingPage } from "@/components/landing/landing-page"
import { currentDeskPath } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "ComeraOS",
  description:
    "Operational infrastructure. Counter, procurement, warehouse, storefront, accounts, and the company map on one account.",
}

export default function Home() {
  return (
    <Suspense fallback={<LandingPage />}>
      <PersonalizedLanding />
    </Suspense>
  )
}

async function PersonalizedLanding() {
  const deskHref = await currentDeskPath()
  return <LandingPage deskHref={deskHref} />
}
