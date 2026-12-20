import type { ReactNode } from "react"
import Link from "next/link"

import { SiteHeader } from "@/components/landing/site-header"

import "./landing.css"

export function MarketingPage({
  deskHref = null,
  title,
  body,
  children,
}: {
  deskHref?: string | null
  title: string
  body: string
  children: ReactNode
}) {
  const signedIn = Boolean(deskHref)
  return (
    <div className="overflow-x-clip bg-background text-foreground">
      <SiteHeader deskHref={deskHref} />
      <main className="px-5 pb-20 pt-32">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-4xl font-medium tracking-tight text-balance sm:text-5xl">{title}</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">{body}</p>
          <div className="mt-10">{children}</div>
        </div>
      </main>
      <footer className="border-t border-border px-5 py-14">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            ComeraOS
          </Link>
          <div className="flex gap-4">
            {signedIn ? (
              <Link href={deskHref ?? "/app"} className="hover:text-foreground">
                Open desk
              </Link>
            ) : (
              <>
                <Link href="/login" className="hover:text-foreground">
                  Log in
                </Link>
                <Link href="/signup" className="hover:text-foreground">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}
