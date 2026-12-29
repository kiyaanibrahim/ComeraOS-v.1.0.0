"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { useListReady } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { quantity } from "@/lib/flow/format"
import { formatInZone } from "@/lib/zoned-time"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type BatchRow = {
  id: string
  lot_code: string
  quantity: number
  expires_on: string | null
  created_at: string
  product_id: string
  location_id: string
  product: string
  location: string
}

export function BatchDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Batches"
      description="Lot and batch tracking for inventory."
      nav={<></>}
    >
      {({ business, supabase }) => <BatchTable business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function BatchTable({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const { ready, markReady } = useListReady(business.id)
  const [rows, setRows] = useState<BatchRow[]>([])

  const load = useCallback(async () => {
    const [batchRes, productRes, locationRes] = await Promise.all([
      supabase
        .from("batches")
        .select("id, lot_code, quantity, expires_on, created_at, product_id, location_id")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.from("products").select("id, name").eq("business_id", business.id),
      supabase.from("locations").select("id, name").eq("business_id", business.id),
    ])
    const error = batchRes.error || productRes.error || locationRes.error
    if (error) toast.error(error.message)
    const products = new Map((productRes.data ?? []).map((row) => [row.id, row.name]))
    const locations = new Map((locationRes.data ?? []).map((row) => [row.id, row.name]))
    setRows(
      ((batchRes.data ?? []) as Omit<BatchRow, "product" | "location">[]).map((row) => ({
        ...row,
        product: products.get(row.product_id) ?? "Product",
        location: locations.get(row.location_id) ?? "Location",
      })),
    )
  }, [business.id, supabase])

  useEffect(() => {
    let stop = false
    void load().finally(() => {
      if (!stop) markReady()
    })
    return () => {
      stop = true
    }
  }, [load, markReady])

  const columns = useMemo<ColumnDef<DataTableFeatures, BatchRow>[]>(
    () => [
      {
        accessorKey: "lot_code",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Lot" />,
        filterFn: "includesString",
      },
      {
        accessorKey: "product",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
      },
      {
        accessorKey: "location",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Location" />,
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Quantity" />,
        cell: ({ row }) => quantity(Number(row.original.quantity)),
      },
      {
        accessorKey: "expires_on",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Expires" />,
        cell: ({ row }) => row.original.expires_on || "—",
      },
      {
        accessorKey: "created_at",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Created" />,
        cell: ({ row }) => formatInZone(row.original.created_at, business.timezone),
      },
    ],
    [business.timezone],
  )

  return (
    <DataTable
      columns={columns}
      data={rows}
      filterColumn="lot_code"
      filterPlaceholder="Search lots…"
      empty="No batches yet."
      getRowId={(row) => row.id}
      loading={!ready}
    />
  )
}
