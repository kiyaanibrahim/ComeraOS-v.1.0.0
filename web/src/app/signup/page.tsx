import { Suspense } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { SignupForm } from "@/components/signup-form"
import { currentDeskPath } from "@/lib/auth/session"

export default function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>
}) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-muted" />}>
      <SignupContent searchParams={searchParams} />
    </Suspense>
  )
}

async function SignupContent({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>
}) {
  const { plan } = await searchParams
  const deskHref = await currentDeskPath()
  if (deskHref) redirect(deskHref)

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center overflow-x-clip bg-muted p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-4xl">
        <Link href="/" className="mb-6 flex justify-center">
          <img
            src="/brand/logo-horizontal.png"
            alt="ComeraOS"
            width={1024}
            height={284}
            className="h-8 w-auto dark:invert"
          />
        </Link>
        <SignupForm plan={plan} />
      </div>
    </div>
  )
}
