import { NextResponse } from "next/server"

import { writeStorePassword } from "@/lib/storefront/cart"
import { storefrontRedirect } from "@/lib/storefront/redirect"

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const form = await request.formData()
  await writeStorePassword(slug, String(form.get("password") ?? ""))
  return NextResponse.redirect(storefrontRedirect(request, `/s/${slug}`), 303)
}
