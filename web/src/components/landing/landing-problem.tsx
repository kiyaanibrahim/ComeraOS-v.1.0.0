"use client"

import { useEffect, useRef, useState } from "react"

const jobs = [
  {
    n: "1",
    title: "Sell from the floor",
    body: "Tickets, bills, quotes, and online sales on the same counter.",
    handled: true,
  },
  {
    n: "2",
    title: "Buy and land the goods",
    body: "Supplier, forwarder, freight, customs, carrier, and tracking.",
    handled: true,
  },
  {
    n: "3",
    title: "Keep stock, the shop, and the books",
    body: "On-hand quantity, the storefront catalog, and the day’s accounts.",
    handled: true,
  },
  {
    n: "4",
    title: "Run the operation",
    body: "The work the company actually does, on one system.",
    handled: false,
  },
]

export function LandingProblem({ shell }: { shell: string }) {
  const list = useRef<HTMLDivElement>(null)
  const [done, setDone] = useState(0)

  useEffect(() => {
    const root = list.current
    if (!root) return
    const rows = [...root.querySelectorAll<HTMLElement>("[data-job]")]
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const index = Number((entry.target as HTMLElement).dataset.job)
          setDone((current) => Math.max(current, index))
        }
      },
      { rootMargin: "-35% 0px -40% 0px", threshold: 0.4 },
    )
    rows.forEach((row) => observer.observe(row))
    return () => observer.disconnect()
  }, [])

  return (
    <section className="py-20 min-[900px]:py-28">
      <div className={`${shell} grid grid-cols-1 items-start gap-10 min-[900px]:grid-cols-2 min-[900px]:gap-16`}>
        <div className="min-[900px]:sticky min-[900px]:top-32 min-[900px]:self-start">
          <p className="mb-4 text-[13px] font-medium text-muted-foreground">The problem</p>
          <h2 className="max-w-[420px] text-[24px] leading-[1.3] tracking-[-0.02em] min-[900px]:text-[28px]">
            Split tools stand between you and the operation.
          </h2>
          <p className="mt-6 max-w-[440px] text-[15px] leading-[1.6] text-muted-foreground min-[900px]:text-[16px]">
            A till, a freight sheet, a stock book, a shop builder, and a second set of books leave the day in pieces. ComeraOS takes that stack off the floor, so running the operation goes back to being the job.
          </p>
          <figure className="mt-8 max-w-md border-l-2 border-border pl-5 text-sm leading-6 text-muted-foreground">
            <blockquote>The counter, the shipment, the warehouse, the storefront, and the books stay on one business.</blockquote>
          </figure>
        </div>

        <div ref={list} className="flex flex-col">
          {jobs.map((job, index) => {
            const complete = job.handled && done > index
            const last = index === jobs.length - 1
            return (
              <div
                key={job.n}
                data-job={index + 1}
                className={
                  last
                    ? "mt-2 flex items-start gap-4 rounded-[20px] bg-muted px-5 py-10"
                    : `mx-5 flex items-start gap-4 py-10 ${index > 0 ? "border-t border-border" : ""}`
                }
              >
                <span className="relative mt-[2px] size-5 shrink-0">
                  {complete ? (
                    <svg viewBox="0 0 16 16" aria-hidden="true" className="absolute inset-0 m-auto size-4">
                      <path d="M3.5 8.2 6.4 11l6.1-6.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    <span className="absolute inset-0 flex items-center justify-center text-[15px] leading-none text-muted-foreground tabular-nums">
                      {job.n}
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium leading-[1.4]">{job.title}</p>
                  <p className="mt-1 text-[14px] leading-[1.5] text-muted-foreground">{job.body}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-[5px] text-[12px] font-semibold whitespace-nowrap ${
                    last ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {last ? "Yours again" : "Handled by ComeraOS"}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
