"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { CashCounter, countPayload, countTotal, emptyCount } from "@/components/pos/pos-cash"
import { PosScreen } from "@/components/pos/pos-screen"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageSkeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { money } from "@/lib/flow/format"
import { formatInZone } from "@/lib/zoned-time"
import { callRpc } from "@/lib/flow/rpc"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { cn } from "@/lib/utils"

type LocationRow = {
  id: string
  name: string
  kind: string
  parent_store_id: string | null
  is_active: boolean
}
type RegisterRow = {
  id: string
  name: string
  location_id: string
  warehouse_id: string
  status: string
}
type PaymentRow = { method: string; amount: number; status: string }
type SessionView = {
  id: string
  register_id: string
  opening_cash: number
  opened_at: string
  opened_by: string | null
  status: string
  openerName: string | null
  payments: PaymentRow[]
  cashMoveNet: number
}
type SessionTotals = {
  cashSales: number
  cardSales: number
  bankSales: number
  saleCount: number
  expectedCash: number
}

function openDuration(opened: string, now: number) {
  const mins = Math.max(0, Math.round((now - new Date(opened).getTime()) / 60000))
  if (mins < 1) return "less than a minute"
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  const rest = mins % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

function openedClock(opened: string, timeZone: string) {
  return formatInZone(opened, timeZone, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }, "en-US")
}
function totalsFor(view: SessionView): SessionTotals {
  const succeeded = view.payments.filter((row) => row.status === "succeeded")
  const by = (want: string) => succeeded.filter((row) => row.method === want).reduce((sum, row) => sum + Number(row.amount), 0)
  const cashSales = by("cash")
  return {
    cashSales,
    cardSales: by("card"),
    bankSales: by("bank_transfer"),
    saleCount: succeeded.length,
    expectedCash: view.opening_cash + cashSales + view.cashMoveNet,
  }
}

type CountMode = "idle" | "open" | "close"
type CloseSummary = {
  opening_cash: number
  cash_sales: number
  card_sales: number
  bank_transfer_sales: number
  sale_count: number
  expected_cash: number
  counted_cash: number
  cash_difference: number
}

export function PosRegister({ businessKey }: { businessKey: string }) {
  return (
    <PosScreen
      businessKey={businessKey}
      title="Register"
      description="Open and close each register."
      action={
        <Button nativeButton={false} variant="outline" render={<Link href={`/app/${businessKey}/pos`} />}>
          Go to Sell
        </Button>
      }
    >
      {({ business, supabase }) => <RegisterDesk business={business} supabase={supabase} />}
    </PosScreen>
  )
}

