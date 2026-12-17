"use client"

import { useEffect, useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { EXTENSIONS_CHANGED, extensionModules } from "@/lib/nav"
import { createClient } from "@/lib/supabase/client"

const later = [
  { name: "Human Resources", detail: "Attendance, payroll, leave, and employee management." },
  { name: "Manufacturing", detail: "Raw materials, bills of materials, and production." },
  { name: "CRM", detail: "Customer segmentation, loyalty, and marketing." },
  { name: "Advanced Reporting", detail: "Custom reports, forecasting, and deeper analytics." },
]

export function ExtensionsPage({ businessKey }: { businessKey: string }) {
  const supabase = useMemo(() => createClient(), [])
  const modules = extensionModules(businessKey)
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

  async function setConnected(moduleId: string, on: boolean) {
    const module = modules.find((item) => item.id === moduleId)
    if (!module || !businessId) return
    setBusy(moduleId)
    setError(null)
    const result = await supabase.from("business_capabilities").upsert(
      module.keys.map((key) => ({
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
      for (const key of module.keys) {
        if (on) next.add(key)
        else next.delete(key)
      }
      return next
    })
    window.dispatchEvent(new Event(EXTENSIONS_CHANGED))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Extensions</h1>
        <p className="text-sm text-muted-foreground">
          Comera POS is the base. Connect an add-on to place it in the sidebar.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map((module) => {
          const connected = module.keys.every((key) => enabled.has(key))
          return (
            <Card key={module.id}>
              <CardHeader>
                <CardTitle>{module.title}</CardTitle>
                <CardDescription>{connected ? "Connected" : "Not connected"}</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{module.detail}</p>
              </CardContent>
              <CardFooter>
                <Button
                  variant={connected ? "outline" : "default"}
                  disabled={busy === module.id || !businessId}
                  onClick={() => void setConnected(module.id, !connected)}
                >
                  {connected ? "Disconnect" : "Connect"}
                </Button>
              </CardFooter>
            </Card>
          )
        })}
        {later.map((module) => (
          <Card key={module.name}>
            <CardHeader>
              <CardTitle>{module.name}</CardTitle>
              <CardDescription>Not available yet</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{module.detail}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
