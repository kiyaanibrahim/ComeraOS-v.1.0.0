import { createClient } from "@/lib/supabase/server"
import { harborTheme } from "@/lib/constella/themes"
import type { StorefrontPayload, StorefrontProduct } from "@/lib/constella/types"
import { readStorePassword } from "@/lib/storefront/cart"

function asProducts(value: unknown): StorefrontProduct[] {
  if (!Array.isArray(value)) return []
  return value.map((item) => {
    const row = item as Record<string, unknown>
    return {
      id: String(row.id ?? ""),
      title: String(row.title ?? ""),
      handle: String(row.handle ?? ""),
      sku: String(row.sku ?? ""),
      description: String(row.description ?? ""),
      price: Number(row.price ?? 0),
      available: Boolean(row.available),
      images: Array.isArray(row.images) ? row.images.map(String) : [],
      url: "",
    }
  })
}

export async function loadStorefront(slug: string, preview = false) {
  const supabase = await createClient()
  const password = await readStorePassword(slug)
  const loaded = await supabase.rpc("storefront_load", {
    p_slug: slug,
    p_password: password || undefined,
    p_preview: preview,
  })
  if (loaded.error || !loaded.data) return null
  const payload = loaded.data as unknown as StorefrontPayload
  if (!payload.theme?.files || Object.keys(payload.theme.files).length === 0) {
    payload.theme = {
      id: payload.theme?.id ?? null,
      name: payload.theme?.name ?? harborTheme.name,
      files: harborTheme.files,
      settings: harborTheme.files["config/settings_data.json"]
        ? JSON.parse(harborTheme.files["config/settings_data.json"])
        : {},
    }
  }
  payload.products = asProducts(payload.products)
  return payload
}

export async function signStorefrontImages(payload: StorefrontPayload) {
  const supabase = await createClient()
  const paths = [...new Set((payload.products ?? []).flatMap((product) => product.images ?? []))]
  const urls = new Map<string, string>()
  if (paths.length === 0) return urls
  const signed = await supabase.storage.from("product-images").createSignedUrls(paths, 60 * 60)
  for (const row of signed.data ?? []) {
    if (row.path && row.signedUrl) urls.set(row.path, row.signedUrl)
  }
  return urls
}
