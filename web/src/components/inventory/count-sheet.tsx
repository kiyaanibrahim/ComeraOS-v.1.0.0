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

export type CountSummary = {
  id: string
  number: string
  location_id: string
  status: string
  counted_on: string
  variance_value: number
  created_at: string
}

type CountDetail = CountSummary & {
  created_by: string | null
  updated_at: string
}

type CountLine = {
  id: string
  expected_qty: number
  counted_qty: number | null
  imeis: string[]
  name: string
  sku: string
}

type Loaded = {
  count: CountDetail
  lines: CountLine[]
  creator: string | null
}

async function loadCount(supabase: FlowClient, businessId: string, id: string): Promise<Loaded> {
  const countRes = await supabase
    .from("stock_counts")
    .select("id, number, location_id, status, counted_on, variance_value, created_at, created_by, updated_at")
    .eq("business_id", businessId)
    .eq("id", id)
    .single()
  if (countRes.error) throw new Error(countRes.error.message)
  const count = { ...countRes.data, variance_value: Number(countRes.data.variance_value) }
  const lineRes = await supabase
    .from("stock_count_lines")
    .select("id, product_id, expected_qty, counted_qty, imeis")
    .eq("count_id", id)
  if (lineRes.error) throw new Error(lineRes.error.message)
  const productIds = [...new Set((lineRes.data ?? []).map((line) => line.product_id))]
  const [productRes, profileRes] = await Promise.all([
    productIds.length > 0
      ? supabase.from("products").select("id, name, sku").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    count.created_by
      ? supabase.from("profiles_directory").select("display_name, email").eq("id", count.created_by).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const error = productRes.error || profileRes.error
  if (error) throw new Error(error.message)
  const products = new Map((productRes.data ?? []).map((product) => [product.id, product]))
  const lines = (lineRes.data ?? [])
    .map((line) => ({
      id: line.id,
      expected_qty: Number(line.expected_qty),
      counted_qty: line.counted_qty == null ? null : Number(line.counted_qty),
      imeis: line.imeis ?? [],
      name: products.get(line.product_id)?.name ?? "Product",
      sku: products.get(line.product_id)?.sku ?? "",
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { count, lines, creator: profileRes.data?.display_name || profileRes.data?.email || null }
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 font-medium">{children}</span>
    </div>
  )
}

function Section({ title, action, children, flush }: { title: string; action?: React.ReactNode; children: React.ReactNode; flush?: boolean }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          {action}
        </div>
      </CardHeader>
      <CardContent className={flush ? "px-0" : undefined}>{children}</CardContent>
    </Card>
  )
}

function varianceTone(value: number) {
  return value < 0 ? "text-destructive" : value > 0 ? "text-emerald-600 dark:text-emerald-400" : ""
}

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${quantity(value)}`
}

function countDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

export function CountSheet({
  business,
  supabase,
  count,
  locations,
  version,
  onOpenChange,
  onContinue,
}: {
  business: BusinessRecord
  supabase: FlowClient
  count: CountSummary | null
  locations: Record<string, string>
  version: number
  onOpenChange: (open: boolean) => void
  onContinue: (count: CountSummary) => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const countId = count?.id

  useEffect(() => {
    if (!countId) return
    let cancelled = false
    void loadCount(supabase, business.id, countId)
      .then((data) => {
        if (cancelled) return
        setLoaded(data)
        setFailed(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFailed(true)
        toast.error(error instanceof Error ? error.message : "Could not load the stock count.")
      })
    return () => {
      cancelled = true
    }
  }, [business.id, supabase, countId, version])

  const detail = loaded && loaded.count.id === countId ? loaded : null
  const current = detail?.count
  const locationName = current ? (locations[current.location_id] ?? "Location") : ""
  const when = (value: string) => formatInZone(value, business.timezone)
  const finished = current?.status === "finished"
  const cancelled = current?.status === "cancelled"
  const open = current ? ["counting", "to_review"].includes(current.status) : false
  const counted = detail?.lines.filter((line) => line.counted_qty != null).length ?? 0
  const differences = detail?.lines.filter((line) => line.counted_qty != null && line.counted_qty !== line.expected_qty).length ?? 0

  return (
    <Sheet open={count !== null} onOpenChange={onOpenChange}>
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
                <SheetTitle className="text-xl">{current?.number ?? count?.number ?? "Stock count"}</SheetTitle>
                {current ? <StatusBadge status={current.status} /> : null}
              </div>
              <SheetDescription>{current ? locationName : "Stock count details"}</SheetDescription>
            </div>
            <div className="flex items-center gap-1">
              {open && current ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
                    <MoreHorizontal />
                    More
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => onContinue(current)}>Continue counting</DropdownMenuItem>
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
            <p className="text-sm text-muted-foreground">This stock count could not be loaded.</p>
          ) : !detail || !current ? (
            <FormSkeleton />
          ) : (
            <div className="flex flex-col gap-4">
              <Section
                title="Stock count details"
                action={<span className={`text-sm font-medium tabular-nums ${varianceTone(current.variance_value)}`}>{money(current.variance_value, business.currency)}</span>}
              >
                <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  <Detail label="Location">{locationName}</Detail>
                  <Detail label="Count date">{countDate(current.counted_on)}</Detail>
                  <Detail label="Created">
                    {when(current.created_at)}
                    {detail.creator ? <span className="block text-xs font-normal text-muted-foreground">By {detail.creator}</span> : null}
                  </Detail>
                  <Detail label="Finished">
                    {finished ? when(current.updated_at) : <span className="font-normal text-muted-foreground">Not finished yet</span>}
                  </Detail>
                  <Detail label="Progress">
                    {counted} of {detail.lines.length} counted
                    <span className="block text-xs font-normal text-muted-foreground">
                      {differences} {differences === 1 ? "difference" : "differences"}
                    </span>
                  </Detail>
                </div>
              </Section>

              <Section
                title="Stock count lines"
                flush
                action={
                  <span className="text-xs text-muted-foreground">
                    {detail.lines.length} {detail.lines.length === 1 ? "product" : "products"}
                  </span>
                }
              >
                <div className="max-h-[28rem] overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10 pl-4">#</TableHead>
                        <TableHead className="min-w-40">Product</TableHead>
                        <TableHead className="text-right">Expected</TableHead>
                        <TableHead className="text-right">Counted</TableHead>
                        <TableHead className="pr-4 text-right">Variance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.lines.map((line, index) => {
                        const variance = line.counted_qty == null ? null : line.counted_qty - line.expected_qty
                        return (
                          <TableRow key={line.id}>
                            <TableCell className="pl-4 text-muted-foreground">{index + 1}</TableCell>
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
                            <TableCell className="text-right tabular-nums">{quantity(line.expected_qty)}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.counted_qty == null ? <span className="text-muted-foreground">—</span> : quantity(line.counted_qty)}
                            </TableCell>
                            <TableCell className={`pr-4 text-right tabular-nums ${variance ? varianceTone(variance) : "text-muted-foreground"}`}>
                              {variance == null ? "—" : variance === 0 ? "0" : signed(variance)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Section>

              <Section title="Activity">
                <ol className="flex flex-col">
                  <li className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground" />
                      {finished || cancelled ? <span className="w-px flex-1 bg-border" /> : null}
                    </div>
                    <div className={finished || cancelled ? "pb-4" : undefined}>
                      <div className="font-medium">Stock count created</div>
                      <div className="text-xs text-muted-foreground">
                        {when(current.created_at)}
                        {detail.creator ? ` by ${detail.creator}` : ""}
                      </div>
                    </div>
                  </li>
                  {finished || cancelled ? (
                    <li className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${finished ? "bg-emerald-500" : "bg-destructive"}`} />
                      </div>
                      <div>
                        <div className="font-medium">{finished ? "Count finished" : "Count cancelled"}</div>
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
