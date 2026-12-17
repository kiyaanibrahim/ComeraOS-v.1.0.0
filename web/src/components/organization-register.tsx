"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { slugFromName } from "@/lib/businesses"
import { ensureRetailIndustry, industryOptions } from "@/lib/industries"
import type { RegistryMatch } from "@/lib/business-registry"
import { profileUpdatedEvent } from "@/lib/profile"
import { createClient } from "@/lib/supabase/client"

const steps = ["Your account", "Your company", "Open setup"] as const

const includedDesks = ["Point of Sale", "Products", "Inventory", "Procurement", "Financials"]

type Lookup =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "error" }
  | { state: "none" }
  | { state: "matches"; matches: RegistryMatch[] }

export function OrganizationRegister({
  open,
  initialName,
  email,
  phone: initialPhone,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  initialName: string
  email: string
  phone: string
  onOpenChange: (open: boolean) => void
  onCreated: (organizationId: string) => void
}) {
  const parts = initialName.split(" ")
  const [step, setStep] = useState(0)
  const [title, setTitle] = useState("")
  const [firstName, setFirstName] = useState(parts[0] ?? "")
  const [lastName, setLastName] = useState(parts.slice(1).join(" "))
  const [phone, setPhone] = useState(initialPhone)
  const [organization, setOrganization] = useState("")
  const [businessName, setBusinessName] = useState("")
  const [businessEdited, setBusinessEdited] = useState(false)
  const [entityType, setEntityType] = useState<"" | "company">("")
  const [registryStatus, setRegistryStatus] = useState("")
  const [registrationNumber, setRegistrationNumber] = useState("")
  const [currency, setCurrency] = useState("MVR")
  const [timezone, setTimezone] = useState("Indian/Maldives")
  const [atoll, setAtoll] = useState("")
  const [island, setIsland] = useState("")
  const [postalCode, setPostalCode] = useState("")
  const [addressLine1, setAddressLine1] = useState("")
  const [addressLine2, setAddressLine2] = useState("")
  const [businessPhone, setBusinessPhone] = useState("")
  const [businessEmail, setBusinessEmail] = useState("")
  const [website, setWebsite] = useState("")
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" })
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const nextParts = initialName.split(" ")
    setStep(0)
    setTitle("")
    setFirstName(nextParts[0] ?? "")
    setLastName(nextParts.slice(1).join(" "))
    setPhone(initialPhone)
    setOrganization("")
    setBusinessName("")
    setBusinessEdited(false)
    setEntityType("")
    setRegistryStatus("")
    setRegistrationNumber("")
    setCurrency("MVR")
    setTimezone("Indian/Maldives")
    setAtoll("")
    setIsland("")
    setPostalCode("")
    setAddressLine1("")
    setAddressLine2("")
    setBusinessPhone("")
    setBusinessEmail("")
    setWebsite("")
    setLookup({ state: "idle" })
    setPending(false)
    setMessage(null)
  }, [open, initialName, initialPhone])

  useEffect(() => {
    if (step !== 1) return
    const query = organization.trim()
    if (query.length < 3) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        setLookup({ state: "loading" })
        try {
          const response = await fetch(`/api/business-registry/search?q=${encodeURIComponent(query)}`)
          const body = (await response.json()) as {
            error?: string
            data?: { result_type: string; results?: RegistryMatch[] }
          }
          if (cancelled) return
          if (!response.ok || !body.data) {
            setLookup({ state: "error" })
            return
          }
          if (body.data.result_type === "none" || !body.data.results?.length) {
            setLookup({ state: "none" })
            return
          }
          setLookup({ state: "matches", matches: body.data.results.slice(0, 5) })
        } catch {
          if (!cancelled) setLookup({ state: "error" })
        }
      })()
    }, 800)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [organization, step])

  function choose(match: RegistryMatch) {
    setOrganization(match.name)
    if (!businessEdited) setBusinessName(match.name)
    setEntityType(match.entity_type ?? "")
    setRegistryStatus(match.status.slice(0, 40))
    setLookup({ state: "idle" })
    setMessage(null)
  }

  function accountError() {
    const display = displayName()
    if (display.length < 1 || display.length > 40) return "Use a name between 1 and 40 characters."
    if (!phone.trim()) return "Your mobile is required."
    return null
  }

  function displayName() {
    const person = `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, " ").trim()
    const withTitle = `${title} ${person}`.trim()
    return withTitle.length <= 40 ? withTitle : person
  }

  function optionalText(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return null
    return trimmed.length <= 40 ? trimmed : trimmed
  }

  async function save() {
    const organizationName = organization.trim()
    const operatingName = businessName.trim() || organizationName
    const failed = accountError()
    if (failed || !organizationName || !operatingName) {
      setMessage(failed ?? (!organizationName ? "Organization name is required." : "Business name is required."))
      setStep(failed ? 0 : 1)
      return
    }
    const registration = registrationNumber.trim()
    if (registration.length > 40 || (registryStatus.trim() && registryStatus.trim().length > 40)) {
      setMessage("Registration details must be 40 characters or fewer.")
      setStep(1)
      return
    }
    setPending(true)
    setMessage(null)
    const supabase = createClient()
    const { data: auth } = await supabase.auth.getUser()
    const user = auth.user
    if (!user) {
      setPending(false)
      setMessage("Sign in before continuing.")
      return
    }
    const profile = await supabase
      .from("profiles")
      .update({ display_name: displayName(), phone: phone.trim() })
      .eq("id", user.id)
    if (profile.error) {
      setPending(false)
      setMessage(profile.error.message)
      return
    }
    window.dispatchEvent(new CustomEvent(profileUpdatedEvent))

    const created = await supabase
      .from("organizations")
      .insert({
        name: organizationName,
        owner_id: user.id,
        entity_type: entityType || null,
        registry_status: optionalText(registryStatus),
        registration_number: optionalText(registration),
      })
      .select("id")
      .single()
    if (created.error || !created.data) {
      setPending(false)
      setMessage(created.error?.message ?? "Couldn't add the organization.")
      return
    }
    const organizationId = created.data.id
    const industry = await ensureRetailIndustry(supabase, organizationId)
    if (industry.error || !industry.id) {
      setPending(false)
      setMessage(industry.error ?? "Couldn't save the retail industry.")
      return
    }
    const base = slugFromName(operatingName)
    let businessId: string | null = null
    let businessError: string | null = "That name is already in use."
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
      const result = await supabase
        .from("businesses")
        .insert({
          name: operatingName,
          slug,
          owner_id: user.id,
          organization_id: organizationId,
          industry_id: industry.id,
          currency,
          timezone,
        })
        .select("id")
        .single()
      if (!result.error && result.data) {
        businessId = result.data.id
        businessError = null
        break
      }
      businessError = result.error?.message ?? businessError
      if (result.error?.code !== "23505") break
    }
    if (!businessId) {
      setPending(false)
      setMessage(businessError)
      return
    }
    const settings = await supabase
      .from("business_settings")
      .update({ legal_name: organizationName })
      .eq("business_id", businessId)
    if (settings.error) {
      setPending(false)
      setMessage(settings.error.message)
      return
    }
    const line = [addressLine1, addressLine2, island, atoll, postalCode, "Maldives"].map((part) => part.trim()).filter(Boolean).join(", ")
    const address = {
      line,
      country: "Maldives",
      atoll: atoll.trim(),
      island: island.trim(),
      postal_code: postalCode.trim(),
      address_line_1: addressLine1.trim(),
      address_line_2: addressLine2.trim(),
      mobile: businessPhone.trim(),
      email: businessEmail.trim(),
      website: website.trim(),
    }
    const placeName = island.trim() || operatingName
    const place = await supabase
      .from("places")
      .insert({ business_id: businessId, name: placeName, address })
      .select("id")
      .single()
    if (place.error || !place.data) {
      setPending(false)
      setMessage(place.error?.message ?? "Couldn't save the main place.")
      return
    }
    const store = await supabase.from("locations").insert({
      business_id: businessId,
      place_id: place.data.id,
      name: operatingName,
      kind: "store",
      address,
      is_active: false,
      sales_channel: "physical",
    })
    setPending(false)
    if (store.error) {
      setMessage(store.error.message)
      return
    }
    onCreated(organizationId)
  }

  function onContinue() {
    if (pending) return
    if (step === 0) {
      const failed = accountError()
      setMessage(failed)
      if (!failed) setStep(1)
      return
    }
    if (step === 1) {
      if (!organization.trim()) {
        setMessage("Organization name is required.")
        return
      }
      setMessage(null)
      setStep(2)
      return
    }
    void save()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[min(40rem,calc(100%-2rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Register your business</DialogTitle>
          <DialogDescription>
            {step === 0
              ? "Confirm the account that owns this organization."
              : step === 1
                ? "The registry names the company. Its first business uses the retail point of sale."
                : "Places, registers, and staff are set on the organization canvas."}
          </DialogDescription>
          <ol className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            {steps.map((label, index) => (
              <li key={label} className={index === step ? "font-medium text-foreground" : undefined}>
                {index + 1}. {label}
              </li>
            ))}
          </ol>
        </DialogHeader>
        <FieldGroup>
          {step === 0 ? (
            <>
              <Field>
                <FieldLabel htmlFor="register-title">Title</FieldLabel>
                <select
                  id="register-title"
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                >
                  <option value="">—</option>
                  <option value="Mr">Mr</option>
                  <option value="Mrs">Mrs</option>
                  <option value="Ms">Ms</option>
                  <option value="Dr">Dr</option>
                </select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="register-first">First name</FieldLabel>
                  <Input id="register-first" value={firstName} autoComplete="given-name" onValueChange={setFirstName} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-last">Last name</FieldLabel>
                  <Input id="register-last" value={lastName} autoComplete="family-name" onValueChange={setLastName} />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="register-email">Email</FieldLabel>
                <Input id="register-email" value={email} readOnly />
              </Field>
              <Field>
                <FieldLabel htmlFor="register-phone">Your mobile</FieldLabel>
                <Input id="register-phone" value={phone} autoComplete="tel" onValueChange={setPhone} />
              </Field>
            </>
          ) : null}
          {step === 1 ? (
            <>
              <Field>
                <FieldLabel htmlFor="register-organization">Organization name</FieldLabel>
                <Input
                  id="register-organization"
                  value={organization}
                  autoComplete="organization"
                  onValueChange={(value) => {
                    setOrganization(value)
                    if (!businessEdited) setBusinessName(value)
                    setEntityType("")
                    setRegistryStatus("")
                    if (value.trim().length < 3) setLookup({ state: "idle" })
                  }}
                />
              </Field>
              {lookup.state === "loading" ? <p className="text-sm text-muted-foreground">Checking the Maldives Business Registry…</p> : null}
              {lookup.state === "error" ? (
                <p role="alert" className="text-sm text-muted-foreground">Registry lookup unavailable. You can continue with the name you typed.</p>
              ) : null}
              {lookup.state === "none" ? (
                <p className="text-sm text-muted-foreground">Not in the Maldives Business Registry. You can continue with the name you typed.</p>
              ) : null}
              {lookup.state === "matches" ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">{lookup.matches.length} matches in the Maldives Business Registry</p>
                  {lookup.matches.map((match, index) => (
                    <div key={`${match.name}-${match.type}-${index}`} className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">{match.name}</p>
                        <p className="text-xs text-muted-foreground">{match.type} · {match.status}</p>
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => choose(match)}>Use this</Button>
                    </div>
                  ))}
                </div>
              ) : null}
              <Field>
                <FieldLabel htmlFor="register-business">First business name</FieldLabel>
                <Input
                  id="register-business"
                  value={businessName}
                  onValueChange={(value) => {
                    setBusinessEdited(true)
                    setBusinessName(value)
                  }}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="register-industry">Industry</FieldLabel>
                <select
                  id="register-industry"
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                  value={industryOptions[0].value}
                  onChange={() => undefined}
                >
                  {industryOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </Field>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Desks</p>
                <p className="text-xs text-muted-foreground">These desks are already included for this business.</p>
                <div className="flex flex-wrap gap-2">
                  {includedDesks.map((desk) => (
                    <span key={desk} className="rounded-md bg-muted px-2 py-1 text-xs">{desk}</span>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="register-entity">Entity type</FieldLabel>
                  <select
                    id="register-entity"
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={entityType}
                    onChange={(event) => setEntityType(event.target.value === "company" ? "company" : "")}
                  >
                    <option value="">Choose later</option>
                    <option value="company">Company</option>
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-number">Registration number</FieldLabel>
                  <Input id="register-number" value={registrationNumber} onValueChange={setRegistrationNumber} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-currency">Currency</FieldLabel>
                  <select
                    id="register-currency"
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value)}
                  >
                    <option value="MVR">MVR</option>
                    <option value="USD">USD</option>
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-timezone">Time zone</FieldLabel>
                  <select
                    id="register-timezone"
                    className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                  >
                    <option value="Indian/Maldives">Indian/Maldives</option>
                    <option value="Asia/Dubai">Asia/Dubai</option>
                    <option value="UTC">UTC</option>
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-atoll">Atoll</FieldLabel>
                  <Input id="register-atoll" value={atoll} onValueChange={setAtoll} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-island">Island or city</FieldLabel>
                  <Input id="register-island" value={island} onValueChange={setIsland} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-postal">ZIP / postal code</FieldLabel>
                  <Input id="register-postal" value={postalCode} onValueChange={setPostalCode} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-country">Country</FieldLabel>
                  <Input id="register-country" value="Maldives" readOnly />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-line-1">Address line 1</FieldLabel>
                  <Input id="register-line-1" value={addressLine1} onValueChange={setAddressLine1} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-line-2">Address line 2</FieldLabel>
                  <Input id="register-line-2" value={addressLine2} onValueChange={setAddressLine2} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-business-phone">Business mobile</FieldLabel>
                  <Input id="register-business-phone" value={businessPhone} onValueChange={setBusinessPhone} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="register-business-email">Business email</FieldLabel>
                  <Input id="register-business-email" value={businessEmail} onValueChange={setBusinessEmail} />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="register-website">Website</FieldLabel>
                <Input id="register-website" value={website} onValueChange={setWebsite} />
              </Field>
            </>
          ) : null}
          {step === 2 ? (
            <p className="text-sm text-muted-foreground">
              {businessName.trim() || organization.trim()} uses the retail point of sale under {organization.trim() || "the organization"}. Continue to add places, registers, and staff.
            </p>
          ) : null}
          {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}
        </FieldGroup>
        <DialogFooter className="justify-between gap-3 sm:justify-between">
          {step === 0 ? <span /> : (
            <Button type="button" variant="outline" disabled={pending} onClick={() => setStep((current) => current - 1)}>
              Back
            </Button>
          )}
          <Button type="button" disabled={pending} onClick={onContinue}>
            {pending ? "Saving…" : step === 2 ? "Continue" : "Next"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
