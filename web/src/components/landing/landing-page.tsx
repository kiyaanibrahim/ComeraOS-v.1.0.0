import Image from "next/image"
import Link from "next/link"

import { LandingControl } from "@/components/landing/landing-control"
import { LandingMarquee } from "@/components/landing/landing-marquee"
import { HeroEnter, Reveal } from "@/components/landing/landing-motion"
import { LandingBuiltFor, LandingFaq, LandingHeroMac, LandingProblem, LandingProcurement, LandingStack } from "@/components/landing/landing-islands"
import { LandingShow } from "@/components/landing/landing-show"
import { SiteHeader } from "@/components/landing/site-header"
import "@/components/landing/landing.css"

const shell = "mx-auto w-full max-w-[1400px] px-6 min-[900px]:px-10 min-[1200px]:px-16"

const modules = [
  { title: "Point of sale", body: "Sell from stock on hand, charge the ticket, and keep the day’s numbers on the register." },
  { title: "Registers and sessions", body: "Open a register, run a session, and close the till against the tickets that posted." },
  { title: "Bills and quotes", body: "Bill history, quotations, and online sales stay on the same counter." },
  { title: "Procurement", body: "Draft orders, suppliers, shipment stages, freight, duty, landing cost, and receiving." },
  { title: "Shipment tracker", body: "Supplier, forwarder, freight, customs, carrier, tracking number, and final delivery on one board." },
  { title: "Inventory", body: "Stock, suppliers, counts, adjustments, transfers, IMEI, and batches." },
  { title: "Products", body: "Catalog, categories, cost, price, and the list buying, POS, and the storefront share." },
  { title: "Customers", body: "CRM, walk-in and named buyers, credit, and ticket history." },
  { title: "Storefront", body: "Themes, editor, pages, blog, navigation, files, campaigns, and storefront analytics." },
  { title: "Analytics", body: "Summary, products, brands, categories, suppliers, customers, payments, staff, hourly, and locations." },
  { title: "Accounts", body: "Revenue, purchasing, expenses, capital, and accounting." },
  { title: "Reports", body: "Sales, tax, inventory, purchasing, payments, and staff exports." },
  { title: "Staff", body: "Owners, admins, managers, and staff, each with a role on the business." },
  { title: "Settings", body: "Taxes, duty rates, credit, locations, registers, print templates, and billing." },
  { title: "Org chart", body: "Company, businesses, places, warehouses, registers, and people as nodes." },
  { title: "Owner desk", body: "Every business on the account, with its own staff and billing." },
  { title: "Admin", body: "Features, plans, registers, health, audit, and users across the account." },
  { title: "Hardware", body: "Print templates and the counter hardware the floor already uses." },
]

const plans = [
  {
    id: "core",
    name: "Starter",
    summary: "The counter and the stock for one business.",
    points: ["POS, registers, bills, and quotes", "Products, catalog, and on-hand stock", "Customers on the same desk"],
  },
  {
    id: "colony",
    name: "Complete",
    summary: "The whole operation, from procurement through the storefront and the accounts.",
    points: ["Everything in Starter", "Procurement, shipments, duty, and landing cost", "Storefront, themes, and campaigns", "Analytics, accounts, reports, staff, and the company map"],
  },
  {
    id: "cosmos",
    name: "Owner",
    summary: "Every business you own, from one owner desk.",
    points: ["Everything in Complete", "Every business on the account", "Features, plans, health, and users", "One company map across the shops"],
  },
]

