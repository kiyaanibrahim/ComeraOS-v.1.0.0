"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { ChevronRight } from "lucide-react"

import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { FormSkeleton, useListReady } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/sonner"
import { useBusiness } from "@/lib/flow/use-business"
import { formatPhoneDisplay } from "@/lib/phone"
import { cn } from "@/lib/utils"

type Plan = {
  id: string
  name: string
  price: number
  interval: string
}

type Invoice = {
  id: string
  number: string
  status: string
  amount: number
  issued_on: string | null
}

type Contact = {
  email: string | null
  phone: string | null
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "MVR",
  }).format(value)
}

function day(value: string | null) {
  if (!value) return "—"
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .replace(/ /g, "-")
}

function every(interval: string) {
  if (interval === "year") return "Every year"
  if (interval === "month") return "Every month"
  return interval
}

function cadence(interval: string) {
  if (interval === "year") return "Yearly"
  if (interval === "month") return "Monthly"
  return interval
}

function per(interval: string) {
  if (interval === "year") return "year"
  if (interval === "month") return "month"
  return interval
}

function subscriptionStatus(status: string | null) {
  if (status === "active") return { status: "active", label: "Live" }
  if (status === "trialing") return { status: "trialing", label: "Trial" }
  if (status === "past_due") return { status: "past_due", label: "Past due" }
  if (status === "canceled") return { status: "canceled", label: "Canceled" }
  return null
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{children}</dd>
    </div>
  )
}

