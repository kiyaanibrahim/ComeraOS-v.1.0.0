"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"

import { UnsavedChangesDialog, useUnsavedChanges } from "@/components/unsaved-changes"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { TableSkeleton, useListReady } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/sonner"
import { useCanManage } from "@/lib/access"
import { availableCredit, effectiveCreditLimit, roundMoney } from "@/lib/credit"
import { money } from "@/lib/flow/format"
import { callRpc } from "@/lib/flow/rpc"
import { useBusiness } from "@/lib/flow/use-business"

type CreditCustomer = {
  id: string
  name: string
  status: string
  credit_limit: number
}

type BalanceRow = {
  customer_id: string
  outstanding: number | string
}

function policySnapshot(values: { enabled: boolean; defaultLimit: string; maxLimit: string }) {
  return JSON.stringify(values)
}

export function CreditDesk({ businessKey }: { businessKey: string }) {
  const { supabase, business, error } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const canManage = useCanManage(supabase, business?.id ?? null)
  const [enabled, setEnabled] = useState(true)
  const [defaultLimit, setDefaultLimit] = useState("0")
  const [maxLimit, setMaxLimit] = useState("0")
  const [baseline, setBaseline] = useState("")
  const [customers, setCustomers] = useState<CreditCustomer[]>([])
  const [limits, setLimits] = useState<Record<string, string>>({})
  const [owed, setOwed] = useState<Record<string, number>>({})
  const [savingPolicy, setSavingPolicy] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)

  const current = policySnapshot({ enabled, defaultLimit, maxLimit })
  const dirty = baseline !== "" && baseline !== current
  const unsaved = useUnsavedChanges(dirty)
  const cap = roundMoney(Number(maxLimit) || 0)
  const savedPolicy = useMemo(() => {
    if (!baseline) return { enabled: true, maxLimit: 0 }
    const parsed = JSON.parse(baseline) as { enabled: boolean; maxLimit: string }
    return { enabled: parsed.enabled, maxLimit: roundMoney(Number(parsed.maxLimit) || 0) }
  }, [baseline])

  const load = useCallback(async () => {
    if (!business) return
    const [settingsRes, customerRes, balances] = await Promise.all([
      supabase
        .from("business_settings")
        .select("credit_enabled, default_credit_limit, max_credit_limit")
        .eq("business_id", business.id)
        .maybeSingle(),
      supabase
        .from("customers")
        .select("id, name, status, credit_limit")
        .eq("business_id", business.id)
        .order("name")
        .limit(1000),
      callRpc<BalanceRow[]>(supabase, "customer_credit_balances", { p_business_id: business.id }).catch((cause: unknown) => {
        toast.error(cause instanceof Error ? cause.message : "Couldn't load outstanding balances.")
        return [] as BalanceRow[]
      }),
    ])
    if (settingsRes.error || customerRes.error) {
      toast.error(settingsRes.error?.message ?? customerRes.error?.message ?? "Couldn't load credit settings.")
      return
    }
    const next = {
      enabled: settingsRes.data?.credit_enabled !== false,
      defaultLimit: String(settingsRes.data?.default_credit_limit ?? 0),
      maxLimit: String(settingsRes.data?.max_credit_limit ?? 0),
    }
    const rows = (customerRes.data ?? []) as CreditCustomer[]
    const nextOwed: Record<string, number> = {}
    for (const row of balances) {
      nextOwed[row.customer_id] = Number(row.outstanding) || 0
    }
    setEnabled(next.enabled)
    setDefaultLimit(next.defaultLimit)
    setMaxLimit(next.maxLimit)
    setBaseline(policySnapshot(next))
    setCustomers(rows)
    setLimits(Object.fromEntries(rows.map((row) => [row.id, String(row.credit_limit ?? 0)])))
    setOwed(nextOwed)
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

  const ordered = useMemo(() => {
    return [...customers].sort((a, b) => {
      const gap = (owed[b.id] ?? 0) - (owed[a.id] ?? 0)
      if (gap !== 0) return gap
      return a.name.localeCompare(b.name)
    })
  }, [customers, owed])

  const totalOutstanding = useMemo(
    () => roundMoney(Object.values(owed).reduce((sum, amount) => sum + amount, 0)),
    [owed],
  )
  const owingCount = ordered.filter((customer) => (owed[customer.id] ?? 0) > 0).length

  async function savePolicy() {
    if (!business || !canManage) return
    const nextDefault = roundMoney(Number(defaultLimit))
    const nextMax = roundMoney(Number(maxLimit))
    if (!Number.isFinite(nextDefault) || nextDefault < 0 || !Number.isFinite(nextMax) || nextMax < 0) {
      toast.error("Credit limits must be zero or more.")
      return
    }
    if (nextMax > 0 && nextDefault > nextMax) {
      toast.error("The default credit limit cannot exceed the maximum.")
      return
    }
    setSavingPolicy(true)
    const result = await supabase
      .from("business_settings")
      .update({
        credit_enabled: enabled,
        default_credit_limit: nextDefault,
        max_credit_limit: nextMax,
      })
      .eq("business_id", business.id)
    setSavingPolicy(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    const next = { enabled, defaultLimit: String(nextDefault), maxLimit: String(nextMax) }
    setDefaultLimit(next.defaultLimit)
    setMaxLimit(next.maxLimit)
    setBaseline(policySnapshot(next))
    toast.success("Credit settings saved.")
  }

  async function saveLimit(customer: CreditCustomer) {
    if (!business || !canManage) return
    const rawLimit = (limits[customer.id] ?? "").trim()
    const nextLimit = roundMoney(Number(rawLimit))
    if (rawLimit === "" || !Number.isFinite(nextLimit) || nextLimit < 0) {
      toast.error("Credit limit must be zero or more.")
      setLimits((currentLimits) => ({ ...currentLimits, [customer.id]: String(customer.credit_limit ?? 0) }))
      return
    }
    if (savedPolicy.maxLimit > 0 && nextLimit > savedPolicy.maxLimit) {
      toast.error(`Credit limit cannot exceed the business maximum of ${money(savedPolicy.maxLimit, business.currency)}.`)
      setLimits((currentLimits) => ({ ...currentLimits, [customer.id]: String(customer.credit_limit ?? 0) }))
      return
    }
    if (nextLimit === roundMoney(Number(customer.credit_limit))) return
    setSavingId(customer.id)
    const result = await supabase
      .from("customers")
      .update({ credit_limit: nextLimit })
      .eq("id", customer.id)
      .eq("business_id", business.id)
    setSavingId(null)
    if (result.error) {
      toast.error(result.error.message)
      setLimits((currentLimits) => ({ ...currentLimits, [customer.id]: String(customer.credit_limit ?? 0) }))
      return
    }
    setCustomers((currentCustomers) =>
      currentCustomers.map((row) => (row.id === customer.id ? { ...row, credit_limit: nextLimit } : row)),
    )
    setLimits((currentLimits) => ({ ...currentLimits, [customer.id]: String(nextLimit) }))
    toast.success(`${customer.name} credit limit saved.`)
  }

  return (
    <div className="flex flex-col gap-4">
      <UnsavedChangesDialog open={unsaved.open} onStay={unsaved.stay} onLeave={unsaved.leave} />
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Credit</h1>
        <p className="text-sm text-muted-foreground">
          Set who can buy on account, and see what customers still owe.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {listReady ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Credit controls</CardTitle>
              <CardDescription>
                {enabled
                  ? "The register can sell on credit up to each customer's limit."
                  : "Credit sales are off. Customers can still pay what they owe."}
                {cap > 0 ? ` No customer limit can be saved above ${business ? money(cap, business.currency) : maxLimit}.` : " A maximum of 0 means there is no cap."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel htmlFor="credit-enabled">Allow sales on credit</FieldLabel>
                    <Switch
                      id="credit-enabled"
                      checked={enabled}
                      disabled={!canManage}
                      onCheckedChange={setEnabled}
                    />
                  </div>
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="default-credit">Default credit limit</FieldLabel>
                    <Input
                      id="default-credit"
                      type="number"
                      min={0}
                      step="0.01"
                      value={defaultLimit}
                      disabled={!canManage}
                      onValueChange={setDefaultLimit}
                    />
                    <p className="text-sm text-muted-foreground">New customers start with this limit.</p>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="max-credit">Maximum credit limit</FieldLabel>
                    <Input
                      id="max-credit"
                      type="number"
                      min={0}
                      step="0.01"
                      value={maxLimit}
                      disabled={!canManage}
                      onValueChange={setMaxLimit}
                    />
                    <p className="text-sm text-muted-foreground">0 means no maximum.</p>
                  </Field>
                </div>
              </FieldGroup>
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="button" disabled={!canManage || savingPolicy || !dirty} onClick={() => void savePolicy()}>
                {savingPolicy ? "Saving…" : "Save controls"}
              </Button>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Outstanding</CardTitle>
              <CardDescription>
                {business ? money(totalOutstanding, business.currency) : totalOutstanding} owed
                {owingCount === 1 ? " by 1 customer." : ` by ${owingCount} customers.`}
                {" "}Limits save when you leave the field.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {ordered.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No customers yet</EmptyTitle>
                    <EmptyDescription>Add a customer in CRM, then set a credit limit here.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Customer</TableHead>
                        <TableHead className="text-right">Credit limit</TableHead>
                        <TableHead className="text-right">Outstanding</TableHead>
                        <TableHead className="text-right">Available</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ordered.map((customer) => {
                        const outstanding = owed[customer.id] ?? 0
                        const limitValue = Number(limits[customer.id])
                        const available = availableCredit(outstanding, limitValue, savedPolicy.maxLimit)
                        const overCap = savedPolicy.maxLimit > 0 && roundMoney(Number(customer.credit_limit)) > savedPolicy.maxLimit
                        return (
                          <TableRow key={customer.id}>
                            <TableCell>
                              <Link
                                href={`/app/${businessKey}/crm/${customer.id}`}
                                className="font-medium underline-offset-4 hover:underline"
                              >
                                {customer.name}
                              </Link>
                              {customer.status === "inactive" ? (
                                <p className="text-xs text-muted-foreground">Inactive</p>
                              ) : null}
                              {overCap ? (
                                <p className="text-xs text-destructive">Above the business maximum.</p>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                className="ml-auto w-28 text-right"
                                type="number"
                                min={0}
                                step="0.01"
                                aria-label={`${customer.name} credit limit`}
                                value={limits[customer.id] ?? "0"}
                                disabled={!canManage || savingId === customer.id}
                                onValueChange={(value) => setLimits((currentLimits) => ({ ...currentLimits, [customer.id]: value }))}
                                onBlur={() => void saveLimit(customer)}
                              />
                            </TableCell>
                            <TableCell className={outstanding > 0 ? "text-right font-medium tabular-nums" : "text-right text-muted-foreground tabular-nums"}>
                              {business ? money(outstanding, business.currency) : outstanding}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {savedPolicy.enabled ? (business ? money(available, business.currency) : available) : "—"}
                              {savedPolicy.enabled && savedPolicy.maxLimit > 0 && roundMoney(limitValue) > savedPolicy.maxLimit ? (
                                <p className="text-xs">of {business ? money(effectiveCreditLimit(limitValue, savedPolicy.maxLimit), business.currency) : savedPolicy.maxLimit}</p>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <TableSkeleton />
      )}
    </div>
  )
}