function RegisterDesk({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const searchParams = useSearchParams()
  const requestedRegister = searchParams.get("register")
  const focusedCard = useRef<HTMLDivElement | null>(null)
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [registers, setRegisters] = useState<RegisterRow[]>([])
  const [sessions, setSessions] = useState<SessionView[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [registerId, setRegisterId] = useState("")
  const [mode, setMode] = useState<CountMode>("idle")
  const [summary, setSummary] = useState<CloseSummary | null>(null)
  const [cashCount, setCashCount] = useState(() => emptyCount(business.currency))
  const [userId, setUserId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listReady, setListReady] = useState(false)

  const load = useCallback(async () => {
    try {
    const [locationRes, registerRes, authRes] = await Promise.all([
      supabase
        .from("locations")
        .select("id, name, kind, parent_store_id, is_active")
        .eq("business_id", business.id)
        .order("name"),
      supabase
        .from("registers")
        .select("id, name, location_id, warehouse_id, status")
        .eq("business_id", business.id)
        .eq("status", "active")
        .order("name"),
      supabase.auth.getUser(),
    ])
    const error = locationRes.error || registerRes.error
    if (error) toast.error(error.message)
    setUserId(authRes.data.user?.id ?? null)

    const places = locationRes.data ?? []
    const tills = (registerRes.data ?? []).filter(
      (row): row is RegisterRow => Boolean(row.location_id && row.warehouse_id),
    )
    setLocations(places)
    setRegisters(tills)

    const sessionRes = await supabase
      .from("register_sessions")
      .select("id, register_id, opening_cash, opened_at, opened_by, status")
      .eq("business_id", business.id)
      .eq("status", "open")
    if (sessionRes.error) toast.error(sessionRes.error.message)
    const openSessions = (sessionRes.data ?? [])
      .filter((row) => tills.some((till) => till.id === row.register_id))
      .map((row) => ({
        id: row.id,
        register_id: row.register_id,
        opening_cash: Number(row.opening_cash),
        opened_at: row.opened_at,
        opened_by: row.opened_by,
        status: row.status,
      }))
    if (openSessions.length === 0) {
      setSessions([])
      return
    }

    const sessionIds = openSessions.map((row) => row.id)
    const openerIds = [...new Set(openSessions.map((row) => row.opened_by).filter((id): id is string => Boolean(id)))]
    const [paymentRes, moveRes, profiles] = await Promise.all([
      supabase
        .from("payments")
        .select("method, amount, status, register_session_id")
        .eq("business_id", business.id)
        .in("register_session_id", sessionIds),
      supabase
        .from("register_cash_moves")
        .select("kind, amount, register_session_id")
        .eq("business_id", business.id)
        .in("register_session_id", sessionIds),
      openerIds.length
        ? supabase.from("profiles_directory").select("id, display_name, email").in("id", openerIds)
        : Promise.resolve({ data: [] as { id: string; display_name: string | null; email: string | null }[], error: null }),
    ])
    if (paymentRes.error) toast.error(paymentRes.error.message)
    if (moveRes.error) toast.error(moveRes.error.message)
    if (profiles.error) toast.error(profiles.error.message)

    const names = new Map((profiles.data ?? []).map((person) => [person.id, person.display_name || person.email || null]))
    const paymentsBySession = new Map<string, PaymentRow[]>()
    for (const row of paymentRes.data ?? []) {
      if (!row.register_session_id) continue
      const list = paymentsBySession.get(row.register_session_id) ?? []
      list.push({ method: row.method, amount: Number(row.amount), status: row.status })
      paymentsBySession.set(row.register_session_id, list)
    }
    const netBySession = new Map<string, number>()
    for (const row of moveRes.data ?? []) {
      const delta = row.kind === "in" ? Number(row.amount) : -Number(row.amount)
      netBySession.set(row.register_session_id, (netBySession.get(row.register_session_id) ?? 0) + delta)
    }
    setSessions(
      openSessions.map((row) => ({
        ...row,
        openerName: row.opened_by ? (names.get(row.opened_by) ?? null) : null,
        payments: paymentsBySession.get(row.id) ?? [],
        cashMoveNet: netBySession.get(row.id) ?? 0,
      })),
    )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load registers")
    } finally {
      setListReady(true)
    }
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (sessions.length === 0) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [sessions.length])

  const placeName = useMemo(() => {
    return (id: string) => {
      const location = locations.find((row) => row.id === id)
      if (!location) return "Location"
      if (location.parent_store_id) return locations.find((row) => row.id === location.parent_store_id)?.name ?? location.name
      return location.name
    }
  }, [locations])
  const counted = countTotal(cashCount, business.currency)
  const sessionByRegister = useMemo(() => {
    const map = new Map<string, SessionView>()
    for (const row of sessions) map.set(row.register_id, row)
    return map
  }, [sessions])
  const ordered = useMemo(() => {
    return [...registers].sort((a, b) => {
      const aOpen = sessionByRegister.has(a.id) ? 0 : 1
      const bOpen = sessionByRegister.has(b.id) ? 0 : 1
      if (aOpen !== bOpen) return aOpen - bOpen
      return placeName(a.location_id).localeCompare(placeName(b.location_id))
    })
  }, [placeName, registers, sessionByRegister])
  const activeSession = sessionByRegister.get(registerId) ?? null
  const activeRegister = registers.find((row) => row.id === registerId) ?? null
  const focusedRegister = requestedRegister && registers.some((row) => row.id === requestedRegister)
    ? requestedRegister
    : null

  useEffect(() => {
    if (!focusedRegister) return
    focusedCard.current?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [focusedRegister, registers.length])

  function setDenom(value: number, raw: string) {
    const qty = Math.max(0, Math.floor(Number(raw) || 0))
    setCashCount((current) => ({ ...current, [String(value)]: qty }))
  }

  async function openRegister() {
    if (!activeRegister) return
    setBusy(true)
    try {
      await callRpc(supabase, "open_register_session", {
        p_business_id: business.id,
        p_register_id: activeRegister.id,
        p_opening_cash: counted,
        p_opening_count: countPayload(cashCount, business.currency),
      })
      setCashCount(emptyCount(business.currency))
      setMode("idle")
      toast.success(`Register opened with ${money(counted, business.currency)} in the drawer.`)
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the register")
    } finally {
      setBusy(false)
    }
  }

  async function closeRegister() {
    if (!activeSession) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("Reconnect before closing the register.")
      return
    }
    setBusy(true)
    try {
      const result = await callRpc<CloseSummary>(
        supabase,
        "close_register_session",
        {
          p_business_id: business.id,
          p_session_id: activeSession.id,
          p_counted_cash: counted,
          p_closing_count: countPayload(cashCount, business.currency),
        },
      )
      setCashCount(emptyCount(business.currency))
      setMode("idle")
      setSummary({
        opening_cash: Number(result.opening_cash),
        cash_sales: Number(result.cash_sales),
        card_sales: Number(result.card_sales),
        bank_transfer_sales: Number(result.bank_transfer_sales),
        sale_count: Number(result.sale_count),
        expected_cash: Number(result.expected_cash),
        counted_cash: Number(result.counted_cash),
        cash_difference: Number(result.cash_difference),
      })
      const diff = Number(result.cash_difference)
      toast.success(
        `Register closed. Expected ${money(Number(result.expected_cash), business.currency)}, counted ${money(Number(result.counted_cash), business.currency)} (${diff === 0 ? "even" : money(diff, business.currency)}).`,
      )
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not close the register")
    } finally {
      setBusy(false)
    }
  }

  async function forceClose(target: SessionView) {
    setBusy(true)
    try {
      await callRpc(supabase, "force_close_register_session", {
        p_business_id: business.id,
        p_session_id: target.id,
      })
      toast.success("Register force closed.")
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not force close the register")
    } finally {
      setBusy(false)
    }
  }

  if (!listReady) return <PageSkeleton />

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {summary ? (
        <Card>
          <CardHeader>
            <CardTitle>Close summary</CardTitle>
            <CardDescription>
              {summary.sale_count} sale{summary.sale_count === 1 ? "" : "s"}. Expected {money(summary.expected_cash, business.currency)}, counted {money(summary.counted_cash, business.currency)}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Opening cash</span><span className="tabular-nums">{money(summary.opening_cash, business.currency)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Cash sales</span><span className="tabular-nums">{money(summary.cash_sales, business.currency)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Card sales</span><span className="tabular-nums">{money(summary.card_sales, business.currency)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Bank transfer</span><span className="tabular-nums">{money(summary.bank_transfer_sales, business.currency)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Expected</span><span className="tabular-nums">{money(summary.expected_cash, business.currency)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-muted-foreground">Counted</span><span className="tabular-nums">{money(summary.counted_cash, business.currency)}</span></div>
            <div className="flex justify-between gap-3 sm:col-span-2">
              <span className="text-muted-foreground">Over / short</span>
              <span className="tabular-nums">{summary.cash_difference === 0 ? "Even" : money(summary.cash_difference, business.currency)}</span>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {registers.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Current state</CardTitle>
            <CardDescription>No register yet.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              No register yet.{" "}
              <Link href={`/app/${business.slug}/settings/registers`} className="text-foreground underline">
                Add one in Business settings.
              </Link>
            </p>
          </CardContent>
        </Card>
      ) : (
        ordered.map((row) => {
          const session = sessionByRegister.get(row.id) ?? null
          const totals = session ? totalsFor(session) : null
          const heldByMe = Boolean(session && userId && session.opened_by === userId)
          const heldByOther = Boolean(session && userId && session.opened_by !== userId)
          const countingThis = mode !== "idle" && registerId === row.id
          const title = placeName(row.location_id)
          return (
            <Fragment key={row.id}>
              <Card
                ref={focusedRegister === row.id ? focusedCard : undefined}
                className={cn(focusedRegister === row.id && "ring-2 ring-foreground/40")}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle>{title}</CardTitle>
                      <CardDescription>
                        {title} · stock from {placeName(row.warehouse_id)}
                      </CardDescription>
                    </div>
                    <StatusBadge status={session ? "open" : "closed"} />
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {session && totals ? (
                    <div className="flex flex-col gap-4">
                      <div>
                        <p className="text-2xl font-medium tabular-nums">{openDuration(session.opened_at, now)}</p>
                        <p className="text-sm text-muted-foreground">
                          Since {openedClock(session.opened_at, business.timezone)}
                          {session.openerName ? ` · ${session.openerName}` : ""}
                        </p>
                      </div>
                      {heldByOther ? (
                        <p className="text-sm text-muted-foreground">
                          Held by {session.openerName ?? "another login"}. You can view this register.
                        </p>
                      ) : null}
                      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <dt className="text-muted-foreground">Opening</dt>
                          <dd className="tabular-nums">{money(session.opening_cash, business.currency)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Expected cash</dt>
                          <dd className="tabular-nums">{money(totals.expectedCash, business.currency)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Sales</dt>
                          <dd className="tabular-nums">{totals.saleCount}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Cash</dt>
                          <dd className="tabular-nums">{money(totals.cashSales, business.currency)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Card</dt>
                          <dd className="tabular-nums">{money(totals.cardSales, business.currency)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Bank transfer</dt>
                          <dd className="tabular-nums">{money(totals.bankSales, business.currency)}</dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Sell is locked until you open a register.</p>
                  )}
                  {mode === "idle" && !heldByOther ? (
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => {
                        setRegisterId(row.id)
                        setCashCount(emptyCount(business.currency))
                        setMode(session ? "close" : "open")
                      }}
                    >
                      {session ? "Close register" : "Open register"}
                    </Button>
                  ) : null}
                  {mode === "idle" && heldByMe && session ? (
                    <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void forceClose(session)}>
                      Force close
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
              {countingThis ? (
                <CashCounter
                  title={mode === "open" ? "Opening cash count" : "Closing cash count"}
                  description={
                    mode === "open"
                      ? "Count the notes and coins already in the drawer."
                      : "Count the cash left in the drawer, then close."
                  }
                  currency={business.currency}
                  count={cashCount}
                  total={counted}
                  onChange={setDenom}
                  breakdown={
                    mode === "close" && session && totals
                      ? [
                          ["Opening cash", session.opening_cash],
                          ["Cash sales", totals.cashSales],
                          ["Expected cash", totals.expectedCash],
                          ["Counted cash", counted],
                          ["Over / short", counted - totals.expectedCash],
                          ["Card", totals.cardSales],
                          ["Bank transfer", totals.bankSales],
                          ["Sales", totals.saleCount],
                        ]
                      : null
                  }
                  onCancel={() => {
                    setCashCount(emptyCount(business.currency))
                    setMode("idle")
                  }}
                  actionLabel={mode === "open" ? (busy ? "Opening…" : "Open register") : busy ? "Closing…" : "Close register"}
                  actionDisabled={busy || !activeRegister}
                  onAction={() => void (mode === "open" ? openRegister() : closeRegister())}
                />
              ) : null}
            </Fragment>
          )
        })
      )}
    </div>
  )
}
