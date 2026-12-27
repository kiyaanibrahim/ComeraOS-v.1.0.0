"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { FlowFrame } from "@/components/flow/flow-frame"
import { useListReady } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/sonner"
import { formatInZone } from "@/lib/zoned-time"
import type { BusinessRecord, FlowClient } from "@/lib/flow/use-business"

type CategoryRow = {
  id: string
  name: string
  slug: string
  created_at: string
}

export function CategoryDesk({ businessKey }: { businessKey: string }) {
  return (
    <FlowFrame
      businessKey={businessKey}
      title="Categories"
      description="Taxonomy for products and catalogue browsing."
      nav={<></>}
    >
      {({ business, supabase }) => <CategoryTable business={business} supabase={supabase} />}
    </FlowFrame>
  )
}

function CategoryTable({ business, supabase }: { business: BusinessRecord; supabase: FlowClient }) {
  const { ready, markReady } = useListReady(business.id)
  const [rows, setRows] = useState<CategoryRow[]>([])

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, created_at")
      .eq("business_id", business.id)
      .order("name")
    if (error) toast.error(error.message)
    setRows((data ?? []) as CategoryRow[])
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

  const columns = useMemo<ColumnDef<DataTableFeatures, CategoryRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        filterFn: "includesString",
      },
      {
        accessorKey: "slug",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Slug" />,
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
      filterColumn="name"
      filterPlaceholder="Search categories…"
      empty="No categories yet."
      getRowId={(row) => row.id}
      loading={!ready}
    />
  )
}
