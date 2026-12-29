"use client"

import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { downloadCsv } from "@/lib/analytics-csv"
import type { ReportResult } from "@/lib/reports/load"

export function ReportView({ result, csvName }: { result: ReportResult; csvName: string }) {
  return (
    <div className="flex flex-col gap-4">
      {result.kpis.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {result.kpis.map((kpi) => (
            <div key={kpi.label} className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
              <p className="text-xs text-muted-foreground">{kpi.label}</p>
              <p className="mt-1 text-lg font-medium tabular-nums">{kpi.value}</p>
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="button" variant="outline" onClick={() => downloadCsv(csvName, result.csv)}>
          Export
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow>
              {result.columns.map((column) => (
                <TableHead key={column.key} className={column.align === "right" ? "text-right" : undefined}>
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={Math.max(result.columns.length, 1)} className="text-muted-foreground">
                  {result.empty}
                </TableCell>
              </TableRow>
            ) : (
              result.rows.map((row, index) => (
                <TableRow key={`${row[result.columns[0]?.key ?? "row"]}-${index}`}>
                  {result.columns.map((column) => (
                    <TableCell key={column.key} className={column.align === "right" ? "text-right tabular-nums" : undefined}>
                      {row[column.key] ?? "—"}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
