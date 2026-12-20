"use client"

import { useEffect, useState } from "react"

import { AuthCard } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { landingPath } from "@/lib/auth/landing"
import { profileUpdatedEvent } from "@/lib/profile"
import { createClient } from "@/lib/supabase/client"

function splitName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") }
}

export function FinishSignupForm() {
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [phone, setPhone] = useState("")
  const [pending, setPending] = useState(false)
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    void supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user
      if (!user) {
        window.location.assign("/login")
        return
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, email, phone")
        .eq("id", user.id)
        .maybeSingle()
      if (profile?.phone?.trim()) {
        window.location.assign(await landingPath(supabase))
        return
      }
      const email = profile?.email || user.email || ""
      const prefix = email.split("@")[0] ?? ""
      const saved = profile?.display_name?.trim() ?? ""
      const googleName = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? "").trim()
      const seed = saved && saved !== prefix ? saved : googleName || saved
      const next = splitName(seed)
      setFirstName(next.firstName)
      setLastName(next.lastName)
      setReady(true)
    })
  }, [])

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, " ").trim()
    const mobile = phone.trim()
    if (name.length < 1 || name.length > 40) {
      setMessage("Use a name between 1 and 40 characters.")
      return
    }
    if (!mobile) {
      setMessage("Your mobile is required.")
      return
    }
    setPending(true)
    setMessage(null)
    const supabase = createClient()
    const { data } = await supabase.auth.getUser()
    const userId = data.user?.id
    if (!userId) {
      setPending(false)
      window.location.assign("/login")
      return
    }
    const { error } = await supabase.from("profiles").update({ display_name: name, phone: mobile }).eq("id", userId)
    if (error) {
      setPending(false)
      setMessage(error.message)
      return
    }
    window.dispatchEvent(new CustomEvent(profileUpdatedEvent))
    window.location.assign(await landingPath(supabase))
  }

  return (
    <AuthCard>
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="text-2xl font-bold">Finish your signup</h1>
            <p className="text-balance text-muted-foreground">Add the name and mobile for this account.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="finish-first">First name</FieldLabel>
              <Input id="finish-first" value={firstName} autoComplete="given-name" onValueChange={setFirstName} />
            </Field>
            <Field>
              <FieldLabel htmlFor="finish-last">Last name</FieldLabel>
              <Input id="finish-last" value={lastName} autoComplete="family-name" onValueChange={setLastName} />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="finish-phone">Mobile</FieldLabel>
            <Input id="finish-phone" value={phone} autoComplete="tel" onValueChange={setPhone} />
          </Field>
          {message ? (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          ) : null}
          <Button type="submit" disabled={!ready || pending}>
            {pending ? "Saving…" : "Continue"}
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
