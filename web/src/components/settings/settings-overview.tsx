"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { CompanySettings } from "@/components/company-settings"
import { pushIslandConfirm, pushIslandToast } from "@/lib/island-toast"
import { settingsItems } from "@/lib/nav"
import { useBusiness } from "@/lib/flow/use-business"
import { finishBusinessStorageWipe, removeBusinessStorage } from "@/lib/storage"

const descriptions: Record<string, string> = {
  "Business config": "Name, currency, locale, and timezone.",
  Taxes: "Tax ID, the register rate, and rates products can apply.",
  "Duty rates": "Import duty tariffs by HS code and the customs revenue fee.",
  Credit: "Customer credit limits, and what each customer still owes.",
  Locations: "Stores, warehouses, and the business address.",
  Registers: "Tills, accepted payments, and sales when stock is short.",
  "Print templates": "Receipt layout, and the invoice and order prefixes.",
  Staff: "People, roles, and access.",
  "Payment & billing": "Plan, renewal, and invoices.",
  Extensions: "Online store, accounting, and developer connections.",
}

type SetupSummary = {
  companyId: string
  company: string
  companyKind: string
  ownerId: string
  companyOwnerId: string
  industry: string
  places: string[]
  stores: string[]
  warehouses: string[]
  registers: string[]
  staff: number
  plan: string
}