const comparison = [
  { label: "The counter", left: "Sell from stock on hand, then post the ticket, the bill, and the payment.", right: "A till that does not know the warehouse." },
  { label: "Procurement", left: "Supplier, forwarder, freight, customs, carrier, tracking, duty, and receiving on one tracker.", right: "A shipment lost across email, a freight sheet, and a stock book." },
  { label: "The stock", left: "Receipts, transfers, counts, and sales move the same balance.", right: "Counts that drift from what the floor can sell." },
  { label: "The shop online", left: "Themes, pages, and campaigns sell the same catalog as the register.", right: "A storefront builder with its own products and orders." },
  { label: "The accounts", left: "Revenue, expenses, capital, accounting, and reports stay with the business.", right: "A second set of books after the day is closed." },
  { label: "The company", left: "A node-based map of shops, staff, places, and registers.", right: "Org charts in slides, staff in another app, locations in a sheet." },
  { label: "The portals", left: "Owner, admin, manager, staff, shopper, and platform each open their own desk.", right: "One shared login, or a new tool for every role." },
]

const industries = [
  { n: "01", title: "Corporate", body: "An incorporated company, several businesses, staff, and one owner desk." },
  { n: "02", title: "Staff", body: "Owners, admins, managers, and staff, each on the desks their role can open." },
  { n: "03", title: "General retail", body: "Counter, stock, procurement, and accounts for a shop that sells from the floor." },
  { n: "04", title: "Electronics", body: "IMEI, serial tracking, and a catalog that has to stay exact from warehouse to ticket." },
  { n: "05", title: "Food and beverage", body: "Batches, expiry, locations, and a counter that has to move as fast as the line." },
  { n: "06", title: "Selling", body: "POS, quotes, online sales, customers, and the storefront on one catalog." },
  { n: "07", title: "Accounts", body: "Revenue, purchasing, expenses, capital, accounting, and saved reports." },
  { n: "08", title: "Multi-location", body: "Shops, warehouses, registers, and transfers on one company map." },
]

