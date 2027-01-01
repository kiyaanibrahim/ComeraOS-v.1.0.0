import { Suspense } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { MfaChallengeForm } from "@/components/mfa-challenge-form"
import { deskAfterAuth, needsMfaChallenge, safeInternalPath } from "@/lib/auth/mfa"
import { createClient } from "@/lib/supabase/server"

export default function MfaLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-muted" />}>
      <MfaLoginContent searchParams={searchParams} />
    </Suspense>
  )
}

async function MfaLoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const { next } = await searchParams
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect("/login")

  const destination = safeInternalPath(next, await deskAfterAuth(supabase))
  if (!(await needsMfaChallenge(supabase))) redirect(destination === "/login/mfa" ? await deskAfterAuth(supabase) : destination)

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
        <MfaChallengeForm next={destination} />
      </div>
    </div>
  )
}
