"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { PosScreen } from "@/components/pos/pos-screen"
import { SessionSheet, type SessionCashMoveView, type SessionPaymentView } from "@/components/pos/session-sheet"
import { DataTable } from "@/components/data-table/data-table"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { callRpc } from "@/lib/flow/rpc"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/sonner"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type SessionRow = {
  id: string
  session_number: number | null
  register_id: string
  opened_at: string
  closed_at: string | null
  status: string
  opening_cash: number
  opened_by: string | null
  closed_by: string | null
  force_closed: boolean
}
type RegisterRow = { id: string; name: string; location_id: string }
type LocationRow = { id: string; name: string; parent_store_id: string | null }
type Source = {
  id: string
  number: string
  locationId: string
  location: string
  register: string
  openedAt: string
  closedAt: string | null
  open: boolean
  opener: string
  closer: string
  openingCash: number
  forceClosed: boolean
}

function businessZone(timeZone: string) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone })
    return timeZone
  } catch {
    return "UTC"
  }
}

function stamp(value: string, timeZone: string) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: businessZone(timeZone),
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
}

function durationLabel(opened: string, closed: string | null, open: boolean, now: number) {
  const end = open || !closed ? now : new Date(closed).getTime()
  const ms = Math.max(0, end - new Date(opened).getTime())
  const mins = Math.round(ms / 60000)
  let span = "a few seconds"
  if (mins >= 60) {
    const hours = Math.floor(mins / 60)
    span = hours === 1 ? "1 hour" : `${hours} hours`
  } else if (mins >= 1) {
    span = mins === 1 ? "1 minute" : `${mins} minutes`
  }
  return open ? `Open ${span}` : span
}

function shortId(id: string) {
  return id.replaceAll("-", "").slice(0, 6).toUpperCase()
}

export function PosSessions({ businessKey }: { businessKey: string }) {
  return (
    <PosScreen businessKey={businessKey} title="Register sessions" description="Open and closed sessions.">
      {({ business, supabase }) => <Sessions business={business} supabase={supabase} />}
    </PosScreen>
  )
}