function Check() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-0.5 size-4 shrink-0">
      <path d="M3.5 8.2 6.4 11l6.1-6.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function LandingPage({
  deskHref = null,
}: {
  skipIntro?: boolean
  deskHref?: string | null
}) {
  const signedIn = Boolean(deskHref)
  const startHref = signedIn ? (deskHref ?? "/app") : "/signup"

  return (
    <div className="bg-background text-foreground">
      <SiteHeader deskHref={deskHref} />

      <main>
        <section className="relative pt-12 pb-0 sm:pt-16">
          <div className="landing-hero-glow" />
          <div className={`relative ${shell} text-center`}>
            <HeroEnter>
              <p className="inline-flex rounded-full border border-border bg-card px-3 py-1 text-sm font-medium text-muted-foreground">
                Operational infrastructure
              </p>
            </HeroEnter>
            <HeroEnter delay={0.08}>
              <h1 className="mx-auto mt-4 max-w-5xl text-4xl font-medium tracking-tight text-balance sm:text-5xl sm:leading-[1.05] lg:text-6xl">
                The whole operation. One system. Nobody else required.
              </h1>
            </HeroEnter>
            <HeroEnter delay={0.16}>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
                ComeraOS runs the counter, procurement, the warehouse, customers, the storefront, accounts, staff, and the company map. Supplier, forwarder, freight, customs, and delivery stay on one tracker. Partner with us and the stack you were about to assemble is already here.
              </p>
            </HeroEnter>
            <HeroEnter delay={0.24} className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href={startHref} className="inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-medium text-background">
                {signedIn ? "Open desk" : "Start free"}
              </Link>
              <Link href="/#product" className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-medium">
                See the live desks
              </Link>
            </HeroEnter>
          </div>
          <LandingHeroMac />
        </section>

        <LandingMarquee />

        <section className="border-b border-border py-12">
          <div className={shell}>
            <Reveal>
              <p className="text-center text-sm font-medium text-muted-foreground">Powered by the stack this product is built on</p>
            </Reveal>
            <div className="mt-6">
              <LandingStack />
            </div>
          </div>
        </section>

        <LandingProblem shell={shell} />

        <div id="storefront" className="scroll-mt-24" />
        <LandingBuiltFor shell={shell} />

        <LandingProcurement shell={shell} startHref={startHref} />

        <LandingShow
          id="org"
          title="The company, drawn as nodes."
          body="Businesses, places, warehouses, registers, and staff sit on one map. Open a node, assign a person, see which register is live. This is the setup of Harbor Pvt Ltd, running in the same chart the app uses."
          src="/preview/setup"
          label="Harbor Pvt Ltd · Operations map"
          frameHeight={1040}
        />

        <LandingControl shell={shell} />

        <section className="py-20 sm:py-28">
          <div className={shell}>
            <Reveal>
              <h2 className="mx-auto max-w-3xl text-center text-3xl font-medium tracking-tight text-balance sm:text-5xl">
                Every desk an operation was told to buy separately.
              </h2>
            </Reveal>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map((module, index) => (
                <Reveal key={module.title} delay={index * 0.03}>
                  <article className="h-full rounded-2xl border border-border bg-card p-6">
                    <h3 className="text-lg font-medium tracking-tight">{module.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{module.body}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-border py-20 sm:py-28">
          <div className={shell}>
            <Reveal>
              <h2 className="text-center text-3xl font-medium tracking-tight text-balance sm:text-5xl">
                Corporate, staff, selling, and accounts.
              </h2>
              <p className="mx-auto mt-4 max-w-2xl text-center text-muted-foreground">
                The same operational system covers the company, the people on the floor, the sale, and the books.
              </p>
            </Reveal>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {industries.map((industry, index) => (
                <Reveal key={industry.title} delay={index * 0.05}>
                  <article className="rounded-3xl border border-border p-8">
                    <p className="text-sm font-medium text-muted-foreground">{industry.n}</p>
                    <h3 className="mt-3 text-2xl font-medium tracking-tight">{industry.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">{industry.body}</p>
                  </article>
                </Reveal>
              ))}
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              <Link href="/industries" className="underline-offset-4 hover:underline">
                See industries
              </Link>
              {" · "}
              <Link href="/themes" className="underline-offset-4 hover:underline">
                Browse themes
              </Link>
              {" · "}
              <Link href="/hardware" className="underline-offset-4 hover:underline">
                Hardware
              </Link>
            </p>
          </div>
        </section>

        <section className="py-20 sm:py-28">
          <div className={shell}>
            <Reveal>
              <h2 className="text-center text-3xl font-medium tracking-tight text-balance sm:text-5xl">
                Split tools leave the day in pieces.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-center text-muted-foreground">
                A till, a shop builder, a freight sheet, a stock book, and a second set of accounts can all be replaced by the operation they were trying to describe.
              </p>
            </Reveal>
            <div className="mt-12 overflow-hidden rounded-2xl border border-border">
              <div className="grid grid-cols-[1fr_1fr] border-b border-border bg-muted/50 text-sm font-medium sm:grid-cols-[0.8fr_1.1fr_1.1fr]">
                <div className="hidden px-4 py-3 sm:block">The work</div>
                <div className="px-4 py-3">ComeraOS</div>
                <div className="px-4 py-3">Split tools</div>
              </div>
              {comparison.map((row) => (
                <div key={row.label} className="grid grid-cols-1 border-b border-border last:border-b-0 sm:grid-cols-[0.8fr_1.1fr_1.1fr]">
                  <div className="px-4 pt-4 text-sm font-medium sm:py-4">{row.label}</div>
                  <div className="px-4 py-3 text-sm leading-6 text-muted-foreground sm:py-4">{row.left}</div>
                  <div className="px-4 pb-4 text-sm leading-6 text-muted-foreground sm:py-4">{row.right}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-24 py-20 sm:py-28">
          <div className={shell}>
            <Reveal>
              <h2 className="mx-auto max-w-3xl text-center text-3xl font-medium tracking-tight text-balance sm:text-5xl">
                Three plans. One account.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-center text-muted-foreground">
                Starter runs the counter. Complete runs the whole operation. Owner is the view across every business you have. Each plan is $0 a month.
              </p>
            </Reveal>
            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {plans.map((plan, index) => (
                <Reveal key={plan.id} delay={index * 0.06}>
                  <article className="flex h-full flex-col rounded-3xl border border-border bg-card p-8">
                    <h3 className="text-2xl font-medium">{plan.name}</h3>
                    <p className="mt-3 text-3xl font-medium tracking-tight">
                      $0 <span className="text-base font-normal text-muted-foreground">/ month</span>
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">{plan.summary}</p>
                    <ul className="mt-8 flex flex-col gap-3 text-sm leading-6">
                      {plan.points.map((point) => (
                        <li key={point} className="flex gap-2">
                          <Check />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={`/signup?plan=${plan.id}`}
                      className="mt-10 inline-flex h-11 items-center justify-center rounded-full bg-foreground text-sm font-medium text-background"
                    >
                      Start {plan.name}
                    </Link>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-24 pb-20 sm:pb-28">
          <div className={`${shell} grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]`}>
            <Reveal className="min-[900px]:sticky min-[900px]:top-28 min-[900px]:self-start">
              <h2 className="text-3xl font-medium tracking-tight sm:text-5xl">Your questions, covered.</h2>
              <p className="mt-4 max-w-sm text-muted-foreground">Get started today. The live desks on this page are the product.</p>
              <Link href={startHref} className="mt-6 inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-medium text-background">
                {signedIn ? "Open desk" : "Start free"}
              </Link>
            </Reveal>
            <LandingFaq />
          </div>
        </section>

        <section className="pb-24">
          <Reveal className={shell}>
            <div className="rounded-3xl bg-foreground px-6 py-14 text-center text-background sm:px-12">
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl">Partner with ComeraOS. Run the whole operation here.</h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-background/70">
                Open a desk and keep the counter, procurement, the storefront, accounts, staff, and the company map on one account.
              </p>
              <Link href={startHref} className="mt-8 inline-flex h-11 items-center rounded-full bg-background px-5 text-sm font-medium text-foreground">
                {signedIn ? "Open desk" : "Sign up"}
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-border py-14">
        <div className={`${shell} grid gap-10 sm:grid-cols-2 lg:grid-cols-4`}>
          <div>
            <Image src="/brand/mark-sm.png" alt="ComeraOS" width={64} height={64} className="size-9 dark:invert" />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">
              Operational infrastructure for the counter, procurement, the warehouse, the storefront, accounts, and the company map.
            </p>
          </div>
          <div>
            <p className="text-sm font-medium">Product</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
              <li><a href="#product" className="hover:text-foreground">Desks</a></li>
              <li><a href="#procurement" className="hover:text-foreground">Procurement</a></li>
              <li><a href="#org" className="hover:text-foreground">Org chart</a></li>
              <li><a href="#portals" className="hover:text-foreground">Portals</a></li>
              <li><a href="#pricing" className="hover:text-foreground">Plans</a></li>
              <li><a href="#faq" className="hover:text-foreground">FAQ</a></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-medium">Company</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
              <li><Link href="/industries" className="hover:text-foreground">Industries</Link></li>
              <li><Link href="/themes" className="hover:text-foreground">Themes</Link></li>
              <li><Link href="/hardware" className="hover:text-foreground">Hardware</Link></li>
              <li><Link href="/contact" className="hover:text-foreground">Contact</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-medium">Account</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground">
              {signedIn ? (
                <li><Link href={deskHref ?? "/app"} className="hover:text-foreground">Open desk</Link></li>
              ) : (
                <>
                  <li><Link href="/signup" className="hover:text-foreground">Sign up</Link></li>
                  <li><Link href="/login" className="hover:text-foreground">Log in</Link></li>
                </>
              )}
            </ul>
          </div>
        </div>
      </footer>
    </div>
  )
}
