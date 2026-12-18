"use client"

import { useCallback, useEffect, useState } from "react"

import { FlowFrame } from "@/components/flow/flow-frame"
import { Button } from "@/components/ui/button"
import { TableSkeleton, useListReady } from "@/components/ui/skeleton"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/sonner"
import { money, quantity } from "@/lib/flow/format"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type SalesRow = { bills: number; gross: number; discount: number; tax: number; refunds: number; net: number }
type PayRow = { method: string; amount: number }
type StockRow = { sku: string; name: string; location: string; onHand: number; reorder: number }

function dayStart(value: string) {
  return new Date(`${value}T00:00:00`).toISOString()
}

function dayEnd(value: string) {
  return new Date(`${value}T23:59:59.999`).toISOString()
}

function download(name: string, rows: string[][]) {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n")
  const blob = new Blob([csv], { type: "text/csv" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function ReportsDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame businessKey={businessKey} title="Reports" description="Sales, payments, and stock for this business.">
      {({ business, supabase }) => <Reports business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function Reports({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const today = new Date().toISOString().slice(0, 10)
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [sales, setSales] = useState<SalesRow | null>(null)
  const [payments, setPayments] = useState<PayRow[]>([])
  const [stock, setStock] = useState<StockRow[]>([])
  const { ready: listReady, markReady } = useListReady(business.id)

  const load = useCallback(async () => {
    const [orderRes, returnRes, paymentRes, balanceRes, productRes, locationRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id, subtotal, discount, tax, total, location_id")
        .eq("business_id", business.id)
        .eq("status", "completed")
        .gte("created_at", dayStart(from))
        .lte("created_at", dayEnd(to)),
      supabase
        .from("sale_returns")
        .select("amount")
        .eq("business_id", business.id)
        .gte("created_at", dayStart(from))
        .lte("created_at", dayEnd(to)),
      supabase
        .from("payments")
        .select("method, amount, status")
        .eq("business_id", business.id)
        .eq("status", "succeeded")
        .gte("created_at", dayStart(from))
        .lte("created_at", dayEnd(to)),
      supabase.from("inventory_balances").select("product_id, location_id, quantity").eq("business_id", business.id),
      supabase.from("products").select("id, sku, name, reorder_level").eq("business_id", business.id),
      supabase.from("locations").select("id, name").eq("business_id", business.id),
    ])
    const error = orderRes.error || returnRes.error || paymentRes.error || balanceRes.error || productRes.error || locationRes.error
    if (error) {
      toast.error(error.message)
      return
    }
    const orders = orderRes.data ?? []
    const refunds = (returnRes.data ?? []).reduce((sum, row) => sum + Number(row.amount), 0)
    const gross = orders.reduce((sum, row) => sum + Number(row.subtotal), 0)
    const discount = orders.reduce((sum, row) => sum + Number(row.discount), 0)
    const tax = orders.reduce((sum, row) => sum + Number(row.tax), 0)
    const net = orders.reduce((sum, row) => sum + Number(row.total), 0) - refunds
    setSales({ bills: orders.length, gross, discount, tax, refunds, net })
    const byMethod = new Map<string, number>()
    for (const row of paymentRes.data ?? []) {
      byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + Number(row.amount))
    }
    setPayments([...byMethod.entries()].map(([method, amount]) => ({ method, amount })))
    const names = new Map((productRes.data ?? []).map((row) => [row.id, row]))
    const places = new Map((locationRes.data ?? []).map((row) => [row.id, row.name]))
    setStock(
      (balanceRes.data ?? [])
        .map((row) => {
          const product = names.get(row.product_id)
          return {
            sku: product?.sku ?? "",
            name: product?.name ?? "Product",
            location: places.get(row.location_id) ?? "Location",
            onHand: Number(row.quantity),
            reorder: Number(product?.reorder_level ?? 0),
          }
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    )
  }, [business.id, from, supabase, to])

  useEffect(() => {
    let stop = false
    void load().finally(() => {
      if (!stop) markReady()
    })
    return () => {
      stop = true
    }
  }, [load, markReady])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          From
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          To
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <Button type="button" variant="outline" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      {listReady ? (
      <>
      <Card>
        <CardHeader>
          <CardTitle>Sales</CardTitle>
          <CardDescription>
            {sales ? `${sales.bills} bills` : "Loading"} · net {money(sales?.net ?? 0, business.currency)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>
            Gross {money(sales?.gross ?? 0, business.currency)} · Discount {money(sales?.discount ?? 0, business.currency)} · Tax{" "}
            {money(sales?.tax ?? 0, business.currency)} · Refunds {money(sales?.refunds ?? 0, business.currency)}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              download("sales.csv", [
                ["Bills", "Gross", "Discount", "Tax", "Refunds", "Net"],
                [
                  String(sales?.bills ?? 0),
                  String(sales?.gross ?? 0),
                  String(sales?.discount ?? 0),
                  String(sales?.tax ?? 0),
                  String(sales?.refunds ?? 0),
                  String(sales?.net ?? 0),
                ],
              ])
            }
          >
            Export
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Payments</CardTitle>
          <CardDescription>Succeeded payments in this range, by method.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {payments.length === 0 ? <p className="text-muted-foreground">No payments in this range.</p> : null}
          {payments.map((row) => (
            <div key={row.method} className="flex justify-between">
              <span className="capitalize">{row.method.replaceAll("_", " ")}</span>
              <span className="tabular-nums">{money(row.amount, business.currency)}</span>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="mt-2 w-fit"
            onClick={() =>
              download("payments.csv", [["Method", "Amount"], ...payments.map((row) => [row.method, String(row.amount)])])
            }
          >
            Export
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Stock</CardTitle>
          <CardDescription>On hand by product and location. Low stock is at or under the reorder level.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {stock.length === 0 ? <p className="text-muted-foreground">No stock yet.</p> : null}
          {stock.map((row) => (
            <div key={`${row.sku}-${row.location}`} className="flex justify-between gap-3">
              <span>
                {row.name} · {row.location}
                {row.onHand <= row.reorder ? " · Low stock" : ""}
              </span>
              <span className="tabular-nums">{quantity(row.onHand)}</span>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="mt-2 w-fit"
            onClick={() =>
              download("stock.csv", [
                ["SKU", "Product", "Location", "On hand", "Reorder", "Low"],
                ...stock.map((row) => [
                  row.sku,
                  row.name,
                  row.location,
                  String(row.onHand),
                  String(row.reorder),
                  row.onHand <= row.reorder ? "yes" : "no",
                ]),
              ])
            }
          >
            Export
          </Button>
        </CardContent>
      </Card>
      </>
      ) : (
        <TableSkeleton rows={6} columns={3} toolbar={false} />
      )}
    </div>
  )
}
