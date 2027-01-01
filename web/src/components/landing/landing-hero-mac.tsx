"use client"

import { useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"

import { MacbookScroll } from "@/components/ui/macbook-scroll"
import { previewSlug } from "@/lib/preview/fixtures"

const FRAME_WIDTH = 1440
const FRAME_HEIGHT = 900
const LAPTOP_WIDTH = 560
const LAPTOP_HEIGHT = 860

export function LandingHeroMac() {
  const track = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const node = wrap.current
    if (!node) return
    const update = () => {
      const widthScale = node.clientWidth / LAPTOP_WIDTH
      const heightScale = (window.innerHeight - 88) / LAPTOP_HEIGHT
      setScale(Math.min(1, widthScale, heightScale))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    window.addEventListener("resize", update)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", update)
    }
  }, [])

  return (
    <div ref={track} className="relative h-[125vh] md:h-[135vh]">
      <div ref={wrap} className="sticky top-14 flex min-h-[calc(100vh-3.5rem)] items-start justify-center md:top-16 md:min-h-[calc(100vh-4rem)]">
        <div
          style={
            scale === 1
              ? undefined
              : {
                  transform: `scale(${scale})`,
                  transformOrigin: "top center",
                  width: LAPTOP_WIDTH,
                  height: LAPTOP_HEIGHT * scale,
                }
          }
        >
          <MacbookScroll
            scrollRef={track}
            title={
              <span>
                The live desk, <br /> on one screen.
              </span>
            }
            showGradient
            screen={<HeroScreen />}
          />
        </div>
      </div>
    </div>
  )
}

function HeroScreen() {
  const { resolvedTheme } = useTheme()
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.34)
  const theme = resolvedTheme ?? "light"
  const src = `/preview/${previewSlug}/pos`

  useEffect(() => {
    const node = frame.current
    if (!node) return
    const update = () => setScale(node.clientWidth / FRAME_WIDTH)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={frame} className="relative h-full w-full overflow-hidden bg-background">
      <iframe
        key={`${theme}-${src}`}
        title="Harbor Counter register"
        src={src}
        loading="eager"
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-background"
        style={{ width: FRAME_WIDTH, height: FRAME_HEIGHT, transform: `scale(${scale})` }}
      />
    </div>
  )
}
