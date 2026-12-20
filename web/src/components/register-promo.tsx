"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Check } from "lucide-react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

const slides = [
  {
    src: "/onboarding/slide-pos.svg",
    title: "Sell from the counter",
    body: "Take orders, print receipts, and close the register from one desk.",
    tone: "bg-[#1d4ed8]",
  },
  {
    src: "/onboarding/slide-stock.svg",
    title: "Keep stock in view",
    body: "Products, inventory, and buying stay on the same business.",
    tone: "bg-[#6d28d9]",
  },
  {
    src: "/onboarding/slide-books.svg",
    title: "Close the books",
    body: "Sales and financials stay with the desk that made them.",
    tone: "bg-[#0369a1]",
  },
] as const

export type FeaturedPlan = {
  name: string
  price: string
  summary: string
  points: readonly string[]
  tone: string
}

export function RegisterPromo({
  active,
  plan,
  preview,
}: {
  active: boolean
  plan?: FeaturedPlan | null
  preview?: ReactNode
}) {
  const reduceMotion = useReducedMotion()
  const [index, setIndex] = useState(0)
  const slide = slides[index] ?? slides[0]
  const tone = preview ? "bg-background text-foreground" : plan?.tone ?? slide.tone

  useEffect(() => {
    if (!active) {
      setIndex(0)
      return
    }
    if (plan || preview) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduce) return
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [active, plan, preview])

  return (
    <aside className={`relative min-h-0 shrink-0 flex-col overflow-hidden transition-colors duration-300 ${preview ? "flex h-[52%] w-full md:h-full md:w-[58%]" : "hidden w-[58%] text-white md:flex"} ${tone}`}>
      {preview ? null : (
        <>
          <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-20 -left-12 size-64 rounded-full bg-white/10" />
        </>
      )}
      {preview ? null : (
      <div className="relative flex items-center gap-2 px-8 pt-7">
        <img src="/brand/mark.png" alt="" width={980} height={1024} className="size-7 invert" />
        <span className="text-sm font-medium tracking-tight">ComeraOS</span>
      </div>
      )}
      <div className={`relative flex min-h-0 flex-1 flex-col ${preview ? "" : "items-center justify-center px-10 pb-6"}`}>
        {preview ? (
          <div className="h-full min-h-0 flex-1">{preview}</div>
        ) : (
        <AnimatePresence mode="wait" initial={false}>
          {plan ? (
            <motion.div
              key={plan.name}
              className="flex w-full max-w-sm flex-col"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="text-sm font-medium tracking-wide text-white/70 uppercase">Plan</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">{plan.name}</h2>
              <p className="mt-3 text-2xl font-medium tracking-tight">{plan.price}</p>
              <p className="mt-3 text-sm leading-6 text-white/80">{plan.summary}</p>
              <ul className="mt-8 flex flex-col gap-3">
                {plan.points.map((point) => (
                  <li key={point} className="flex items-start gap-3 text-sm leading-6">
                    <Check className="mt-0.5 size-4 shrink-0" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          ) : (
            <motion.div
              key={slide.src}
              className="flex w-full flex-col items-center"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <img src={slide.src} alt="" className="h-auto w-full max-w-[420px]" />
              <h2 className="mt-6 max-w-sm text-center text-2xl font-semibold tracking-tight">{slide.title}</h2>
              <p className="mt-2 max-w-sm text-center text-sm leading-6 text-white/80">{slide.body}</p>
            </motion.div>
          )}
        </AnimatePresence>
        )}
      </div>
      {preview ? null : plan ? (
        <div className="relative px-8 pb-7" />
      ) : (
        <div className="relative flex items-center gap-2 px-8 pb-7">
          {slides.map((item, slideIndex) => (
            <button
              key={item.src}
              type="button"
              aria-label={`Show slide ${slideIndex + 1}`}
              aria-current={slideIndex === index ? "true" : undefined}
              className={`h-1.5 rounded-full transition-all ${slideIndex === index ? "w-5 bg-white" : "w-1.5 bg-white/45"}`}
              onClick={() => setIndex(slideIndex)}
            />
          ))}
        </div>
      )}
    </aside>
  )
}
