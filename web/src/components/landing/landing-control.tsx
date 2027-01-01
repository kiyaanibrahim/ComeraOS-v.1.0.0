import { Reveal } from "@/components/landing/landing-motion"

const steps = [
  {
    title: "Each role opens its own desk",
    body: "Owner, admin, manager, and staff see the work their role can do. The shopper uses the storefront. Platform admin covers the account.",
  },
  {
    title: "The shipment stays on the procurement desk",
    body: "Supplier, forwarder, freight, customs, carrier, and tracking stay with the people who buy and receive. There is no separate portal for that work.",
  },
  {
    title: "The books stay with the business that sold it",
    body: "Tickets, stock, and accounts belong to the open business. The owner view and the company map sit above that list.",
  },
]

export function LandingControl({ shell }: { shell: string }) {
  return (
    <section id="portals" className="scroll-mt-24 py-20 min-[900px]:py-28">
      <div className={shell}>
        <Reveal>
          <p className="text-center text-[13px] font-medium text-muted-foreground">You stay in control</p>
          <h2 className="mx-auto mt-3 max-w-3xl text-center text-[24px] leading-[1.35] tracking-[-0.02em] min-[900px]:text-[28px]">
            Each desk opens for the role that runs it.
          </h2>
        </Reveal>
        <div className="mt-12 grid gap-4 min-[900px]:grid-cols-3">
          {steps.map((step, index) => (
            <Reveal key={step.title} delay={index * 0.05}>
              <article className="h-full rounded-[20px] bg-muted px-6 py-8">
                <p className="text-[13px] font-medium text-muted-foreground">0{index + 1}</p>
                <h3 className="mt-3 text-[18px] font-medium tracking-tight">{step.title}</h3>
                <p className="mt-3 text-[15px] leading-[1.6] text-muted-foreground">{step.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
