"use client"

import { useMemo, useState } from "react"
import { format } from "date-fns"
import { CalendarIcon } from "lucide-react"
import type { DateRange } from "react-day-picker"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { shiftDay } from "@/lib/home-analytics"
import { rangeLabel } from "@/lib/analytics-range"
import { cn } from "@/lib/utils"

function asDate(day: string) {
  return new Date(`${day}T12:00:00`)
}

function asDay(date: Date) {
  return format(date, "yyyy-MM-dd")
}

export function AnalyticsRangePicker({
  from,
  to,
  today,
  onChange,
}: {
  from: string
  to: string
  today: string
  onChange: (next: { from: string; to: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const selected = useMemo<DateRange>(() => ({ from: asDate(from), to: asDate(to) }), [from, to])
  const presets = [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: shiftDay(today, -6), to: today },
    { label: "Last 30 days", from: shiftDay(today, -29), to: today },
    { label: "This month", from: `${today.slice(0, 8)}01`, to: today },
    {
      label: "Last month",
      from: `${shiftDay(`${today.slice(0, 8)}01`, -1).slice(0, 8)}01`,
      to: shiftDay(`${today.slice(0, 8)}01`, -1),
    },
  ]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" className="justify-start font-normal">
            <CalendarIcon />
            {rangeLabel(from, to)}
          </Button>
        }
      />
      <PopoverContent className="w-auto p-3" align="end">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-col gap-1">
            {presets.map((preset) => (
              <Button
                key={preset.label}
                variant="ghost"
                className={cn("justify-start", preset.from === from && preset.to === to && "bg-muted")}
                onClick={() => {
                  onChange({ from: preset.from, to: preset.to })
                  setOpen(false)
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <Calendar
            mode="range"
            numberOfMonths={1}
            selected={selected}
            onSelect={(next) => {
              if (!next?.from) return
              const start = asDay(next.from)
              const end = asDay(next.to ?? next.from)
              onChange(start <= end ? { from: start, to: end } : { from: end, to: start })
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
