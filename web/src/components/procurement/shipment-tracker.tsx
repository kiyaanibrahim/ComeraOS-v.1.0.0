"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { StatCard } from "@/components/analytics/stat-card"
import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { LandingWorksheet } from "@/components/procurement/landing-cost"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { toast } from "@/components/ui/sonner"
import { StatusBadge } from "@/components/status-badge"
import { useDeskHref } from "@/components/preview/preview-mode"
import { money, quantity, statusLabel } from "@/lib/flow/format"
import { shipmentStages, stageIndex, stageLabel } from "@/lib/flow/procurement"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"
import { dayKey, seriesWithDelta } from "@/lib/stat-series"

type Row = {
  id: string
  reference: string | null
  name: string | null
  direction: string
  status: string
  stage: string
  location_id: string | null
  merchandise_total: number
  updated_at: string
}

type Line = { shipment_id: string; quantity: number; quantity_received: number; sell_price: number }

export function ShipmentTracker({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Shipment Tracker"
      description="Overview of inbound shipments, from the supplier through freight and customs to inventory. Pipeline cost is the supplier total. Landing cost shows how freight and clearance land on each SKU."
    >
      {({ business, supabase }) => <Tracker business={business} businessKey={businessKey} supabase={supabase} />}
    </FlowFrame>
  )
}

