"use client"

import { useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"

import { previewSlug } from "@/lib/preview/fixtures"
import { cn } from "@/lib/utils"

const FRAME_WIDTH = 1440
const FRAME_HEIGHT = 900

export function ProductWindow({
  path = "",
  src: srcOverride,
  interactive = true,
  className,
  label = "Harbor Counter · ComeraOS",
  frameHeight = FRAME_HEIGHT,
  eager = false,
  chrome = true,
}: {
  path?: string
  src?: string
  interactive?: boolean
  className?: string
  label?: string
  frameHeight?: number
  eager?: boolean
  chrome?: boolean
}) {
  const { resolvedTheme } = useTheme()
  const shell = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [visible, setVisible] = useState(eager)
  const theme = resolvedTheme ?? "light"
  const src = srcOverride ?? `/preview/${previewSlug}${path ? `/${path}` : ""}`

  useEffect(() => {
    const node = frame.current
    if (!node) return
    const update = () => setScale(node.clientWidth / FRAME_WIDTH)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (eager || visible) return
    const node = shell.current
    if (!node) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: "240px 0px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [eager, visible])

  return (
    <div
      ref={shell}
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_80px_-48px_rgba(0,0,0,0.45)]",
        className,
      )}
    >
      {chrome ? (
        <div className="flex items-center gap-1.5 border-b border-border bg-muted/60 px-3 py-2.5">
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="size-2.5 rounded-full bg-foreground/15" />
          <span className="ml-3 truncate text-xs text-muted-foreground">{label}</span>
        </div>
      ) : null}
      <div
        ref={frame}
        className="relative w-full overflow-hidden bg-background"
        style={{ aspectRatio: `${FRAME_WIDTH} / ${frameHeight}` }}
      >
        {visible ? (
          <iframe
            key={`${theme}-${src}`}
            title="ComeraOS product preview"
            src={src}
            loading={eager ? "eager" : "lazy"}
            className={cn("absolute top-0 left-0 origin-top-left border-0 bg-background", !interactive && "pointer-events-none")}
            style={{ width: FRAME_WIDTH, height: frameHeight, transform: `scale(${scale})` }}
          />
        ) : (
          <div className="absolute inset-0 animate-pulse bg-muted/40" />
        )}
      </div>
    </div>
  )
}