function Sessions({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const [sources, setSources] = useState<Source[]>([])
  const [locationId, setLocationId] = useState("all")
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [payments, setPayments] = useState<SessionPaymentView[]>([])
  const [moves, setMoves] = useState<SessionCashMoveView[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const [sessionRes, registerRes, locationRes] = await Promise.all([
      supabase
        .from("register_sessions")
        .select("id, session_number, register_id, opened_at, closed_at, status, opening_cash, opened_by, closed_by, force_closed")
        .eq("business_id", business.id)
        .order("opened_at", { ascending: false })
        .limit(1000),
      supabase.from("registers").select("id, name, location_id").eq("business_id", business.id),
      supabase.from("locations").select("id, name, parent_store_id").eq("business_id", business.id),
    ])
    const error = sessionRes.error || registerRes.error || locationRes.error
    if (error) toast.error(error.message)

    const locations = (locationRes.data ?? []) as LocationRow[]
    const placeName = (id: string) => {
      const location = locations.find((row) => row.id === id)
      if (!location) return "Location"
      if (location.parent_store_id) return locations.find((row) => row.id === location.parent_store_id)?.name ?? location.name
      return location.name
    }
    const sessionRows = (sessionRes.data ?? []) as SessionRow[]
    const profileIds = [...new Set(sessionRows.flatMap((session) => [session.opened_by, session.closed_by].filter((id): id is string => Boolean(id))))]
    const profileRes = profileIds.length
      ? await supabase.from("profiles").select("id, display_name").in("id", profileIds)
      : { data: [], error: null }
    if (profileRes.error) toast.error(profileRes.error.message)
    const names = new Map(((profileRes.data ?? []) as { id: string; display_name: string }[]).map((row) => [row.id, row.display_name]))
    const registers = new Map(((registerRes.data ?? []) as RegisterRow[]).map((row) => [row.id, row]))
    setSources(
      sessionRows.map((session) => {
        const register = registers.get(session.register_id)
        const storeId = register?.location_id ?? ""
        const location = storeId ? placeName(storeId) : "—"
        const named = register?.name.trim() ?? ""
        return {
          id: session.id,
          number: session.session_number === null ? shortId(session.id) : String(session.session_number),
          locationId: storeId,
          location,
          register: named && named !== "Register" ? named : location,
          openedAt: session.opened_at,
          closedAt: session.status === "open" ? null : session.closed_at,
          open: session.status === "open",
          opener: session.opened_by ? names.get(session.opened_by) || "Staff" : "—",
          closer: session.closed_by ? names.get(session.closed_by) || "Staff" : "",
          openingCash: Number(session.opening_cash) || 0,
          forceClosed: session.force_closed,
        }
      }),
    )
    setLoading(false)
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const anyOpen = sources.some((row) => row.open)
  useEffect(() => {
    if (!anyOpen) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [anyOpen])

  useEffect(() => {
    if (!selectedId) return
    const sessionId: string = selectedId
    let cancelled = false
    async function loadDetail() {
      setDetailLoading(true)
      const [payRes, moveRes] = await Promise.all([
        supabase
          .from("payments")
          .select("id, method, amount, status, created_at, bill_id")
          .eq("business_id", business.id)
          .eq("register_session_id", sessionId)
          .order("created_at", { ascending: false }),
        supabase
          .from("register_cash_moves")
          .select("id, kind, amount, note, created_at, created_by")
          .eq("business_id", business.id)
          .eq("register_session_id", sessionId)
          .order("created_at", { ascending: false }),
      ])
      if (payRes.error) toast.error(payRes.error.message)
      if (moveRes.error) toast.error(moveRes.error.message)
      const paymentRows = payRes.data ?? []
      const billIds = [...new Set(paymentRows.map((row) => row.bill_id).filter((id): id is string => Boolean(id)))]
      const actorIds = [...new Set((moveRes.data ?? []).map((row) => row.created_by).filter((id): id is string => Boolean(id)))]
      const [billRes, actorRes] = await Promise.all([
        billIds.length ? supabase.from("bills").select("id, number").eq("business_id", business.id).in("id", billIds) : Promise.resolve({ data: [], error: null }),
        actorIds.length ? supabase.from("profiles").select("id, display_name").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
      ])
      if (cancelled) return
      if (billRes.error) toast.error(billRes.error.message)
      if (actorRes.error) toast.error(actorRes.error.message)
      const billNumbers = new Map(((billRes.data ?? []) as { id: string; number: string }[]).map((row) => [row.id, row.number]))
      const actors = new Map(((actorRes.data ?? []) as { id: string; display_name: string }[]).map((row) => [row.id, row.display_name]))
      setPayments(
        paymentRows.map((row) => ({
          id: row.id,
          method: row.method,
          amount: Number(row.amount) || 0,
          status: row.status,
          createdAt: row.created_at,
          billNumber: row.bill_id ? billNumbers.get(row.bill_id) ?? null : null,
        })),
      )
      setMoves(
        (moveRes.data ?? []).map((row) => ({
          id: row.id,
          kind: row.kind,
          amount: Number(row.amount) || 0,
          note: row.note,
          createdAt: row.created_at,
          actor: row.created_by ? actors.get(row.created_by) || "Staff" : "",
        })),
      )
      setDetailLoading(false)
    }
    void loadDetail()
    return () => {
      cancelled = true
    }
  }, [business.id, selectedId, supabase])

  const locations = useMemo(() => {
    const seen = new Map<string, string>()
    for (const row of sources) {
      if (row.locationId && !seen.has(row.locationId)) seen.set(row.locationId, row.location)
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [sources])

  const rows = useMemo(() => {
    return sources
      .filter((row) => locationId === "all" || row.locationId === locationId)
      .map((row) => ({
        id: row.id,
        number: row.number,
        register: row.register,
        location: row.location,
        openedAt: stamp(row.openedAt, business.timezone),
        closedAt: row.closedAt ? stamp(row.closedAt, business.timezone) : "",
        duration: durationLabel(row.openedAt, row.closedAt, row.open, now),
        open: row.open,
      }))
  }, [business.timezone, locationId, now, sources])

  const columns = useMemo<ColumnDef<DataTableFeatures, (typeof rows)[number]>[]>(
    () => [
      {
        accessorKey: "number",
        header: "No.",
        enableSorting: false,
        cell: ({ row }) => <span className="tabular-nums">{row.original.number}</span>,
      },
      {
        accessorKey: "register",
        header: "Register",
        enableSorting: false,
        cell: ({ row }) => (
          <div>
            <p className="font-medium">{row.original.register}</p>
            <p className="text-sm text-muted-foreground">At {row.original.location}</p>
          </div>
        ),
      },
      {
        accessorKey: "openedAt",
        header: "Opened",
        enableSorting: false,
        cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{row.original.openedAt}</span>,
      },
      {
        accessorKey: "closedAt",
        header: "Closed",
        enableSorting: false,
        cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{row.original.closedAt}</span>,
      },
      {
        id: "duration",
        header: "Open duration",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            {row.original.open ? <span className="size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden /> : null}
            {row.original.duration}
          </span>
        ),
      },
    ],
    [],
  )

  const selected = sources.find((row) => row.id === selectedId) ?? null

  async function forceClose() {
    if (!selected) return
    setBusy(true)
    try {
      await callRpc(supabase, "force_close_register_session", {
        p_business_id: business.id,
        p_session_id: selected.id,
      })
      toast.success("Register force closed.")
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not force close the register")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <DataTable
      columns={columns}
      data={rows}
      loading={loading}
      empty="No register sessions"
      getRowId={(row) => row.id}
      showViewOptions={false}
      onRowClick={(row) => setSelectedId(row.id)}
      isRowSelected={(row) => row.id === selectedId}
      toolbar={
        <Select
          value={locationId}
          items={{ all: "All locations", ...Object.fromEntries(locations.map((location) => [location.id, location.name])) }}
          onValueChange={(value) => setLocationId(value ?? "all")}
        >
          <SelectTrigger className="ml-auto w-full sm:w-48" aria-label="Location">
            <SelectValue placeholder="All locations" />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="all">All locations</SelectItem>
            {locations.map((location) => (
              <SelectItem key={location.id} value={location.id}>
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
    <SessionSheet
      open={selected !== null}
      onOpenChange={(next) => {
        if (!next) setSelectedId(null)
      }}
      session={
        selected
          ? {
              id: selected.id,
              number: selected.number,
              register: selected.register,
              location: selected.location,
              openedAt: selected.openedAt,
              closedAt: selected.closedAt,
              open: selected.open,
              opener: selected.opener,
              closer: selected.closer,
              openingCash: selected.openingCash,
              duration: durationLabel(selected.openedAt, selected.closedAt, selected.open, now),
              openedLabel: stamp(selected.openedAt, business.timezone),
              closedLabel: selected.closedAt ? stamp(selected.closedAt, business.timezone) : "",
            }
          : null
      }
      loading={detailLoading}
      currency={business.currency}
      timeZone={business.timezone}
      payments={payments}
      moves={moves}
      busy={busy}
      onForceClose={selected?.open ? () => void forceClose() : undefined}
    />
    </>
  )
}
