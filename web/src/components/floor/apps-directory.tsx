"use client"

import { useEffect, useMemo, useState } from "react"

import { AppMark } from "@/components/floor/app-mark"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { useShellData } from "@/components/shell/shell-data"
import { EXTENSIONS_CHANGED, extensionModules, floorApps } from "@/lib/nav"
import { categoryForBusiness } from "@/lib/retail-category"
import { createClient } from "@/lib/supabase/client"

const later = [{ name: "Human Resources", detail: "Attendance, payroll, leave, and employee management." }]

export function AppsDirectory({ businessKey }: { businessKey: string }) {
  const supabase = useMemo(() => createClient(), [])
  const shellData = useShellData()
  const category = categoryForBusiness(businessKey, shellData.businesses, shellData.business?.record)
  const apps = floorApps(businessKey, category)
  const optional = extensionModules(businessKey)
  const [businessId, setBusinessId] = useState<string | null>(null)
  const [enabled, setEnabled] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stopped = false
    void (async () => {
      const business = await supabase.from("businesses").select("id").eq("slug", businessKey).maybeSingle()
      if (stopped || !business.data) return
      setBusinessId(business.data.id)
      const caps = await supabase
        .from("business_capabilities")
        .select("capability_key, enabled")
        .eq("business_id", business.data.id)
      if (stopped) return
      setEnabled(new Set((caps.data ?? []).filter((row) => row.enabled).map((row) => row.capability_key)))
    })()
    return () => {
      stopped = true
    }
  }, [businessKey, supabase])

  async function setInstalled(moduleId: string, on: boolean) {
    const entry = optional.find((item) => item.id === moduleId)
    if (!entry || !businessId) return
    setBusy(moduleId)
    setError(null)
    const result = await supabase.from("business_capabilities").upsert(
      entry.keys.map((key) => ({
        business_id: businessId,
        capability_key: key,
        enabled: on,
      })),
      { onConflict: "business_id,capability_key" },
    )
    setBusy(null)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setEnabled((current) => {
      const next = new Set(current)
      for (const key of entry.keys) {
        if (on) next.add(key)
        else next.delete(key)
      }
      return next
    })
    window.dispatchEvent(new Event(EXTENSIONS_CHANGED))
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Apps</h1>
        <p className="text-sm text-muted-foreground">
          POS, Customers, Products, Inventory, and Settings come with the business. Install the rest when this floor needs them.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {apps.map((app) => {
          const installed = app.keys == null || app.keys.every((key) => enabled.has(key))
          return (
            <Card key={app.id}>
              <CardHeader>
                <div className="flex items-center gap-3">
                  <AppMark id={app.id} />
                  <div className="min-w-0">
                    <CardTitle>{app.title}</CardTitle>
                    <CardDescription>{app.keys == null ? "Included" : installed ? "Installed" : "Not installed"}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{app.detail}</p>
              </CardContent>
              {app.keys ? (
                <CardFooter>
                  <Button
                    variant={installed ? "outline" : "default"}
                    disabled={busy === app.id || !businessId}
                    onClick={() => void setInstalled(app.id, !installed)}
                  >
                    {installed ? "Remove" : "Install"}
                  </Button>
                </CardFooter>
              ) : null}
            </Card>
          )
        })}
        {later.map((app) => (
          <Card key={app.name}>
            <CardHeader>
              <CardTitle>{app.name}</CardTitle>
              <CardDescription>Not available yet</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{app.detail}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
