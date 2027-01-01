import Link from "next/link"

import { themePriceLabel, type MarketplaceTheme } from "@/lib/themes/marketplace"

const headlines: Record<string, string> = {
  market: "Products first",
  atelier: "A quieter catalog",
  counter: "Ready for pickup",
}

export function ThemePreviewCard({
  theme,
  href,
  large = false,
}: {
  theme: MarketplaceTheme
  href: string
  large?: boolean
}) {
  const background = theme.preview.background ?? "#f4f4f5"
  const foreground = theme.preview.foreground ?? "#18181b"
  const accent = theme.preview.accent ?? "#18181b"

  return (
    <Link href={href} className="group flex h-full flex-col gap-3">
      <div
        className={`flex flex-1 flex-col overflow-hidden rounded-2xl border ${large ? "h-[280px]" : "h-[248px]"}`}
        style={{ background, color: foreground }}
      >
        <div className="flex items-center justify-between px-4 py-3 text-xs" style={{ borderBottom: `1px solid ${accent}33` }}>
          <span className="font-medium">{theme.name}</span>
          <span className="opacity-70">Catalog · Cart</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <p className="text-[11px] uppercase tracking-[0.16em]" style={{ color: accent }}>
            {theme.slug === "atelier" ? "New season" : "Now open"}
          </p>
          <p className={`line-clamp-2 min-h-[3.25rem] max-w-[18rem] font-medium leading-tight ${large ? "text-3xl" : "text-2xl"}`}>
            {headlines[theme.slug] ?? "Goods from this store"}
          </p>
          <span className="inline-flex w-fit px-3 py-1.5 text-xs" style={{ background: accent, color: background }}>
            Shop the catalog
          </span>
          <div className="mt-auto grid grid-cols-3 gap-2">
            {[0, 1, 2].map((item) => (
              <div key={item} className="aspect-[4/3] rounded-md" style={{ background: `${accent}22` }} />
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium group-hover:underline">{theme.name}</p>
        <p className="text-sm text-muted-foreground">{themePriceLabel(theme)}</p>
      </div>
    </Link>
  )
}
