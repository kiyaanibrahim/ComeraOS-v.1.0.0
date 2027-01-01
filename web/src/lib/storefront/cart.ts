import { cookies } from "next/headers"

import type { CartLine } from "@/lib/constella/types"

function cartCookie(slug: string) {
  return `sf_cart_${slug}`
}

function passwordCookie(slug: string) {
  return `sf_pw_${slug}`
}

export async function readCart(slug: string): Promise<CartLine[]> {
  const store = await cookies()
  const raw = store.get(cartCookie(slug))?.value
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as CartLine[]
    return Array.isArray(parsed) ? parsed.filter((line) => line.product_id && line.quantity > 0) : []
  } catch {
    return []
  }
}

export async function writeCart(slug: string, lines: CartLine[]) {
  const store = await cookies()
  store.set(cartCookie(slug), JSON.stringify(lines), { path: `/s/${slug}`, sameSite: "lax", httpOnly: true })
}

export async function addCartLine(slug: string, productId: string, quantity: number) {
  const lines = await readCart(slug)
  const existing = lines.find((line) => line.product_id === productId)
  if (existing) existing.quantity += quantity
  else lines.push({ product_id: productId, quantity })
  await writeCart(slug, lines)
}

export async function clearCart(slug: string) {
  await writeCart(slug, [])
}

export async function readStorePassword(slug: string) {
  const store = await cookies()
  return store.get(passwordCookie(slug))?.value ?? ""
}

export async function writeStorePassword(slug: string, password: string) {
  const store = await cookies()
  store.set(passwordCookie(slug), password, { path: `/s/${slug}`, sameSite: "lax", httpOnly: true })
}
