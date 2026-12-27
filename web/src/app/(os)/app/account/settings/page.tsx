"use client"

import { useEffect, useState } from "react"

import { StatusBadge } from "@/components/analytics/status-badge"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/sonner"
import { defaultBusinessTimezone } from "@/lib/business-locale"
import { createClient } from "@/lib/supabase/client"

const timezones = {
  "Indian/Maldives": "Indian/Maldives",
  "Asia/Karachi": "Asia/Karachi",
  UTC: "UTC",
  "Asia/Dubai": "Asia/Dubai",
  "America/New_York": "America/New_York",
}

export default function AccountSettingsPage() {
  const [emailAlerts, setEmailAlerts] = useState(true)
  const [integrityAlerts, setIntegrityAlerts] = useState(true)
  const [timezone, setTimezone] = useState(defaultBusinessTimezone)
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    let active = true
    async function load() {
      const { data: claims } = await supabase.auth.getClaims()
      const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null
      if (!userId) {
        if (active) setReady(true)
        return
      }
      const { data, error } = await supabase
        .from("account_settings")
        .select("timezone")
        .eq("user_id", userId)
        .maybeSingle()
      if (!active) return
      if (error) toast.error(error.message)
      setTimezone(data?.timezone || defaultBusinessTimezone)
      setReady(true)
    }
    void load()
    return () => {
      active = false
    }
  }, [])

  async function save() {
    const supabase = createClient()
    const { data: claims } = await supabase.auth.getClaims()
    const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null
    if (!userId) {
      toast.error("Sign in to save settings.")
      return
    }
    setSaving(true)
    const { error } = await supabase
      .from("account_settings")
      .update({ timezone, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
    setSaving(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success("Settings saved.")
  }

  const timezoneItems = timezone in timezones ? timezones : { ...timezones, [timezone]: timezone }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">
          Account Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Notification and account-level preferences.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusBadge tone={emailAlerts ? "positive" : "negative"}>
          {emailAlerts ? "Email on" : "Email off"}
        </StatusBadge>
        <StatusBadge tone={integrityAlerts ? "positive" : "negative"}>
          {integrityAlerts ? "Audit on" : "Audit off"}
        </StatusBadge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Theme for the whole app.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field orientation="horizontal">
            <div className="flex flex-1 flex-col gap-1">
              <FieldLabel>Color theme</FieldLabel>
              <FieldDescription>
                Toggle light and dark. The new theme expands from the button.
              </FieldDescription>
            </div>
            <ThemeToggle />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>Account timezone. Sales, bills, and greetings follow each business clock and currency.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="timezone">Timezone</FieldLabel>
              <Select
                value={timezone}
                items={timezoneItems}
                onValueChange={(value) => setTimezone(value ?? defaultBusinessTimezone)}
                disabled={!ready}
              >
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
            <Field>
              <FieldLabel>Display currency</FieldLabel>
              <FieldDescription>
                Each business sets the currency it trades in. Open Business config to change it.
              </FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <Switch id="email-alerts" checked={emailAlerts} onCheckedChange={setEmailAlerts} />
              <FieldLabel htmlFor="email-alerts">Email alerts</FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Switch
                id="integrity-alerts"
                checked={integrityAlerts}
                onCheckedChange={setIntegrityAlerts}
              />
              <FieldLabel htmlFor="integrity-alerts">Audit alerts</FieldLabel>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="button" disabled={!ready || saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save settings"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