function Tracker({
  business,
  businessKey,
  supabase,
}: {
  business: BusinessRecord
  businessKey: string
  supabase: FlowClient
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [locations, setLocations] = useState<Record<string, string>>({})
  const [imeiPending, setImeiPending] = useState<Record<string, string>>({})
  const deskHref = useDeskHref()

  const load = useCallback(async () => {
    const [shipmentRes, locationRes, holdRes] = await Promise.all([
      supabase
        .from("shipments")
        .select("id, reference, name, direction, status, stage, location_id, merchandise_total, updated_at")
        .eq("business_id", business.id)
        .eq("direction", "inbound")
        .order("updated_at", { ascending: false }),
      supabase.from("locations").select("id, name").eq("business_id", business.id),
      supabase.from("stock_holds").select("shipment_id, status").eq("business_id", business.id).neq("status", "received"),
    ])
    if (shipmentRes.error || locationRes.error || holdRes.error) {
      toast.error(shipmentRes.error?.message || locationRes.error?.message || holdRes.error?.message || "Could not load shipments")
    }
    const pendingImeis: Record<string, string> = {}
    for (const hold of holdRes.data ?? []) {
      if (hold.status === "holding") pendingImeis[hold.shipment_id] = "Needs IMEI"
      else pendingImeis[hold.shipment_id] ??= "Ready for inventory"
    }
    setImeiPending(pendingImeis)
    const data = shipmentRes.data ?? []
    setRows(data)
    setLocations(Object.fromEntries((locationRes.data ?? []).map((location) => [location.id, location.name])))
    if (data.length === 0) {
      setLines([])
      return
    }
    const lineRes = await supabase
      .from("shipment_lines")
      .select("shipment_id, quantity, quantity_received, sell_price")
      .in(
        "shipment_id",
        data.map((row) => row.id),
      )
    if (lineRes.error) toast.error(lineRes.error.message)
    setLines(lineRes.data ?? [])
  }, [business.id, supabase])

  useEffect(() => {
    void load()
  }, [load])

  const pipeline = rows.filter((row) => row.status !== "delivered" && row.status !== "cancelled" && row.stage !== "draft_order")
  const pipelineIds = new Set(pipeline.map((row) => row.id))
  const pipelineLines = lines.filter((line) => pipelineIds.has(line.shipment_id))
  const pipelineUnits = pipelineLines.reduce((sum, line) => sum + Number(line.quantity) - Number(line.quantity_received), 0)
  const pipelineCost = pipeline.reduce((sum, row) => sum + Number(row.merchandise_total), 0)
  const projectedRevenue = pipelineLines.reduce((sum, line) => sum + Number(line.sell_price) * Number(line.quantity), 0)
  const inTransit = rows.filter((row) => row.status === "in_transit").length
  const costSeries = useMemo(
    () =>
      seriesWithDelta(pipeline.map((row) => ({ day: dayKey(row.updated_at), amount: Number(row.merchandise_total) }))),
    [pipeline],
  )
  const revenueSeries = useMemo(() => {
    const byShipment = new Map<string, number>()
    for (const line of pipelineLines) {
      byShipment.set(
        line.shipment_id,
        (byShipment.get(line.shipment_id) ?? 0) + Number(line.sell_price) * Number(line.quantity),
      )
    }
    return seriesWithDelta(
      pipeline.map((row) => ({ day: dayKey(row.updated_at), amount: byShipment.get(row.id) ?? 0 })),
    )
  }, [pipeline, pipelineLines])
  const unitSeries = useMemo(
    () =>
      seriesWithDelta(
        pipeline.map((row) => {
          const units = pipelineLines
            .filter((line) => line.shipment_id === row.id)
            .reduce((sum, line) => sum + Number(line.quantity) - Number(line.quantity_received), 0)
          return { day: dayKey(row.updated_at), amount: units }
        }),
      ),
    [pipeline, pipelineLines],
  )
  const view = useMemo(
    () =>
      rows.map((row) => {
        const rowLines = lines.filter((line) => line.shipment_id === row.id)
        return {
          ...row,
          label: row.name || row.reference || row.direction,
          place: row.location_id ? locations[row.location_id] : "",
          units: rowLines.reduce((sum, line) => sum + Number(line.quantity), 0),
          progress: (stageIndex(row.stage) / (shipmentStages.length - 1)) * 100,
        }
      }),
    [lines, locations, rows],
  )
  const columns = useMemo<ColumnDef<DataTableFeatures, (typeof view)[number]>[]>(
    () => [
      {
        accessorKey: "label",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Shipment" />,
        filterFn: "includesString",
        cell: ({ row }) => (
          <div>
            <Link className="underline-offset-4 hover:underline" href={deskHref(`/app/${businessKey}/procurement/${row.original.id}`)}>
              {row.original.label}
            </Link>
            <div className="text-muted-foreground">
              {row.original.reference}
              {row.original.place ? ` · ${row.original.place}` : ""}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
        cell: ({ row }) => (
          <div>
            <StatusBadge status={row.original.status} />
            <div className="text-muted-foreground">{stageLabel(row.original.stage)}</div>
            {imeiPending[row.original.id] ? (
              <StatusBadge className="mt-1" status="pending" label={imeiPending[row.original.id]} capitalize={false} />
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "units",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Units" />,
        cell: ({ row }) => quantity(row.original.units),
      },
      {
        accessorKey: "merchandise_total",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Pipeline cost" />,
        cell: ({ row }) => money(Number(row.original.merchandise_total), business.currency),
      },
      {
        id: "progress",
        header: "Progress",
        cell: ({ row }) => (
          <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary" style={{ width: `${row.original.progress}%` }} />
          </div>
        ),
      },
    ],
    [business.currency, businessKey, deskHref, imeiPending],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Active shipments"
          value={String(pipeline.length)}
          chart={{ kind: "radial", value: pipeline.length, total: Math.max(rows.length, pipeline.length), label: "Active" }}
        />
        <StatCard
          label="In transit"
          value={String(inTransit)}
          chart={{ kind: "radial", value: inTransit, total: Math.max(pipeline.length, inTransit), label: "In transit" }}
        />
        <StatCard
          label="Pipeline units"
          value={quantity(pipelineUnits)}
          delta={unitSeries.delta}
          chart={{ kind: "area", values: unitSeries.values }}
        />
        <StatCard
          label="Active pipeline cost"
          value={money(pipelineCost, business.currency)}
          delta={costSeries.delta}
          chart={{ kind: "area", values: costSeries.values }}
        />
        <StatCard
          label="Projected revenue"
          value={money(projectedRevenue, business.currency)}
          delta={revenueSeries.delta}
          chart={{ kind: "area", values: revenueSeries.values }}
        />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Shipments</CardTitle>
          <CardDescription>Open a row for the stage, actual costs, and stock added to inventory.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable columns={columns} data={view} filterColumn="label" filterPlaceholder="Search shipments…" empty="No shipments yet." getRowId={(row) => row.id} />
        </CardContent>
      </Card>
      <section id="landing" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-base font-medium">Landing Cost</h2>
          <p className="text-sm text-muted-foreground">How saved freight and clearance charges land on each SKU.</p>
        </div>
        <LandingWorksheet business={business} supabase={supabase} />
      </section>
    </div>
  )
}

