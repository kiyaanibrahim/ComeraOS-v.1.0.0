"use server"

import { redirect } from "next/navigation"

import { createClient } from "@/lib/supabase/server"
import { clearCart, readCart } from "@/lib/storefront/cart"

export async function placeStorefrontOrder(form: FormData) {
  const slug = String(form.get("slug") ?? "")
  const name = String(form.get("name") ?? "")
  const phone = String(form.get("phone") ?? "")
  const notes = String(form.get("notes") ?? "")
  const cart = await readCart(slug)
  const supabase = await createClient()
  const placed = await supabase.rpc("place_storefront_order", {
    p_slug: slug,
    p_lines: cart,
    p_name: name,
    p_phone: phone,
    p_notes: notes,
  })
  if (placed.error) {
    redirect(`/s/${slug}/checkout?error=${encodeURIComponent(placed.error.message)}`)
  }
  await clearCart(slug)
  const result = placed.data as { number?: string } | null
  redirect(`/s/${slug}/checkout?placed=1&number=${encodeURIComponent(result?.number ?? "")}`)
}
