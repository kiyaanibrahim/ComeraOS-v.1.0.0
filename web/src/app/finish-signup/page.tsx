import { Suspense } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"

import { FinishSignupForm } from "@/components/finish-signup-form"
import { landingPath } from "@/lib/auth/landing"
import { createClient } from "@/lib/supabase/server"

export default function FinishSignupPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-muted" />}>
      <FinishSignupContent />
    </Suspense>
  )
}

async function FinishSignupContent() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect("/login")

  const { data: profile } = await supabase.from("profiles").select("phone").eq("id", data.user.id).maybeSingle()
  if (profile?.phone?.trim()) redirect(await landingPath(supabase))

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
        <FinishSignupForm />
      </div>
    </div>
  )
}