export function BillingDesk({ businessKey }: { businessKey: string }) {
  const { supabase, user, business, error: loadError } = useBusiness(businessKey)
  const { ready: listReady, markReady } = useListReady(business?.id)
  const [plans, setPlans] = useState<Plan[]>([])
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null)
  const [planId, setPlanId] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [contact, setContact] = useState<Contact>({ email: null, phone: null })
  const [savingId, setSavingId] = useState<string | null>(null)
  const [plansOpen, setPlansOpen] = useState(false)
  const [openInvoice, setOpenInvoice] = useState<Invoice | null>(null)

  const reload = useCallback(async () => {
    if (!business) return
    const [planResult, subscriptionResult, invoiceResult, profileResult] = await Promise.all([
      supabase.from("plans").select("id, name, price, interval, active").eq("active", true).order("price"),
      supabase
        .from("subscriptions")
        .select("id, plan_id, status, created_at")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(1),
      supabase
        .from("platform_invoices")
        .select("id, number, status, amount, due_on, created_at")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false }),
      user
        ? supabase.from("profiles_directory").select("email, phone").eq("id", user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])
    if (planResult.error || subscriptionResult.error || invoiceResult.error) {
      toast.error(planResult.error?.message ?? subscriptionResult.error?.message ?? invoiceResult.error?.message ?? "Couldn't load billing.")
      return
    }
    setPlans(
      (planResult.data ?? []).map((plan) => ({
        id: plan.id,
        name: plan.name,
        price: Number(plan.price),
        interval: plan.interval,
      })),
    )
    const current = subscriptionResult.data?.[0]
    setSubscriptionId(current?.id ?? null)
    setPlanId(current?.plan_id ?? null)
    setStatus(current?.status ?? null)
    setInvoices(
      (invoiceResult.data ?? []).map((invoice) => ({
        id: invoice.id,
        number: invoice.number,
        status: invoice.status,
        amount: Number(invoice.amount),
        issued_on: invoice.created_at ?? invoice.due_on,
      })),
    )
    setContact({
      email: profileResult.data?.email ?? user?.email ?? null,
      phone: profileResult.data?.phone ?? null,
    })
  }, [business, supabase, user])

  useEffect(() => {
    if (!business) return
    let stop = false
    void reload().finally(() => {
      if (!stop) markReady()
    })
    return () => {
      stop = true
    }
  }, [business, reload, markReady])

  async function choosePlan(nextPlanId: string) {
    if (!business || nextPlanId === planId) return
    const next = plans.find((plan) => plan.id === nextPlanId)
    setSavingId(nextPlanId)
    const days = next?.interval === "year" ? 365 : 30
    const period = new Date(Date.now() + days * 86400000).toISOString()
    const result = subscriptionId
      ? await supabase
          .from("subscriptions")
          .update({ plan_id: nextPlanId, status: "active", current_period_end: period })
          .eq("id", subscriptionId)
          .eq("business_id", business.id)
      : await supabase.from("subscriptions").insert({
          business_id: business.id,
          plan_id: nextPlanId,
          status: "active",
          current_period_end: period,
        })
    setSavingId(null)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    toast.success("Plan updated.")
    setPlansOpen(false)
    await reload()
  }

  const current = plans.find((plan) => plan.id === planId)
  const currency = business?.currency ?? "USD"
  const live = subscriptionStatus(status)
  const quantity = current ? 1 : 0
  const unit = current ? money(current.price, currency) : null
  const total = current ? money(current.price * quantity, currency) : null

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-xl font-medium tracking-tight">Payment & billing</h1>
          <p className="text-sm text-muted-foreground">Your subscription, what it costs, and its invoices.</p>
        </div>
        <Button type="button" variant="outline" disabled={!business} onClick={() => setPlansOpen(true)}>
          Change plan
        </Button>
      </div>
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      {listReady ? (
      <>
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-sm font-medium">Billing details</h2>
        <div className="rounded-xl border px-5 py-5">
          <dl className="grid gap-x-8 gap-y-7 sm:grid-cols-3">
            <Detail label="Plan">{current?.name ?? "—"}</Detail>
            <Detail label="Billing interval">{current ? every(current.interval) : "—"}</Detail>
            <Detail label="Status">
              {live ? <StatusBadge status={live.status} label={live.label} /> : "—"}
            </Detail>
            <Detail label="Bill to">{business?.name ?? "—"}</Detail>
            <Detail label="Billing email">{contact.email ?? "—"}</Detail>
            <Detail label="Billing mobile">{formatPhoneDisplay(contact.phone) || "—"}</Detail>
            <Detail label="Charge type">Invoice will be emailed</Detail>
          </dl>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-sm font-medium">Subscription</h2>
          <p className="text-sm text-muted-foreground">Your active subscription details.</p>
        </div>
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="h-11 px-4 font-normal text-muted-foreground">Name</TableHead>
                <TableHead className="h-11 px-4 text-center font-normal text-muted-foreground">Quantity</TableHead>
                <TableHead className="h-11 px-4 text-right font-normal text-muted-foreground">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {current && unit && total ? (
                <TableRow>
                  <TableCell className="px-4 py-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium">{current.name} — {cadence(current.interval)}</span>
                      <span className="text-muted-foreground">{unit} / {per(current.interval)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-center">{quantity}</TableCell>
                  <TableCell className="px-4 py-3 text-right">{total} / {per(current.interval)}</TableCell>
                </TableRow>
              ) : (
                <TableRow>
                  <TableCell colSpan={3} className="px-4 py-6 text-muted-foreground">
                    No plan selected yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-sm font-medium">Invoices</h2>
          <p className="text-sm text-muted-foreground">
            All your invoices. If you need a past invoice that isn&apos;t here, please contact us.
          </p>
        </div>
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="h-11 px-4 font-normal text-muted-foreground">Number</TableHead>
                <TableHead className="h-11 px-4 font-normal text-muted-foreground">Date</TableHead>
                <TableHead className="h-11 px-4 font-normal text-muted-foreground">Status</TableHead>
                <TableHead className="h-11 px-4 text-right font-normal text-muted-foreground">Total</TableHead>
                <TableHead className="h-11 w-10 px-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="px-4 py-6 text-muted-foreground">
                    No invoices yet.
                  </TableCell>
                </TableRow>
              ) : (
                invoices.map((invoice) => (
                  <TableRow key={invoice.id} className="cursor-pointer" onClick={() => setOpenInvoice(invoice)}>
                    <TableCell className="px-4 py-3 font-medium">{invoice.number}</TableCell>
                    <TableCell className="px-4 py-3">{day(invoice.issued_on)}</TableCell>
                    <TableCell className="px-4 py-3">
                      <StatusBadge status={invoice.status} />
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right">{money(invoice.amount, currency)}</TableCell>
                    <TableCell className="px-4 py-3">
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
      </>
      ) : (
        <FormSkeleton sections={3} />
      )}

      <Dialog open={plansOpen} onOpenChange={setPlansOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change plan</DialogTitle>
            <DialogDescription>
              {business ? `Pick the plan for ${business.name}.` : "Pick a plan."}
            </DialogDescription>
          </DialogHeader>
          {plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">Plans appear here once they are published.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {plans.map((plan) => {
                const selected = plan.id === planId
                return (
                  <button
                    key={plan.id}
                    type="button"
                    disabled={!business || savingId !== null}
                    onClick={() => void choosePlan(plan.id)}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-lg border px-3 py-3 text-left transition-colors hover:bg-muted/50 disabled:opacity-50",
                      selected && "border-foreground",
                    )}
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="font-medium">{plan.name}</span>
                      <span className="text-sm text-muted-foreground">{selected ? "Current plan" : cadence(plan.interval)}</span>
                    </span>
                    <span className="text-sm">{money(plan.price, currency)} / {per(plan.interval)}</span>
                  </button>
                )
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={openInvoice !== null} onOpenChange={(open) => { if (!open) setOpenInvoice(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{openInvoice?.number ?? "Invoice"}</DialogTitle>
            <DialogDescription>Invoice for {business?.name ?? "this business"}.</DialogDescription>
          </DialogHeader>
          {openInvoice ? (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Detail label="Date">{day(openInvoice.issued_on)}</Detail>
              <Detail label="Status">
                <StatusBadge status={openInvoice.status} />
              </Detail>
              <Detail label="Total">{money(openInvoice.amount, currency)}</Detail>
              <Detail label="Bill to">{business?.name ?? "—"}</Detail>
            </dl>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
