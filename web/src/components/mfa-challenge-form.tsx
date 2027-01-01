"use client"

import { useState } from "react"

import { AuthCard } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { createClient } from "@/lib/supabase/client"

export function MfaChallengeForm({ next }: { next: string }) {
  const [code, setCode] = useState("")
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = code.trim()
    if (trimmed.length < 6) {
      setMessage("Enter the 6-digit code from your authenticator app.")
      return
    }
    setPending(true)
    setMessage(null)
    const supabase = createClient()
    const factors = await supabase.auth.mfa.listFactors()
    if (factors.error) {
      setPending(false)
      setMessage(factors.error.message)
      return
    }
    const factor = factors.data.totp.find((item) => item.status === "verified") ?? factors.data.totp[0]
    if (!factor) {
      setPending(false)
      setMessage("No authenticator is enrolled on this account.")
      return
    }
    const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id })
    if (challenge.error) {
      setPending(false)
      setMessage(challenge.error.message)
      return
    }
    const verify = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challenge.data.id,
      code: trimmed,
    })
    if (verify.error) {
      setPending(false)
      setMessage(verify.error.message)
      return
    }
    window.location.assign(next)
  }

  async function signOut() {
    const supabase = createClient()
    await supabase.auth.signOut({ scope: "local" })
    window.location.assign("/login")
  }

  return (
    <AuthCard>
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">Confirm it&apos;s you</h1>
            <p className="text-balance text-muted-foreground">
              Enter the code from your authenticator app to finish signing in.
            </p>
          </div>
          <Field>
            <FieldLabel htmlFor="mfa-code">Authenticator code</FieldLabel>
            <Input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onValueChange={setCode}
              maxLength={8}
              required
            />
          </Field>
          {message ? (
            <p role="alert" className="text-sm text-muted-foreground">
              {message}
            </p>
          ) : null}
          <Field>
            <Button type="submit" disabled={pending}>
              {pending ? "Checking…" : "Continue"}
            </Button>
          </Field>
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-center text-sm text-muted-foreground underline-offset-2 hover:underline"
          >
            Use a different account
          </button>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
