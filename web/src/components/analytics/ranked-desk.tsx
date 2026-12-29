"use client"

import { useMemo } from "react"
import type { ColumnDef } from "@tanstack/react-table"
import Link from "next/link"
import { Bar, BarChart, XAxis, YAxis } from "recharts"

import { DataTable } from "@/components/data-table/data-table"
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header"
import type { DataTableFeatures } from "@/components/data-table/data-table-features"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { downloadCsv } from "@/lib/analytics-csv"
import { formatMoney } from "@/lib/home-analytics"

export type RankedRow = {
  id: string
  name: string
  quantity: number
  sales: number
  cost: number
  profit: number
  margin: number
  tickets: number
}

export function RankedDesk({
  rows,
  currency,
  noun,
  csvName,
  customerLinks,
  paymentMode = false,
}: {
  rows: RankedRow[]
  currency: string
  noun: string
  csvName: string
  customerLinks?: { base: string }
  paymentMode?: boolean
}) {
  const money = (value: number) => formatMoney(value, currency)
  const top = rows.slice(0, 8).map((row) => ({ label: row.name, value: row.sales, display: money(row.sales) }))
  const config = { value: { label: "Sales", color: "var(--chart-1)" } } satisfies ChartConfig
  const columns = useMemo<ColumnDef<DataTableFeatures, RankedRow>[]>(() => {
    const base: ColumnDef<DataTableFeatures, RankedRow>[] = [
      {
        accessorKey: "name",
        header: ({ column }) => <DataTableColumnHeader column={column} title={noun} />,
        cell: ({ row }) =>
          customerLinks && row.original.id !== "walk-in" ? (
            <Link className="underline-offset-4 hover:underline" href={`${customerLinks.base}/${row.original.id}`}>
              {row.original.name}
            </Link>
          ) : (
            row.original.name
          ),
      },
    ]
    if (paymentMode) {
      return [
        ...base,
        {
          accessorKey: "profit",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Collected" className="justify-end" />,
          cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.profit)}</div>,
        },
        {
          accessorKey: "cost",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Refunded" className="justify-end" />,
          cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.cost)}</div>,
        },
        {
          accessorKey: "sales",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Net" className="justify-end" />,
          cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.sales)}</div>,
        },
        {
          accessorKey: "tickets",
          header: ({ column }) => <DataTableColumnHeader column={column} title="Payments" className="justify-end" />,
          cell: ({ row }) => <div className="text-right tabular-nums">{row.original.tickets}</div>,
        },
      ]
    }
    return [
      ...base,
      {
        accessorKey: "quantity",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Qty" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.quantity}</div>,
      },
      {
        accessorKey: "sales",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sales" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.sales)}</div>,
      },
      {
        accessorKey: "cost",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Cost" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.cost)}</div>,
      },
      {
        accessorKey: "profit",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Profit" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{money(row.original.profit)}</div>,
      },
      {
        accessorKey: "margin",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Margin" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.margin}%</div>,
      },
      {
        accessorKey: "tickets",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sales count" className="justify-end" />,
        cell: ({ row }) => <div className="text-right tabular-nums">{row.original.tickets}</div>,
      },
    ]
  }, [currency, customerLinks, noun, paymentMode])

  return (
    <div className="flex flex-col gap-4">
      {top.length > 0 ? (
        <div className="h-64 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
          <ChartContainer config={config} className="aspect-auto h-full w-full">
            <BarChart data={top} layout="vertical" margin={{ left: 8, right: 12, top: 4, bottom: 4 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="label" width={120} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              <Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
        </div>
      ) : null}
      <DataTable
        columns={columns}
        data={rows}
        filterColumn="name"
        filterPlaceholder={`Search ${noun.toLowerCase()}…`}
        empty={`No ${noun.toLowerCase()} sales in this range.`}
        getRowId={(row) => row.id}
        toolbar={
          <Button
            variant="outline"
            onClick={() =>
              downloadCsv(csvName, [
                paymentMode
                  ? ["Method", "Collected", "Refunded", "Net", "Payments"]
                  : [noun, "Quantity", "Sales", "Cost", "Profit", "Margin", "Sales count"],
                ...rows.map((row) =>
                  paymentMode
                    ? [row.name, String(row.profit), String(row.cost), String(row.sales), String(row.tickets)]
                    : [row.name, String(row.quantity), String(row.sales), String(row.cost), String(row.profit), String(row.margin), String(row.tickets)],
                ),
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
