"use client"

import { useMemo } from "react"
import type { ColumnDef } from "@tanstack/react-table"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { Button } from "@/components/ui/button"
import { downloadCsv } from "@/lib/analytics-csv"
import { formatMoney } from "@/lib/home-analytics"

export type StaffRow = {
  id: string
  name: string
  sales: number
  tickets: number
  voids: number
  avg_ticket: number
  sessions: number
  cash_variance: number
}

export function StaffDesk({ rows, currency }: { rows: StaffRow[]; currency: string }) {
  const money = (value: number) => formatMoney(value, currency)
  const columns = useMemo<ColumnDef<DataTableFeatures, StaffRow>[]>(
    () => [
      { accessorKey: "name", header: ({ column }) => <DataTableColumnHeader column={column} title="Staff" /> },
      {
        accessorKey: "sales",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sales" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.sales)}</div>,
      },
      {
        accessorKey: "tickets",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sales count" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.tickets}</div>,
      },
      {
        accessorKey: "avg_ticket",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Average ticket" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.avg_ticket)}</div>,
      },
      {
        accessorKey: "voids",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Voids" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.voids}</div>,
      },
      {
        accessorKey: "sessions",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sessions" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.sessions}</div>,
      },
      {
        accessorKey: "cash_variance",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Cash variance" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.cash_variance)}</div>,
      },
    ],
    [currency],
  )

  return (
    <DataTable
      columns={columns}
      data={rows}
      filterColumn="name"
      filterPlaceholder="Search staff…"
      empty="No staff sales in this range."
      getRowId={(row) => row.id}
      toolbar={
        <Button
          variant="outline"
          onClick={() =>
            downloadCsv("staff-analytics.csv", [
              ["Staff", "Sales", "Sales count", "Average ticket", "Voids", "Sessions", "Cash variance"],
              ...rows.map((row) => [
                row.name,
                String(row.sales),
                String(row.tickets),
                String(row.avg_ticket),
                String(row.voids),
                String(row.sessions),
                String(row.cash_variance),
              ]),
            ])
          }
        >
          Export CSV
        </Button>
      }
    />
  )
}
