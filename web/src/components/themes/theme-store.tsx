import Link from "next/link"

import { ThemeAcquire } from "@/components/themes/theme-acquire"
import { ThemePreviewCard } from "@/components/themes/theme-preview-card"
import { SiteHeader } from "@/components/landing/site-header"
import { themePriceLabel, type MarketplaceTheme } from "@/lib/themes/marketplace"

import "@/components/landing/landing.css"

const themeHighlights = [
  {
    title: "Adaptable to your brand",
    body: "Bring the store to life with colors, type, and section settings you edit in Marketing.",
  },
  {
    title: "Tell your story",
    body: "Home, pages, and blog posts give shoppers a place to read about the catalog.",
  },
  {
    title: "Built for pickup",
    body: "Cart and checkout send orders to the desk so the team can fulfill them.",
  },
]

const themeFeatures = [
  {
    title: "Cart and checkout",
    items: ["Cart", "Pickup checkout", "Orders land in Online sales"],
  },
  {
    title: "Marketing and conversion",
    items: ["Announcement bar", "Pages", "Blog posts", "Header and footer menus"],
  },
  {
    title: "Merchandising",
    items: ["Home hero", "Featured products", "Catalog grid", "Product pages"],
  },
  {
    title: "Product discovery",
    items: ["Catalog", "Header navigation", "Product links from the home page"],
  },
]

