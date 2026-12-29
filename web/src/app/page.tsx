import type { Metadata } from "next"
import { Suspense } from "react"
import { cookies } from "next/headers"

import { LandingPage } from "@/components/landing/landing-page"
import { currentDeskPath } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "ComeraOS",
  description:
    "The operating system a business should run on. Sell, stock, buy, and close the books from one desk.",
}

export default function Home() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thaana:wght@500&display=swap"
        rel="stylesheet"
      />
      <Suspense fallback={<LandingPage skipIntro />}>
        <PersonalizedLanding />
      </Suspense>
    </>
  )
}

async function PersonalizedLanding() {
  const jar = await cookies()
  const seen = jar.get("comera-intro")?.value === "1"
  const deskHref = await currentDeskPath()
  return <LandingPage skipIntro={seen} deskHref={deskHref} />
}
