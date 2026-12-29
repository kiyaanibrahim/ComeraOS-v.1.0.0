"use client"

import { useEffect, useMemo, useState } from "react"
import { FilterIcon, SearchIcon } from "lucide-react"

import { ReportDrawer } from "@/components/reports/report-drawer"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { reportBySlug, reportGroups, reportsHref } from "@/lib/reports/catalog"
import type { ReportsDeskData } from "@/lib/reports/desk"
import type { ReportRange } from "@/lib/reports/range"

function slugFromLocation() {
  const url = new URL(window.location.href)
  const querySlug = url.searchParams.get("report")
  if (querySlug && reportBySlug.has(querySlug)) return querySlug
  const pathSlug = url.pathname.split("/reporting/")[1]
  if (pathSlug && reportBySlug.has(pathSlug)) return pathSlug
  return null
}

export function ReportsList({
  desk,
  openSlug,
}: {
  desk: ReportsDeskData
  openSlug?: string
}) {
  const [query, setQuery] = useState("")
  const [subject, setSubject] = useState("all")
  const [range, setRange] = useState<ReportRange>(desk.range)
  const [selectedSlug, setSelectedSlug] = useState(openSlug ?? null)
  const [drawerSlug, setDrawerSlug] = useState(openSlug ?? null)
  const needle = query.trim().toLowerCase()
  const selected = selectedSlug ? (reportBySlug.get(selectedSlug) ?? null) : null
  const drawerReport = drawerSlug ? (reportBySlug.get(drawerSlug) ?? null) : null

  useEffect(() => {
    function onPop() {
      const slug = slugFromLocation()
      setSelectedSlug(slug)
      if (slug) setDrawerSlug(slug)
    }
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const groups = useMemo(() => {
    return reportGroups
      .filter((group) => subject === "all" || group.title === subject)
      .map((group) => ({
        ...group,
        reports: group.reports.filter((report) => {
          if (!needle) return true
          return (
            report.title.toLowerCase().includes(needle) ||
            report.description.toLowerCase().includes(needle) ||
            group.title.toLowerCase().includes(needle)
          )
        }),
      }))
      .filter((group) => group.reports.length > 0)
  }, [needle, subject])

  function openReport(slug: string) {
    setSelectedSlug(slug)
    setDrawerSlug(slug)
    window.history.pushState(null, "", `${reportsHref(desk.businessKey)}?report=${encodeURIComponent(slug)}`)
  }

  function closeReport() {
    setSelectedSlug(null)
    window.history.pushState(null, "", reportsHref(desk.businessKey))
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-medium tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">Pick a report, say what it&apos;s for, and download it</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onValueChange={setQuery}
            placeholder="Search reports"
            className="h-10 pl-8"
            aria-label="Search reports"
          />
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" className="h-10 gap-2" />}>
            <FilterIcon />
            Filter
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuRadioGroup value={subject} onValueChange={setSubject}>
              <DropdownMenuRadioItem value="all">All subjects</DropdownMenuRadioItem>
              {reportGroups.map((group) => (
                <DropdownMenuRadioItem key={group.title} value={group.title}>
                  {group.title}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {groups.length === 0 ? <p className="text-sm text-muted-foreground">No reports match that search.</p> : null}
      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">{group.title}</h2>
          <ul className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            {group.reports.map((report) => (
              <li key={report.slug} className="border-b last:border-b-0">
                <button
                  type="button"
                  onClick={() => openReport(report.slug)}
                  className="flex w-full items-center px-4 py-3 text-left text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {report.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ReportDrawer
        open={Boolean(selected)}
        report={drawerReport}
        desk={desk}
        range={range}
        onRange={setRange}
        onClose={closeReport}
      />
    </div>
  )
}
