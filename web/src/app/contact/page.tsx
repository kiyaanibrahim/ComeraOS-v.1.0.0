import type { Metadata } from "next"
import { Suspense } from "react"

import { MarketingPage } from "@/components/landing/marketing-page"
import { currentDeskPath } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Contact · ComeraOS",
  description: "Reach the ComeraOS team.",
}

export default function ContactPage() {
  return (
    <Suspense fallback={<MarketingPage title="Contact" body="Reach the ComeraOS team.">{null}</MarketingPage>}>
      <ContactContent />
    </Suspense>
  )
}

async function ContactContent() {
  const deskHref = await currentDeskPath()
  return (
    <MarketingPage
      deskHref={deskHref}
      title="Contact"
      body="A public contact form is not open yet. Use this page when you need the ComeraOS team."
    >
      <div className="rounded-3xl border border-border bg-card p-6">
        <p className="text-lg font-medium">ComeraOS</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Write from the account that already belongs to you, or start a new desk from Sign up.
        </p>
      </div>
    </MarketingPage>
  )
}
