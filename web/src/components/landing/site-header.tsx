"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { MoonIcon, SunIcon } from "lucide-react"

import { LandingAccount } from "@/components/landing/landing-account"
import { ProductWindow } from "@/components/landing/product-window"
import { useThemeTransition } from "@/hooks/use-theme-transition"

const products = [
  { href: "/#product", label: "POS", detail: "Sell from the open register.", path: "pos" },
  { href: "/#procurement", label: "Procurement", detail: "Track the shipment until it is stock.", path: "procurement" },
  { href: "/#product", label: "Inventory", detail: "What arrived is what the floor can sell.", path: "inventory" },
  { href: "/#storefront", label: "Storefront", detail: "Themes, pages, and campaigns on the same catalog.", path: "marketing" },
  { href: "/#product", label: "Accounts", detail: "Close the day on the desk that sold it.", path: "financials/revenue" },
  { href: "/#org", label: "Org chart", detail: "The company, drawn as nodes.", path: "", src: "/preview/setup" },
]

const industries = [
  { href: "/industries", label: "Corporate" },
  { href: "/industries", label: "General retail" },
  { href: "/industries", label: "Electronics" },
  { href: "/industries", label: "Food and beverage" },
  { href: "/industries", label: "Multi-location" },
  { href: "/industries", label: "All industries" },
]