export function SettingsOverview({ businessKey }: { businessKey: string }) {
  const router = useRouter()
  const { supabase, user, business, error } = useBusiness(businessKey)
  const [summary, setSummary] = useState("Loading business settings…")
  const [setup, setSetup] = useState<SetupSummary | null>(null)
  const [mapOpen, setMapOpen] = useState(false)

  useEffect(() => {
    if (!business) return
    let cancelled = false
    void (async () => {
      const [businessRow, locations, registers, members, subscription] = await Promise.all([
        supabase.from("businesses").select("owner_id, company_id, industry_id, companies(name, owner_id, kind)").eq("id", business.id).maybeSingle(),
        supabase.from("locations").select("id, name, kind, sales_channel, parent_store_id").eq("business_id", business.id).order("name"),
        supabase.from("registers").select("name, location_id").eq("business_id", business.id).order("name"),
        supabase.from("business_members").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("subscriptions").select("plan_id, plans(name)").eq("business_id", business.id).order("created_at", { ascending: false }).limit(1),
      ])
      if (cancelled) return
      const failed = businessRow.error ?? locations.error ?? registers.error ?? members.error ?? subscription.error
      if (failed) {
        setSummary(failed.message)
        setSetup(null)
        return
      }
      const companyId = businessRow.data?.company_id ?? ""
      const industryRow = businessRow.data?.industry_id
        ? await supabase.from("company_industries").select("name").eq("id", businessRow.data.industry_id).maybeSingle()
        : { data: null, error: null }
      if (cancelled) return
      if (industryRow.error) {
        setSummary(industryRow.error.message)
        return
      }
      const company = businessRow.data?.companies
      const companyName = company && !Array.isArray(company) ? company.name : ""
      const companyOwnerId = company && !Array.isArray(company) ? company.owner_id : ""
      const companyKind = company && !Array.isArray(company) ? company.kind : "company"
      const plan = subscription.data?.[0]?.plans
      const planName = plan && typeof plan === "object" && "name" in plan && typeof plan.name === "string" ? plan.name : "No plan"
      const locationRows = locations.data ?? []
      const next = {
        companyId,
        company: companyName,
        companyKind,
        ownerId: businessRow.data?.owner_id ?? "",
        companyOwnerId,
        industry: industryRow.data?.name ?? "",
        places: locationRows
          .filter((row) => (row.kind === "store" || row.kind === "site") && row.sales_channel !== "online")
          .map((row) => row.name),
        stores: locationRows.filter((row) => row.kind === "store" || row.kind === "site").map((row) => row.name),
        warehouses: locationRows.filter((row) => row.kind === "warehouse").map((row) => {
          if (!row.parent_store_id) return row.name
          return locationRows.find((store) => store.id === row.parent_store_id)?.name ?? row.name
        }),
        registers: (registers.data ?? []).map((row) => locationRows.find((store) => store.id === row.location_id)?.name ?? row.name),
        staff: members.count ?? 0,
        plan: planName,
      }
      setSetup(next)
      const parts = [
        next.company,
        next.industry,
        `${next.stores.length} location${next.stores.length === 1 ? "" : "s"}`,
        `${next.registers.length} register${next.registers.length === 1 ? "" : "s"}`,
        `${next.staff} staff`,
        next.plan,
      ].filter(Boolean)
      setSummary(parts.join(" · "))
    })()
    return () => {
      cancelled = true
    }
  }, [business, supabase])

  const links = business ? settingsItems(business.slug).filter((item) => item.label !== "Overview") : []
  const canDelete = Boolean(user && setup && (user.id === setup.ownerId || user.id === setup.companyOwnerId))

  function askDelete() {
    if (!business) return
    const title = business.name
    pushIslandConfirm(`Delete ${title}?`, () => {
      pushIslandConfirm(
        `${title} and its records will be deleted for good.`,
        () => {
          void (async () => {
            try {
              await removeBusinessStorage(supabase, business.id)
            } catch (storageError) {
              pushIslandToast(storageError instanceof Error ? storageError.message : "Could not remove business files.", "error")
              return
            }
            const { error: deleteError } = await supabase.rpc("delete_business", { p_business_id: business.id })
            if (deleteError) {
              pushIslandToast(deleteError.message, "error")
              return
            }
            try {
              await finishBusinessStorageWipe(supabase, business.id)
            } catch (storageError) {
              pushIslandToast(storageError instanceof Error ? storageError.message : "Business deleted, but leftover files could not be removed.", "error")
              router.push("/app")
              return
            }
            pushIslandToast(`${title} deleted.`, "success")
            router.push("/app")
          })()
        },
        { label: "Delete forever", destructive: true },
      )
    }, { label: "Continue" })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">Business settings</h1>
          <p className="text-sm text-muted-foreground">
            {business ? `${business.name}. ${summary}` : summary}
          </p>
        </div>
        {canDelete ? (
          <Button type="button" variant="destructive" onClick={askDelete}>
            Delete business
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {setup ? (
        <Card>
          <CardHeader>
            <CardTitle>{setup.company || "Company"}</CardTitle>
            <CardDescription>
              {setup.industry ? `${setup.industry}. ` : ""}
              {setup.companyKind === "personal" ? "Independent business. " : ""}
              This is the operations map for {business?.name ?? "this business"}.
              {setup.companyId ? (
                <>
                  {" "}
                  <button type="button" className="text-foreground underline-offset-4 hover:underline" onClick={() => setMapOpen(true)}>
                    Operations map
                  </button>
                </>
              ) : null}
            </CardDescription>
          </CardHeader>
          <div className="grid gap-4 px-6 pb-6 text-sm sm:grid-cols-2">
            <SetupList title="Locations" values={setup.places} empty="No location yet." />
            <SetupList title="Stores" values={setup.stores} empty="No store yet." />
            <SetupList title="Warehouses" values={setup.warehouses} empty="No warehouse yet." />
            <SetupList title="Registers" values={setup.registers} empty="No register yet." />
          </div>
        </Card>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {links.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Card className="h-full transition-colors hover:bg-muted/40">
              <CardHeader>
                <CardTitle>{item.label}</CardTitle>
                <CardDescription>{descriptions[item.label]}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
      {setup?.companyId ? (
        <CompanySettings
          companyId={setup.companyId}
          open={mapOpen}
          onOpenChange={setMapOpen}
        />
      ) : null}
    </div>
  )
}

function SetupList({ title, values, empty }: { title: string; values: string[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{title}</p>
      {values.length === 0 ? <p className="text-muted-foreground">{empty}</p> : null}
      {values.map((value) => (
        <p key={value} className="text-muted-foreground">{value}</p>
      ))}
    </div>
  )
}
