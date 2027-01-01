"use client"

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

export type AdjustmentSummary = {
  id: string
  number: string
  location_id: string
  adj_type: string
  reason: string | null
  status: string
  item_count: number
  value: number
  created_at: string
}

type AdjustmentDetail = AdjustmentSummary & {
  created_by: string | null
  updated_at: string
}

type AdjustmentLine = {
  id: string
  quantity: number
  imeis: string[]
  name: string
  sku: string
}

type Loaded = {
  adjustment: AdjustmentDetail
  lines: AdjustmentLine[]
  creator: string | null
}

export const adjustmentTypes: Record<string, string> = {
  correction: "Correction",
  wastage: "Wastage",
  damaged: "Damaged",
  count: "Count",
}

async function loadAdjustment(supabase: FlowClient, businessId: string, id: string): Promise<Loaded> {
  const adjustmentRes = await supabase
    .from("stock_adjustments")
    .select("id, number, location_id, adj_type, reason, status, item_count, value, created_at, created_by, updated_at")
    .eq("business_id", businessId)
    .eq("id", id)
    .single()
  if (adjustmentRes.error) throw new Error(adjustmentRes.error.message)
  const adjustment = { ...adjustmentRes.data, value: Number(adjustmentRes.data.value) }
  const lineRes = await supabase
    .from("stock_adjustment_lines")
    .select("id, product_id, quantity, imeis")
    .eq("adjustment_id", id)
    .order("created_at")
  if (lineRes.error) throw new Error(lineRes.error.message)
  const productIds = [...new Set((lineRes.data ?? []).map((line) => line.product_id))]
  const [productRes, profileRes] = await Promise.all([
    productIds.length > 0
      ? supabase.from("products").select("id, name, sku").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    adjustment.created_by
      ? supabase.from("profiles_directory").select("display_name, email").eq("id", adjustment.created_by).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const error = productRes.error || profileRes.error
  if (error) throw new Error(error.message)
  const products = new Map((productRes.data ?? []).map((product) => [product.id, product]))
  return {
    adjustment,
    lines: (lineRes.data ?? []).map((line) => ({
      id: line.id,
      quantity: Number(line.quantity),
      imeis: line.imeis ?? [],
      name: products.get(line.product_id)?.name ?? "Product",
      sku: products.get(line.product_id)?.sku ?? "",
    })),
    creator: profileRes.data?.display_name || profileRes.data?.email || null,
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

function valueTone(value: number) {
  return value < 0 ? "text-destructive" : value > 0 ? "text-emerald-600 dark:text-emerald-400" : ""
}

export function AdjustmentSheet({
  business,
  supabase,
  adjustment,
  locations,
  canManage,
  version,
  onOpenChange,
  onPost,
}: {
  business: BusinessRecord
  supabase: FlowClient
  adjustment: AdjustmentSummary | null
  locations: Record<string, string>
  canManage: boolean
  version: number
  onOpenChange: (open: boolean) => void
  onPost: (adjustment: AdjustmentSummary) => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const adjustmentId = adjustment?.id

  useEffect(() => {
    if (!adjustmentId) return
    let cancelled = false
    void loadAdjustment(supabase, business.id, adjustmentId)
      .then((data) => {
        if (cancelled) return
        setLoaded(data)
        setFailed(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFailed(true)
        toast.error(error instanceof Error ? error.message : "Could not load the adjustment.")
      })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase, adjustmentId, version])

  const detail = loaded && loaded.adjustment.id === adjustmentId ? loaded : null
  const current = detail?.adjustment
  const locationName = current ? (locations[current.location_id] ?? "Location") : ""
  const when = (value: string) => formatInZone(value, business.timezone)
  const posted = current?.status === "posted"

  return (
    <Sheet open={adjustment !== null} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        overlayClassName="top-12! bottom-0! h-auto! max-h-none!"
        className="top-12! bottom-0! h-auto! max-h-none! w-full gap-0 overflow-hidden sm:max-w-2xl data-[side=right]:sm:max-w-2xl"
        style={{ maxHeight: "none", height: "auto" }}
      >
        <SheetHeader className="shrink-0 border-b">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="text-xl">{current?.number ?? adjustment?.number ?? "Adjustment"}</SheetTitle>
                {current ? <StatusBadge status={current.status} /> : null}
              </div>
              <SheetDescription>{current ? locationName : "Adjustment details"}</SheetDescription>
            </div>
            <div className="flex items-center gap-1">
              {current?.status === "draft" ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" disabled={!canManage} />}>
                    <MoreHorizontal />
                    More
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36">
                    <DropdownMenuItem onClick={() => onPost(current)}>Post</DropdownMenuItem>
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
            <p className="text-sm text-muted-foreground">This adjustment could not be loaded.</p>
          ) : !detail || !current ? (
            <FormSkeleton />
          ) : (
            <div className="flex flex-col gap-4">
              <Section
                title="Adjustment details"
                action={<span className={`text-sm font-medium tabular-nums ${valueTone(current.value)}`}>{money(current.value, business.currency)}</span>}
              >
                <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  <Detail label="Location">{locationName}</Detail>
                  <Detail label="Type">{adjustmentTypes[current.adj_type] ?? current.adj_type}</Detail>
                  <Detail label="Reason">
                    {current.reason || <span className="font-normal text-muted-foreground">No reason given</span>}
                  </Detail>
                  <Detail label="Created">
                    {when(current.created_at)}
                    {detail.creator ? <span className="block text-xs font-normal text-muted-foreground">By {detail.creator}</span> : null}
                  </Detail>
                  <Detail label="Posted">
                    {posted ? when(current.updated_at) : <span className="font-normal text-muted-foreground">Not posted yet</span>}
                  </Detail>
                </div>
              </Section>

              <Section
                title="Items"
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
                        <TableHead>Direction</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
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
                          <TableCell>
                            <span className={line.quantity < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}>
                              {line.quantity < 0 ? "Remove" : "Add"}
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{quantity(Math.abs(line.quantity))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Section>

              <Section title="Activity">
                <ol className="flex flex-col">
                  <li className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground" />
                      {posted ? <span className="w-px flex-1 bg-border" /> : null}
                    </div>
                    <div className={posted ? "pb-4" : undefined}>
                      <div className="font-medium">Adjustment created</div>
                      <div className="text-xs text-muted-foreground">
                        {when(current.created_at)}
                        {detail.creator ? ` by ${detail.creator}` : ""}
                      </div>
                    </div>
                  </li>
                  {posted ? (
                    <li className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-500" />
                      </div>
                      <div>
                        <div className="font-medium">Stock updated</div>
                        <div className="text-xs text-muted-foreground">{when(current.updated_at)}</div>
                      </div>
                    </li>
                  ) : null}
                </ol>
              </Section>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
