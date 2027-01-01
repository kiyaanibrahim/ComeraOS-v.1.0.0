import { notFound } from "next/navigation"

import { money } from "@/lib/flow/format"
import { readCart } from "@/lib/storefront/cart"
import { loadStorefront } from "@/lib/storefront/load"
import { placeStorefrontOrder } from "@/lib/storefront/checkout"

export default async function StoreCheckout({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ error?: string; placed?: string; number?: string }>
}) {
  const { slug } = await params
  const query = await searchParams
  const payload = await loadStorefront(slug)
  if (!payload || payload.locked) notFound()
  const cart = await readCart(slug)
  const lines = cart
    .map((line) => {
      const product = payload.products.find((item) => item.id === line.product_id)
      if (!product) return null
      return { ...line, product, total: product.price * line.quantity }
    })
    .filter(Boolean)
  const total = lines.reduce((sum, line) => sum + (line?.total ?? 0), 0)

  if (query.placed) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 px-4">
        <h1 className="text-2xl font-medium">Order placed</h1>
        <p>Thanks. The store has order {query.number} and will follow up by phone.</p>
        <a href={`/s/${slug}`}>Back to the store</a>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-medium">Checkout</h1>
      <p className="text-sm text-muted-foreground">Place an order with {payload.store.title}. Payment is arranged with the store.</p>
      {query.error ? <p className="text-sm text-destructive">{query.error}</p> : null}
      <ul className="grid gap-2 text-sm">
        {lines.map((line) =>
          line ? (
            <li key={line.product_id} className="flex justify-between gap-3">
              <span>
                {line.product.title} × {line.quantity}
              </span>
              <span>{money(line.total, payload.store.currency)}</span>
            </li>
          ) : null,
        )}
      </ul>
      <p className="font-medium">Total {money(total, payload.store.currency)}</p>
      <form action={placeStorefrontOrder} className="grid gap-3">
        <input type="hidden" name="slug" value={slug} />
        <input name="name" required placeholder="Name" className="rounded-lg border px-3 py-2" />
        <input name="phone" required placeholder="Phone" className="rounded-lg border px-3 py-2" />
        <textarea name="notes" placeholder="Notes" className="rounded-lg border px-3 py-2" />
        <button type="submit" className="rounded-lg bg-foreground px-3 py-2 text-background" disabled={lines.length === 0}>
          Place order
        </button>
      </form>
    </main>
  )
}
