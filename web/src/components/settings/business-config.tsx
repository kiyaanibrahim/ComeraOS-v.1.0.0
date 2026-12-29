"use client"

import { useCallback, useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"

import { UnsavedChangesDialog, useUnsavedChanges } from "@/components/unsaved-changes"
import { Button } from "@/components/ui/button"
import { FormSkeleton, useListReady } from "@/components/ui/skeleton"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { ensureRetailIndustry } from "@/lib/industries"
import { slugFromName } from "@/lib/businesses"
import { uniqueBusinessMessage } from "@/lib/unique-name"
import { defaultBusinessCurrency, defaultBusinessTimezone } from "@/lib/business-locale"
import { useBusiness } from "@/lib/flow/use-business"

const currencies = { MVR: "MVR", USD: "USD", PKR: "PKR", AED: "AED", EUR: "EUR" }
const locales = { "en-US": "English (US)", "en-PK": "English (Pakistan)" }
const timezones = {
  "Indian/Maldives": "Indian/Maldives",
  "Asia/Karachi": "Asia/Karachi",
  UTC: "UTC",
  "Asia/Dubai": "Asia/Dubai",
  "Europe/London": "Europe/London",
  "America/New_York": "America/New_York",
}

async function availableSlug(
  supabase: ReturnType<typeof useBusiness>["supabase"],
  base: string,
  businessId: string,
) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`
    const { data } = await supabase.from("businesses").select("id").eq("slug", slug).maybeSingle()
    if (!data || data.id === businessId) return slug
  }
  return `${base}-${businessId.slice(0, 8)}`
}

function formSnapshot(values: {
  name: string
  currency: string
  locale: string
  timezone: string
  legalName: string
  industryId: string
}) {
  return JSON.stringify(values)
}

export function BusinessConfig({ businessKey }: { businessKey: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const { supabase, business, ready, error: loadError, reload } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [name, setName] = useState("")
  const [currency, setCurrency] = useState("USD")
  const [locale, setLocale] = useState("en-US")
  const [timezone, setTimezone] = useState("Asia/Karachi")
  const [legalName, setLegalName] = useState("")
  const [companyKind, setCompanyKind] = useState("company")
  const [industryId, setIndustryId] = useState("")
  const [saving, setSaving] = useState(false)
  const [baseline, setBaseline] = useState("")
  const current = formSnapshot({
    name,
    currency,
    locale,
    timezone,
    legalName,
    industryId,
  })
  const dirty = baseline !== "" && baseline !== current
  const unsaved = useUnsavedChanges(dirty)

  const load = useCallback(async () => {
    if (!business) return
    const [businessRow, settingsRow] = await Promise.all([
      supabase
        .from("businesses")
        .select("name, currency, locale, timezone, industry_id, company_id, companies(name, kind)")
        .eq("id", business.id)
        .maybeSingle(),
      supabase
        .from("business_settings")
        .select("legal_name")
        .eq("business_id", business.id)
        .maybeSingle(),
    ])
    if (businessRow.error || settingsRow.error) {
      toast.error(businessRow.error?.message ?? settingsRow.error?.message ?? "Couldn't load settings.")
      return
    }
    const companyId = businessRow.data?.company_id
    const retail = companyId ? await ensureRetailIndustry(supabase, companyId) : { id: null, error: null }
    if (retail.error) {
      toast.error(retail.error)
      return
    }
    if (retail.id && businessRow.data?.industry_id !== retail.id) {
      const assigned = await supabase.from("businesses").update({ industry_id: retail.id }).eq("id", business.id)
      if (assigned.error) {
        toast.error(assigned.error.message)
        return
      }
    }
    const company = businessRow.data?.companies
    const companyName = company && !Array.isArray(company) ? company.name : ""
    const nextKind = company && !Array.isArray(company) && company.kind === "personal" ? "personal" : "company"
    const next = {
      name: businessRow.data?.name ?? "",
      currency: businessRow.data?.currency || defaultBusinessCurrency,
      locale: businessRow.data?.locale || "en-US",
      timezone: businessRow.data?.timezone || defaultBusinessTimezone,
      legalName: companyName || settingsRow.data?.legal_name || "",
      industryId: retail.id ?? businessRow.data?.industry_id ?? "",
    }
    setName(next.name)
    setCurrency(next.currency)
    setLocale(next.locale)
    setTimezone(next.timezone)
    setLegalName(next.legalName)
    setCompanyKind(nextKind)
    setIndustryId(next.industryId)
    setBaseline(formSnapshot(next))
  }, [business, supabase])

  useEffect(() => {
    if (!business) return
    let stop = false
    void load().finally(() => {
      if (!stop) markReady()
    })
    return () => {
      stop = true
    }
  }, [business, load, markReady])

  async function save() {
    if (!business) return
    const nextName = name.trim()
    if (!nextName) {
      toast.error("Enter a business name.")
      return
    }
    setSaving(true)
    const nextSlug = await availableSlug(supabase, slugFromName(nextName), business.id)
    const businessResult = await supabase
      .from("businesses")
      .update({ name: nextName, slug: nextSlug, currency, locale, timezone, industry_id: industryId || null })
      .eq("id", business.id)
    setSaving(false)
    if (businessResult.error) {
      toast.error(uniqueBusinessMessage(businessResult.error))
      return
    }
    setBaseline(current)
    toast.success("Settings saved.")
    if (nextSlug !== business.slug) {
      router.replace(pathname.replace(`/app/${businessKey}`, `/app/${nextSlug}`))
      return
    }
    await reload()
  }

  const currencyItems = currency in currencies ? currencies : { ...currencies, [currency]: currency }
  const localeItems = locale in locales ? locales : { ...locales, [locale]: locale }
  const timezoneItems = timezone in timezones ? timezones : { ...timezones, [timezone]: timezone }

  return (
    <div className="flex flex-col gap-4">
      <UnsavedChangesDialog open={unsaved.open} onStay={unsaved.stay} onLeave={unsaved.leave} />
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Business config</h1>
        <p className="text-sm text-muted-foreground">Name, currency, locale, and timezone.</p>
      </div>
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      {listReady ? (
      <Card>
        <CardHeader>
          <CardTitle>Business</CardTitle>
          <CardDescription>These values apply across sales, inventory, and documents.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="business-name">Name</FieldLabel>
              <Input id="business-name" value={name} onValueChange={setName} />
            </Field>
            <Field>
              <FieldLabel htmlFor="legal-name">{companyKind === "personal" ? "Independent business" : "Company"}</FieldLabel>
              <Input id="legal-name" value={legalName} readOnly />
              <p className="text-sm text-muted-foreground">
                {companyKind === "personal" ? "The independent business name. Rename it from the business portfolio." : "The incorporated name. Rename it from the business portfolio."}
              </p>
            </Field>
            <Field>
              <FieldLabel htmlFor="business-industry">Industry</FieldLabel>
              <Input id="business-industry" value="Retail" readOnly />
              <p className="text-sm text-muted-foreground">Retail is the point of sale for this business.</p>
            </Field>
            <Field>
              <FieldLabel htmlFor="currency">Currency</FieldLabel>
              <Select value={currency} items={currencyItems} onValueChange={(value) => setCurrency(value ?? defaultBusinessCurrency)}>
                <SelectTrigger id="currency" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(currencyItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="locale">Locale</FieldLabel>
              <Select value={locale} items={localeItems} onValueChange={(value) => setLocale(value ?? "en-US")}>
                <SelectTrigger id="locale" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(localeItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="timezone">Timezone</FieldLabel>
              <Select value={timezone} items={timezoneItems} onValueChange={(value) => setTimezone(value ?? defaultBusinessTimezone)}>
                <SelectTrigger id="timezone" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(timezoneItems).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="button" disabled={!ready || !business || saving || !canManage} onClick={() => void save()}>
            {saving ? "Saving…" : "Save config"}
          </Button>
        </CardFooter>
      </Card>
      ) : (
        <FormSkeleton />
      )}
    </div>
  )
}
