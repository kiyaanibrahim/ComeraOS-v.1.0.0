"use client"

import { useMemo } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { AnalyticsKpi } from "@/components/analytics/analytics-kpis"
import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { Button } from "@/components/ui/button"
import { downloadCsv } from "@/lib/analytics-csv"
import { formatMoney } from "@/lib/home-analytics"

export type InventoryRow = {
  id: string
  name: string
  sku: string
  quantity: number
  value: number
  reorder_level: number
  sold: number
  sell_through: number
  low_stock: boolean
  sitting: boolean
}

export function InventoryDesk({ rows, currency }: { rows: InventoryRow[]; currency: string }) {
  const money = (value: number) => formatMoney(value, currency)
  const units = rows.reduce((sum, row) => sum + row.quantity, 0)
  const value = rows.reduce((sum, row) => sum + row.value, 0)
  const low = rows.filter((row) => row.low_stock).length
  const sitting = rows.filter((row) => row.sitting).length
  const columns = useMemo<ColumnDef<DataTableFeatures, InventoryRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
      },
      {
        accessorKey: "sku",
        header: ({ column }) => <DataTableColumnHeader column={column} title="SKU" />,
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => <DataTableColumnHeader column={column} title="On hand" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.quantity}</div>,
      },
      {
        accessorKey: "value",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Value" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.value)}</div>,
      },
      {
        accessorKey: "sold",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sold" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.sold}</div>,
      },
      {
        accessorKey: "sell_through",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sell-through" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.sell_through}%</div>,
      },
      {
        accessorKey: "low_stock",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
        cell: ({ row }) => (row.original.low_stock ? "Low stock" : row.original.sitting ? "Sitting" : "Healthy"),
      },
    ],
    [currency],
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AnalyticsKpi label="Stock value" value={money(value)} current={value} />
        <AnalyticsKpi label="Units on hand" value={String(units)} current={units} />
        <AnalyticsKpi label="Low stock" value={String(low)} current={low} invert />
        <AnalyticsKpi label="Sitting stock" value={String(sitting)} current={sitting} invert />
      </div>
      <DataTable
        columns={columns}
        data={rows}
        filterColumn="name"
        filterPlaceholder="Search products…"
        empty="No tracked products."
        getRowId={(row) => row.id}
        toolbar={
          <Button
            variant="outline"
            onClick={() =>
              downloadCsv("inventory-analytics.csv", [
                ["Product", "SKU", "On hand", "Value", "Sold", "Sell-through", "Low stock", "Sitting"],
                ...rows.map((row) => [
                  row.name,
                  row.sku,
                  String(row.quantity),
                  String(row.value),
                  String(row.sold),
                  String(row.sell_through),
                  row.low_stock ? "yes" : "no",
                  row.sitting ? "yes" : "no",
                ]),
              ])
            }
          >
            Export CSV
          </Button>
        }
      />
    </div>
  )
}