export function ThemeStoreShell({
  deskHref,
  children,
}: {
  deskHref?: string | null
  children: React.ReactNode
}) {
  return (
    <div className="min-h-dvh overflow-x-clip bg-background text-foreground">
      <SiteHeader deskHref={deskHref} />
      <main className="px-5 pb-20 pt-16">{children}</main>
      <footer className="border-t border-border px-5 py-14">
        <div className="mx-auto grid max-w-6xl gap-10 sm:grid-cols-3">
          <div className="grid gap-2 text-sm">
            <p className="font-medium">Categories</p>
            <Link href="/themes/all" className="text-muted-foreground hover:text-foreground">
              All themes
            </Link>
            <Link href="/themes/all?price=free" className="text-muted-foreground hover:text-foreground">
              Free themes
            </Link>
            <Link href="/themes/all?price=paid" className="text-muted-foreground hover:text-foreground">
              Paid themes
            </Link>
          </div>
          <div className="grid gap-2 text-sm">
            <p className="font-medium">Comera</p>
            <Link href="/" className="text-muted-foreground hover:text-foreground">
              Home
            </Link>
            <Link href="/industries" className="text-muted-foreground hover:text-foreground">
              Industries
            </Link>
            <Link href="/#pricing" className="text-muted-foreground hover:text-foreground">
              Pricing
            </Link>
          </div>
          <div className="grid content-start gap-2 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Theme Store</p>
            <p>Free and paid website templates for Comera stores.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

export function ThemeStoreHome({
  themes,
  business,
}: {
  themes: MarketplaceTheme[]
  business?: string
}) {
  const query = business ? `?business=${business}` : ""
  const top = themes.slice(0, 3)
  const free = themes.filter((theme) => theme.price <= 0)
  const paid = themes.filter((theme) => theme.price > 0)

  return (
    <div className="mx-auto grid max-w-6xl gap-16">
      <section className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-medium tracking-tight text-balance sm:text-6xl">Choose the right theme for your business</h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
            Look for a design with the features you need most, then customize from there.
          </p>
        </div>
        <Link href={`/themes/all${query}`} className="rounded-full bg-foreground px-4 py-2 text-sm text-background">
          View all
        </Link>
      </section>

      <section className="grid gap-6">
        <div>
          <h2 className="text-2xl font-medium tracking-tight">Top themes</h2>
          <p className="mt-1 text-sm text-muted-foreground">Fully flexible and ready to edit with Comera’s latest storefront features.</p>
        </div>
        <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
          {top.map((theme) => (
            <ThemePreviewCard key={theme.id} theme={theme} href={`/themes/${theme.slug}${query}`} large />
          ))}
        </div>
      </section>

      <section className="grid gap-8 border-y py-12 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <h2 className="text-2xl font-medium tracking-tight">What every theme gets you</h2>
        <div className="grid gap-4 text-sm leading-6 text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">Built for commerce</span>
            {" — "}
            home, catalog, product, cart, and pickup checkout.
          </p>
          <p>
            <span className="font-medium text-foreground">All the essentials</span>
            {" — "}
            pages, blog posts, menus, files, and section settings.
          </p>
          <p>
            <span className="font-medium text-foreground">Customize in Marketing</span>
            {" — "}
            save a draft, then publish when the store is ready.
          </p>
        </div>
      </section>

      <section className="grid gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-medium tracking-tight">Free themes</h2>
            <p className="mt-1 text-sm text-muted-foreground">Add these to a store at no charge.</p>
          </div>
          <Link href={`/themes/all?price=free${business ? `&business=${business}` : ""}`} className="text-sm underline underline-offset-4">
            More free themes
          </Link>
        </div>
        <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
          {free.map((theme) => (
            <ThemePreviewCard key={theme.id} theme={theme} href={`/themes/${theme.slug}${query}`} />
          ))}
        </div>
      </section>

      {paid.length > 0 ? (
        <section className="grid gap-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-medium tracking-tight">Paid themes</h2>
              <p className="mt-1 text-sm text-muted-foreground">Buy a theme once, then keep it in Your themes.</p>
            </div>
            <Link href={`/themes/all?price=paid${business ? `&business=${business}` : ""}`} className="text-sm underline underline-offset-4">
              More paid themes
            </Link>
          </div>
          <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
            {paid.map((theme) => (
              <ThemePreviewCard key={theme.id} theme={theme} href={`/themes/${theme.slug}${query}`} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid gap-6">
        <div>
          <h2 className="text-2xl font-medium tracking-tight">Themes for every kind of store</h2>
          <p className="mt-1 text-sm text-muted-foreground">Comera themes flex to fit every kind and size of business—including yours.</p>
        </div>
        <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {themes.map((theme) => (
            <Link key={theme.id} href={`/themes/${theme.slug}${query}`} className="rounded-2xl border p-4 hover:bg-muted/40">
              <p className="font-medium">{theme.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{themePriceLabel(theme)}</p>
              <p className="mt-3 text-sm">View theme</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 rounded-3xl border px-6 py-10 sm:px-10">
        <h2 className="text-3xl font-medium tracking-tight">Build fast and sell more with Comera themes</h2>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Add a free theme or buy a paid one, then customize sections from Marketing and publish when the store is ready.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/themes/all${query}`} className="rounded-full bg-foreground px-4 py-2 text-sm text-background">
            Browse all themes
          </Link>
          <Link href="/app" className="rounded-full border px-4 py-2 text-sm">
            Open the desk
          </Link>
        </div>
      </section>
    </div>
  )
}

export function ThemeStoreBrowse({
  themes,
  price,
  business,
}: {
  themes: MarketplaceTheme[]
  price?: string
  business?: string
}) {
  const query = business ? `?business=${business}` : ""
  const freeCount = themes.filter((theme) => theme.price <= 0).length
  const paidCount = themes.filter((theme) => theme.price > 0).length
  const filtered = themes.filter((theme) => {
    if (price === "free") return theme.price <= 0
    if (price === "paid") return theme.price > 0
    return true
  })

  return (
    <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="grid content-start gap-6">
        <h1 className="text-3xl font-medium tracking-tight">Browse all themes</h1>
        <div className="grid gap-2 text-sm">
          <p className="font-medium">Price</p>
          <Link href={`/themes/all${query}`} className={!price ? "flex justify-between font-medium" : "flex justify-between text-muted-foreground"}>
            <span>All</span>
            <span>{themes.length}</span>
          </Link>
          <Link href={`/themes/all?price=free${business ? `&business=${business}` : ""}`} className={price === "free" ? "flex justify-between font-medium" : "flex justify-between text-muted-foreground"}>
            <span>Free</span>
            <span>{freeCount}</span>
          </Link>
          <Link href={`/themes/all?price=paid${business ? `&business=${business}` : ""}`} className={price === "paid" ? "flex justify-between font-medium" : "flex justify-between text-muted-foreground"}>
            <span>Paid</span>
            <span>{paidCount}</span>
          </Link>
        </div>
      </aside>
      <section className="grid gap-6">
        <p className="text-sm text-muted-foreground">
          {filtered.length === 0
            ? "0 themes"
            : `1-${filtered.length} of ${filtered.length} ${filtered.length === 1 ? "theme" : "themes"}`}
        </p>
        <div className="grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((theme) => (
            <ThemePreviewCard key={theme.id} theme={theme} href={`/themes/${theme.slug}${query}`} />
          ))}
        </div>
      </section>
    </div>
  )
}

export function ThemeStoreDetail({
  theme,
  themes,
  business,
}: {
  theme: MarketplaceTheme
  themes: MarketplaceTheme[]
  business?: string
}) {
  const query = business ? `?business=${business}` : ""
  const more = themes.filter((item) => item.id !== theme.id)

  return (
    <div className="mx-auto grid max-w-6xl gap-16">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <ThemePreviewCard theme={theme} href={`/themes/${theme.slug}${query}`} large />
        <div className="grid content-start gap-4">
          <p className="text-sm text-muted-foreground">{themePriceLabel(theme)}</p>
          <h1 className="text-4xl font-medium tracking-tight">{theme.name}</h1>
          <p className="text-base leading-7 text-muted-foreground">{theme.description}</p>
          <p className="text-sm text-muted-foreground">by Comera</p>
          <ThemeAcquire theme={theme} businessSlug={business} />
        </div>
      </div>

      <section className="grid gap-8 md:grid-cols-3">
        {themeHighlights.map((item) => (
          <div key={item.title} className="grid gap-2">
            <h2 className="text-lg font-medium tracking-tight">{item.title}</h2>
            <p className="text-sm leading-6 text-muted-foreground">{item.body}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-8">
        <h2 className="text-2xl font-medium tracking-tight">Features</h2>
        <div className="grid gap-8 sm:grid-cols-2">
          {themeFeatures.map((group) => (
            <div key={group.title} className="grid gap-3">
              <h3 className="font-medium">{group.title}</h3>
              <ul className="grid gap-1 text-sm text-muted-foreground">
                {group.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {more.length > 0 ? (
        <section className="grid gap-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-2xl font-medium tracking-tight">More themes</h2>
            <Link href={`/themes/all${query}`} className="text-sm underline underline-offset-4">
              View all
            </Link>
          </div>
          <div className="grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
            {more.map((item) => (
              <ThemePreviewCard key={item.id} theme={item} href={`/themes/${item.slug}${query}`} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid gap-8 border-t pt-12 md:grid-cols-2">
        <div className="grid gap-2">
          <h2 className="text-lg font-medium tracking-tight">Keep it on the store</h2>
          <p className="text-sm leading-6 text-muted-foreground">Add a free theme or buy a paid one once, then keep it in Your themes.</p>
        </div>
        <div className="grid gap-2">
          <h2 className="text-lg font-medium tracking-tight">Customize until you publish</h2>
          <p className="text-sm leading-6 text-muted-foreground">Save a draft in Marketing, preview the store, then publish when the catalog looks right.</p>
        </div>
      </section>
    </div>
  )
}
