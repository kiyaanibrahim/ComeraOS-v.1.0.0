"use client"

import { useCallback, useEffect, useState } from "react"

import { cn } from "cn"

const SLOW_MS = 300

function useListReady(id: string | null | undefined) {
  const [readyId, setReadyId] = useState<string | null>(null)
  const markReady = useCallback(() => {
    setReadyId(id ?? null)
  }, [id])
  return { ready: Boolean(id) && readyId === id, markReady }
}

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-accent", className)}
      {...props}
    />
  )
}

function AfterDelay({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => setShow(true), SLOW_MS)
    return () => window.clearTimeout(id)
  }, [])

  if (!show) {
    return (
      <div className={className} aria-busy="true">
        <span className="sr-only">Loading</span>
      </div>
    )
  }

  return children
}

function TableSkeleton({
  rows = 8,
  columns = 5,
  toolbar = true,
}: {
  rows?: number
  columns?: number
  toolbar?: boolean
}) {
  return (
    <AfterDelay>
      <TableSkeletonFrame rows={rows} columns={columns} toolbar={toolbar} />
    </AfterDelay>
  )
}

function TableSkeletonFrame({
  rows = 8,
  columns = 5,
  toolbar = true,
}: {
  rows?: number
  columns?: number
  toolbar?: boolean
}) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Loading</span>
      {toolbar ? (
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-full max-w-sm" />
          <Skeleton className="h-8 w-32" />
          <Skeleton className="ml-auto h-8 w-28" />
        </div>
      ) : null}
      <div className="overflow-hidden rounded-md border">
        <div className="flex gap-4 border-b px-3 py-3">
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton key={column} className="h-4 flex-1" />
          ))}
        </div>
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex items-center gap-4 border-b px-3 py-3 last:border-b-0">
            {Array.from({ length: columns }, (_, column) => (
              <Skeleton key={column} className={cn("h-4 flex-1", column === 0 && "max-w-36")} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function FormSkeleton({ sections = 4 }: { sections?: number }) {
  return (
    <AfterDelay>
      <FormSkeletonFrame sections={sections} />
    </AfterDelay>
  )
}

function FormSkeletonFrame({ sections = 4 }: { sections?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading</span>
      {Array.from({ length: sections }, (_, section) => (
        <div key={section} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-2/3" />
        </div>
      ))}
    </div>
  )
}

function PageSkeletonFrame() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <TableSkeletonFrame />
    </div>
  )
}

function PageSkeleton() {
  return (
    <AfterDelay>
      <PageSkeletonFrame />
    </AfterDelay>
  )
}

function DashboardSkeletonFrame() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-24 w-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <AfterDelay>
      <DashboardSkeletonFrame />
    </AfterDelay>
  )
}

function ShellSkeleton() {
  return (
    <AfterDelay className="min-h-dvh bg-background">
      <div className="flex h-dvh w-full min-w-0 bg-background" aria-busy="true">
        <div className="hidden w-64 shrink-0 flex-col gap-2 border-r bg-sidebar p-3 md:flex">
          <Skeleton className="mb-2 h-12 w-full" />
          {Array.from({ length: 8 }, (_, row) => (
            <Skeleton key={row} className="h-8 w-full" />
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4">
            <Skeleton className="size-7" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="ml-auto size-8 rounded-full" />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden p-4 sm:p-6">
            <div className="mx-auto h-full w-full max-w-6xl">
              <PageSkeletonFrame />
            </div>
          </div>
        </div>
      </div>
    </AfterDelay>
  )
}

export { DashboardSkeleton, FormSkeleton, PageSkeleton, ShellSkeleton, Skeleton, TableSkeleton, useListReady }