const resources = [
  { href: "/#pricing", label: "Plans" },
  { href: "/themes", label: "Themes" },
  { href: "/hardware", label: "Hardware" },
  { href: "/#faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
]

type MenuId = "products" | "industries" | "resources" | null

export function SiteHeader({ deskHref = null }: { deskHref?: string | null }) {
  const toggleTheme = useThemeTransition()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState<MenuId>(null)
  const [product, setProduct] = useState(products[0]!)
  const closeTimer = useRef<number>(0)
  const pinned = useRef(false)
  const headerRef = useRef<HTMLElement>(null)
  const [previewReady, setPreviewReady] = useState(false)
  const signedIn = Boolean(deskHref)

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  useEffect(() => {
    if (!menu) return
    const onPointer = (event: MouseEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        pinned.current = false
        setMenu(null)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        pinned.current = false
        setMenu(null)
      }
    }
    window.addEventListener("mousedown", onPointer)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onPointer)
      window.removeEventListener("keydown", onKey)
    }
  }, [menu])

  function openMenu(id: MenuId) {
    window.clearTimeout(closeTimer.current)
    if (id === "products") setPreviewReady(true)
    setMenu(id)
  }

  function closeMenu() {
    if (pinned.current) return
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setMenu(null), 180)
  }

  function toggleMenu(id: Exclude<MenuId, null>) {
    window.clearTimeout(closeTimer.current)
    if (menu === id && pinned.current) {
      pinned.current = false
      setMenu(null)
      return
    }
    pinned.current = true
    if (id === "products") setPreviewReady(true)
    setMenu(id)
  }

  function pickMenu() {
    pinned.current = false
    setMenu(null)
  }

  return (
    <header ref={headerRef} className="sticky top-0 z-50 overflow-visible bg-background transition-colors duration-500">
      <nav className="relative mx-auto flex max-w-[1400px] items-center justify-between px-6 py-3 min-[900px]:px-10 min-[1200px]:px-16">
        <div className="flex min-w-0 items-center gap-4 min-[1200px]:gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 no-underline" aria-label="ComeraOS">
            <Image src="/brand/mark-sm.png" alt="" width={64} height={64} className="size-5 dark:invert" />
            <span className="text-[15px] font-medium tracking-tight whitespace-nowrap">ComeraOS</span>
          </Link>

          <div className="hidden items-center gap-1 min-[900px]:flex min-[1200px]:gap-2">
            <div className="relative" onMouseEnter={() => openMenu("products")} onMouseLeave={closeMenu}>
              <MenuButton label="Products" open={menu === "products"} onClick={() => toggleMenu("products")} />
              <div
                className={`absolute top-full left-0 z-50 -mt-2 w-[min(720px,calc(100vw-48px))] pt-5 transition-[opacity,transform] duration-150 ease-out ${
                  menu === "products" ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0"
                }`}
              >
                <div className="grid grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] gap-1 overflow-hidden rounded-[20px] bg-background p-2 shadow-[0px_8px_32px_rgba(0,0,0,0.08)] ring-1 ring-foreground/6">
                  <ul className="flex h-[420px] flex-col gap-0.5 overflow-x-hidden overflow-y-auto p-1">
                    {products.map((item) => (
                      <li key={item.label}>
                        <Link
                          href={item.href}
                          onMouseEnter={() => setProduct(item)}
                          onClick={pickMenu}
                          className={`block rounded-[14px] px-3.5 py-2.5 no-underline transition-colors duration-150 ${
                            product.label === item.label ? "bg-muted" : "hover:bg-muted/60"
                          }`}
                        >
                          <span className="block truncate text-sm font-semibold">{item.label}</span>
                          <span className="mt-0.5 block truncate text-[13px] leading-[1.4] text-muted-foreground">{item.detail}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="relative h-[420px] overflow-hidden rounded-[16px] bg-muted p-3">
                    {previewReady ? (
                      <ProductWindow
                        key={product.label}
                        path={product.path}
                        src={product.src}
                        label={`Harbor Counter · ${product.label}`}
                        interactive={false}
                        eager
                        frameHeight={1480}
                        className="shadow-none"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="relative" onMouseEnter={() => openMenu("industries")} onMouseLeave={closeMenu}>
              <MenuButton label="Industries" open={menu === "industries"} onClick={() => toggleMenu("industries")} />
              <SimpleMenu open={menu === "industries"} items={industries} onPick={pickMenu} />
            </div>

            <NavLink href="/#pricing">Pricing</NavLink>
            <NavLink href="/#portals">Portals</NavLink>

            <div className="relative" onMouseEnter={() => openMenu("resources")} onMouseLeave={closeMenu}>
              <MenuButton label="Resources" open={menu === "resources"} onClick={() => toggleMenu("resources")} />
              <SimpleMenu open={menu === "resources"} items={resources} onPick={pickMenu} />
            </div>

            <NavLink href="/#org">Org chart</NavLink>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Toggle color theme"
            title="Toggle color theme"
            onClick={(event) => {
              const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
              void toggleTheme({
                x: left + width / 2,
                y: top + height / 2,
              })
            }}
          >
            <SunIcon className="hidden size-4 dark:block" />
            <MoonIcon className="size-4 dark:hidden" />
          </button>
          {signedIn ? (
            <>
              <Link href={deskHref ?? "/app"} className="hidden items-center px-3 py-2 text-[14px] font-medium whitespace-nowrap no-underline min-[640px]:inline-flex">
                Open desk
              </Link>
              <LandingAccount className="size-8 overflow-hidden rounded-full" />
            </>
          ) : (
            <>
              <Link href="/login" className="hidden items-center px-3 py-2 text-[14px] font-medium whitespace-nowrap no-underline min-[640px]:inline-flex">
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-[34px] items-center justify-center rounded-full border border-foreground bg-foreground px-4 text-[13px] font-medium whitespace-nowrap text-background no-underline"
              >
                Get started
              </Link>
            </>
          )}
          <button
            type="button"
            className="flex flex-col gap-[5px] border-none bg-transparent p-2 min-[900px]:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? (
              <span className="relative block size-4">
                <span className="absolute top-1/2 left-0 h-[1.5px] w-4 -translate-y-1/2 rotate-45 bg-foreground" />
                <span className="absolute top-1/2 left-0 h-[1.5px] w-4 -translate-y-1/2 -rotate-45 bg-foreground" />
              </span>
            ) : (
              <>
                <span className="block h-[1.5px] w-4 bg-foreground" />
                <span className="block h-[1.5px] w-4 bg-foreground" />
                <span className="block h-[1.5px] w-4 bg-foreground" />
              </>
            )}
          </button>
        </div>
      </nav>

      <div
        className={`relative overflow-hidden transition-[max-height,opacity] duration-300 min-[900px]:hidden ${
          open ? "max-h-[80vh] opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <nav className="flex max-h-[80vh] flex-col gap-5 overflow-y-auto px-6 py-4" aria-label="Site">
          <MobileGroup title="Products" items={products.map(({ href, label }) => ({ href, label }))} onPick={() => setOpen(false)} />
          {signedIn ? (
            <Link href={deskHref ?? "/app"} className="text-[16px] font-medium" onClick={() => setOpen(false)}>
              Open desk
            </Link>
          ) : (
            <Link href="/login" className="text-[16px] font-medium" onClick={() => setOpen(false)}>
              Log in
            </Link>
          )}
          <MobileGroup title="Industries" items={industries} onPick={() => setOpen(false)} />
          <Link href="/#pricing" className="text-[16px] font-medium" onClick={() => setOpen(false)}>
            Pricing
          </Link>
          <Link href="/#portals" className="text-[16px] font-medium" onClick={() => setOpen(false)}>
            Portals
          </Link>
          <MobileGroup title="Resources" items={resources} onPick={() => setOpen(false)} />
          <Link href="/#org" className="text-[16px] font-medium" onClick={() => setOpen(false)}>
            Org chart
          </Link>
        </nav>
      </div>
    </header>
  )
}

function MenuButton({ label, open, onClick }: { label: string; open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-haspopup="true"
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border-none px-3 py-1.5 text-[14px] font-medium transition-colors duration-150 ${
        open ? "bg-muted" : "bg-transparent hover:bg-muted"
      }`}
    >
      {label}
      <svg aria-hidden="true" className={`size-3 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none" viewBox="0 0 12 12">
        <path d="M3 4.5l3 3 3-3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" />
      </svg>
    </button>
  )
}

function NavLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="rounded-full px-3 py-1.5 text-[14px] font-medium whitespace-nowrap no-underline transition-colors duration-150 hover:bg-muted">
      {children}
    </Link>
  )
}

function SimpleMenu({
  open,
  items,
  onPick,
}: {
  open: boolean
  items: { href: string; label: string }[]
  onPick: () => void
}) {
  return (
    <div
      className={`absolute top-full left-0 z-50 -mt-2 pt-5 transition-[opacity,transform] duration-150 ease-out ${
        open ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0"
      }`}
    >
      <div className="min-w-[180px] rounded-[16px] bg-background p-1.5 shadow-[0px_8px_32px_rgba(0,0,0,0.08)] ring-1 ring-foreground/6">
        {items.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            onClick={onPick}
            className="block rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-150 hover:bg-muted"
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  )
}

function MobileGroup({
  title,
  items,
  onPick,
}: {
  title: string
  items: { href: string; label: string }[]
  onPick: () => void
}) {
  return (
    <div>
      <p className="text-[16px] font-medium">{title}</p>
      <div className="mt-2 flex flex-col gap-2 pl-3">
        {items.map((item) => (
          <Link key={item.label} href={item.href} className="text-[15px] text-muted-foreground" onClick={onPick}>
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  )
}
