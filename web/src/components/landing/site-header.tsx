"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import { ChevronDownIcon, MoonIcon, SunIcon } from "lucide-react"

import { LandingAccount } from "@/components/landing/landing-account"
import { useThemeTransition } from "@/hooks/use-theme-transition"

const featureItems = [
  { href: "/#product", label: "Point of Sale", note: "Sell what is on hand at the counter." },
  { href: "/#product", label: "Products and catalogue", note: "SKU, price, and cost come first." },
  { href: "/#product", label: "Inventory and buying", note: "Stock follows the shipment." },
  { href: "/#features", label: "Orders", note: "The live ledger and the completed one." },
  { href: "/#features", label: "CRM", note: "Customers and the pipeline, beside the sale." },
  { href: "/#features", label: "Financials and reporting", note: "Spend, capital, and the books." },
  { href: "/#businesses", label: "Portfolio and admin", note: "Every business you open, on one owner desk." },
]

const links = [
  { href: "/industries", label: "Industries" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/hardware", label: "Hardware" },
  { href: "/contact", label: "Contact" },
]

export function SiteHeader({ deskHref = null }: { deskHref?: string | null }) {
  const { resolvedTheme } = useTheme()
  const toggleTheme = useThemeTransition()
  const [mounted, setMounted] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const featuresRef = useRef<HTMLDivElement>(null)
  const signedIn = Boolean(deskHref)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!featuresOpen) return
    const onPointer = (event: MouseEvent) => {
      if (!featuresRef.current?.contains(event.target as Node)) setFeaturesOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFeaturesOpen(false)
    }
    window.addEventListener("mousedown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [featuresOpen])

  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const delta = y - last
      if (Math.abs(delta) > 6) {
        setHidden(delta > 0 && y > 72)
        last = y
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const isDark = resolvedTheme === "dark"
  const label = mounted
    ? isDark
      ? "Switch to light theme"
      : "Switch to dark theme"
    : "Toggle color theme"

  return (
    <header
      className={`float-nav${hidden ? " is-hidden" : ""}`}
      onFocus={() => setHidden(false)}
    >
      <div className="float-bar">
        <Link href="/" className="grid size-10 shrink-0 place-items-center" aria-label="ComeraOS">
          <img
            src="/brand/mark.png"
            alt=""
            width={980}
            height={1024}
            className="size-7 invert"
          />
        </Link>

        <nav className="float-links" aria-label="Sections">
          <Link href="/" className="float-link">
            Home
          </Link>
          <div className="float-features" ref={featuresRef}>
            <button
              type="button"
              className={`float-link float-features-btn${featuresOpen ? " is-open" : ""}`}
              aria-expanded={featuresOpen}
              aria-controls="features-menu"
              onClick={() => setFeaturesOpen((value) => !value)}
            >
              Features
              <ChevronDownIcon className="size-3.5" />
            </button>
            {featuresOpen ? (
              <div id="features-menu" className="float-features-panel" role="menu">
                <div className="float-features-grid">
                  {featureItems.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="float-features-item"
                      role="menuitem"
                      onClick={() => setFeaturesOpen(false)}
                    >
                      <span className="float-features-label">{item.label}</span>
                      <span className="float-features-note">{item.note}</span>
                    </Link>
                  ))}
                </div>
                <div className="float-features-aside">
                  <p>Everything a working day uses</p>
                  <span>POS, stock, buying, orders, books, and the owner desk.</span>
                  <Link href="/#features" onClick={() => setFeaturesOpen(false)}>
                    See all features
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="float-link">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            className="float-theme"
            aria-label={label}
            onClick={(event) => {
              const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
              void toggleTheme({
                x: left + width / 2,
                y: top + height / 2,
              })
            }}
          >
            {mounted ? (
              isDark ? (
                <SunIcon className="size-4" />
              ) : (
                <MoonIcon className="size-4" />
              )
            ) : (
              <MoonIcon className="size-4 opacity-0" />
            )}
          </button>
          {signedIn ? (
            <>
              <Link href={deskHref ?? "/app"} className="float-cta">
                Open desk
              </Link>
              <LandingAccount className="float-avatar" />
            </>
          ) : (
            <>
              <Link href="/login" className="float-login">
                Log in
              </Link>
              <Link href="/signup" className="float-cta">
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
