"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { MoreHorizontal, XIcon } from "lucide-react"

import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { FormSkeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/sonner"
import { money, quantity } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { formatInZone } from "@/lib/zoned-time"

export type TransferSummary = {
  id: string
  number: string
  from_location_id: string
  to_location_id: string
  status: string
  requested_cost: number
  requested_at: string
  received_at: string | null
}

type TransferLine = {
  id: string
  product_id: string
  requested_qty: number
  received_qty: number
  imeis: string[]
  name: string
  sku: string
}

type TransferDetail = TransferSummary & {
  created_by: string | null
  shipment_id: string | null
  updated_at: string
}

type Loaded = {
  transfer: TransferDetail
  lines: TransferLine[]
  requester: string | null
  shipment: { id: string; name: string | null; reference: string | null } | null
}

async function loadTransfer(supabase: FlowClient, businessId: string, id: string): Promise<Loaded> {
  const transferRes = await supabase
    .from("stock_transfers")
    .select("id, number, from_location_id, to_location_id, status, requested_cost, requested_at, received_at, created_by, shipment_id, updated_at")
    .eq("business_id", businessId)
    .eq("id", id)
    .single()
  if (transferRes.error) throw new Error(transferRes.error.message)
  const transfer = { ...transferRes.data, requested_cost: Number(transferRes.data.requested_cost) }
  const lineRes = await supabase
    .from("stock_transfer_lines")
    .select("id, product_id, requested_qty, received_qty, imeis")
    .eq("transfer_id", id)
    .order("created_at")
  if (lineRes.error) throw new Error(lineRes.error.message)
  const productIds = [...new Set((lineRes.data ?? []).map((line) => line.product_id))]
  const [productRes, profileRes, shipmentRes] = await Promise.all([
    productIds.length > 0
      ? supabase.from("products").select("id, name, sku").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    transfer.created_by
      ? supabase.from("profiles_directory").select("display_name, email").eq("id", transfer.created_by).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    transfer.shipment_id
      ? supabase.from("shipments").select("id, name, reference").eq("id", transfer.shipment_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const error = productRes.error || profileRes.error || shipmentRes.error
  if (error) throw new Error(error.message)
  const products = new Map((productRes.data ?? []).map((product) => [product.id, product]))
  return {
    transfer,
    lines: (lineRes.data ?? []).map((line) => ({
      ...line,
      requested_qty: Number(line.requested_qty),
      received_qty: Number(line.received_qty),
      imeis: line.imeis ?? [],
      name: products.get(line.product_id)?.name ?? "Product",
      sku: products.get(line.product_id)?.sku ?? "",
    })),
    requester: profileRes.data?.display_name || profileRes.data?.email || null,
    shipment: shipmentRes.data,
  }
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 font-medium">{children}</span>
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          {action}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function activity(transfer: TransferDetail) {
  const events: { label: string; at: string; tone: string }[] = [
    { label: "Transfer requested", at: transfer.requested_at, tone: "bg-muted-foreground" },
  ]
  if (transfer.status === "partly_received") {
    events.push({ label: "Partly received", at: transfer.updated_at, tone: "bg-amber-500" })
  }
  if (transfer.received_at) events.push({ label: "Received", at: transfer.received_at, tone: "bg-emerald-500" })
  if (transfer.status === "cancelled") events.push({ label: "Transfer cancelled", at: transfer.updated_at, tone: "bg-destructive" })
  return events
}

export function TransferSheet({
  business,
  businessKey,
  supabase,
  transfer,
  locations,
  canManage,
  version,
  onOpenChange,
  onReceive,
  onCancel,
}: {
  business: BusinessRecord
  businessKey: string
  supabase: FlowClient
  transfer: TransferSummary | null
  locations: Record<string, string>
  canManage: boolean
  version: number
  onOpenChange: (open: boolean) => void
  onReceive: (transfer: TransferSummary) => void
  onCancel: (transfer: TransferSummary) => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const transferId = transfer?.id

  useEffect(() => {
    if (!transferId) return
    let cancelled = false
    void loadTransfer(supabase, business.id, transferId)
      .then((data) => {
        if (cancelled) return
        setLoaded(data)
        setFailed(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFailed(true)
        toast.error(error instanceof Error ? error.message : "Could not load the transfer.")
      })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase, transferId, version])

  const detail = loaded && loaded.transfer.id === transferId ? loaded : null
  const current = detail?.transfer
  const canReceive = current ? ["requested", "partly_received"].includes(current.status) : false
  const canCancel = current?.status === "requested"
  const when = (value: string) => formatInZone(value, business.timezone)

  return (
    <Sheet open={transfer !== null} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
        className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-2xl data-[side=right]:sm:max-w-2xl"
        style={{ maxHeight: "none", height: "auto" }}
      >
        <SheetHeader className="shrink-0 border-b">
          <div className="flex items-start justify-between gap-3 pr-0">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="text-xl">{current?.number ?? transfer?.number ?? "Transfer"}</SheetTitle>
                {current ? <StatusBadge status={current.status} /> : null}
              </div>
              <SheetDescription>
                {current ? `${locations[current.from_location_id] ?? "Location"} to ${locations[current.to_location_id] ?? "Location"}` : "Transfer details"}
              </SheetDescription>
            </div>
            <div className="flex items-center gap-1">
              {canReceive || canCancel ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" disabled={!canManage} />}>
                    <MoreHorizontal />
                    More
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36">
                    {canReceive && current ? <DropdownMenuItem onClick={() => onReceive(current)}>Receive</DropdownMenuItem> : null}
                    {canCancel && current ? (
                      <DropdownMenuItem variant="destructive" onClick={() => onCancel(current)}>
                        Cancel
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={() => onOpenChange(false)}>
                <XIcon />
              </Button>
            </div>
          </div>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-4 py-4">
          {failed ? (
            <p className="text-sm text-muted-foreground">This transfer could not be loaded.</p>
          ) : !detail || !current ? (
            <FormSkeleton />
          ) : (
            <div className="flex flex-col gap-4">
              <Section
                title="Transfer details"
                action={<span className="text-sm font-medium tabular-nums">{money(current.requested_cost, business.currency)}</span>}
              >
                <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  <Detail label="Goods from">{locations[current.from_location_id] ?? "Location"}</Detail>
                  <Detail label="Goods to">{locations[current.to_location_id] ?? "Location"}</Detail>
                  <Detail label="Requested">
                    {when(current.requested_at)}
                    {detail.requester ? <span className="block text-xs font-normal text-muted-foreground">By {detail.requester}</span> : null}
                  </Detail>
                  <Detail label="Received">
                    {current.received_at ? when(current.received_at) : <span className="font-normal text-muted-foreground">Not received yet</span>}
                  </Detail>
                  {detail.shipment ? (
                    <Detail label="Source shipment">
                      <Link className="underline-offset-4 hover:underline" href={`/app/${businessKey}/procurement/${detail.shipment.id}`}>
                        {detail.shipment.name || detail.shipment.reference || "Shipment"}
                      </Link>
                    </Detail>
                  ) : null}
                </div>
              </Section>

              <Section
                title="Transfer lines"
                action={
                  <span className="text-xs text-muted-foreground">
                    {detail.lines.length} {detail.lines.length === 1 ? "product" : "products"}
                  </span>
                }
              >
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">#</TableHead>
                        <TableHead className="min-w-40">Product</TableHead>
                        <TableHead className="text-right">Requested</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.lines.map((line, index) => (
                        <TableRow key={line.id}>
                          <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                          <TableCell className="whitespace-normal">
                            <div className="font-medium">{line.name}</div>
                            <div className="text-xs text-muted-foreground">{line.sku}</div>
                            {line.imeis.length > 0 ? (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {line.imeis.map((imei) => (
                                  <span key={imei} className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums">
                                    {imei}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{quantity(line.requested_qty)}</TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${
                              line.received_qty >= line.requested_qty
                                ? "text-emerald-600 dark:text-emerald-400"
                                : current.status === "cancelled"
                                  ? "text-muted-foreground"
                                  : "text-destructive"
                            }`}
                          >
                            {quantity(line.received_qty)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Section>

              <Section title="Activity">
                <ol className="flex flex-col">
                  {activity(current).map((event, index, events) => (
                    <li key={event.label} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${event.tone}`} />
                        {index < events.length - 1 ? <span className="w-px flex-1 bg-border" /> : null}
                      </div>
                      <div className={index < events.length - 1 ? "pb-4" : undefined}>
                        <div className="font-medium">{event.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {when(event.at)}
                          {event.label === "Transfer requested" && detail.requester ? ` by ${detail.requester}` : ""}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </Section>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
