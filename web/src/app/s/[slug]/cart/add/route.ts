import { NextResponse } from "next/server"

import { addCartLine } from "@/lib/storefront/cart"
import { storefrontRedirect } from "@/lib/storefront/redirect"

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const form = await request.formData()
  const productId = String(form.get("product_id") ?? "")
  const quantity = Math.max(1, Number(form.get("quantity") ?? 1) || 1)
  if (productId) await addCartLine(slug, productId, quantity)
  return NextResponse.redirect(storefrontRedirect(request, `/s/${slug}/cart`), 303)
}
