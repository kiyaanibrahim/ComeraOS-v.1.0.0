import type { SupabaseClient } from "@supabase/supabase-js"

import type { Database } from "@/lib/supabase/database.types"

type StorageClient = SupabaseClient<Database>

const PRODUCT_IMAGES = "product-images"
const EXPENSE_RECEIPTS = "expense-receipts"
const SIGNED_URL_TTL = 60 * 60
const LIST_PAGE = 1000
const REMOVE_BATCH = 1000

export async function signProductImageUrls(supabase: StorageClient, paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))]
  const urls = new Map<string, string>()
  if (unique.length === 0) return urls
  const signed = await supabase.storage.from(PRODUCT_IMAGES).createSignedUrls(unique, SIGNED_URL_TTL)
  if (signed.error) throw signed.error
  for (const row of signed.data ?? []) {
    if (row.path && row.signedUrl) urls.set(row.path, row.signedUrl)
  }
  return urls
}

export async function signProductImageUrl(supabase: StorageClient, path: string) {
  const urls = await signProductImageUrls(supabase, [path])
  return urls.get(path) ?? ""
}

export async function removeUnreferencedProductImages(
  supabase: StorageClient,
  businessId: string,
  paths: string[],
) {
  const unique = [...new Set(paths.filter(Boolean))]
  if (unique.length === 0) return
  const remaining = await supabase
    .from("product_images")
    .select("path")
    .eq("business_id", businessId)
    .in("path", unique)
  if (remaining.error) throw remaining.error
  const stillUsed = new Set((remaining.data ?? []).map((row) => row.path))
  const unused = unique.filter((path) => !stillUsed.has(path))
  await removePaths(supabase, PRODUCT_IMAGES, unused)
}

export async function removeBusinessStorage(supabase: StorageClient, businessId: string) {
  await removePrefix(supabase, PRODUCT_IMAGES, businessId)
  await removePrefix(supabase, EXPENSE_RECEIPTS, businessId)
}

export async function finishBusinessStorageWipe(supabase: StorageClient, businessId: string) {
  await removeBusinessStorage(supabase, businessId)
  const cleared = await supabase.from("business_storage_wipes").delete().eq("wiped_business_id", businessId)
  if (cleared.error) throw cleared.error
}

async function removePrefix(supabase: StorageClient, bucket: string, prefix: string) {
  const paths = await listFiles(supabase, bucket, prefix)
  await removePaths(supabase, bucket, paths)
}

async function removePaths(supabase: StorageClient, bucket: string, paths: string[]) {
  for (let index = 0; index < paths.length; index += REMOVE_BATCH) {
    const batch = paths.slice(index, index + REMOVE_BATCH)
    if (batch.length === 0) continue
    const removed = await supabase.storage.from(bucket).remove(batch)
    if (removed.error) throw removed.error
  }
}

async function listFiles(supabase: StorageClient, bucket: string, prefix: string) {
  const files: string[] = []
  const folders = [prefix]
  while (folders.length > 0) {
    const folder = folders.pop()
    if (!folder) continue
    let offset = 0
    for (;;) {
      const listed = await supabase.storage.from(bucket).list(folder, { limit: LIST_PAGE, offset })
      if (listed.error) throw listed.error
      const rows = listed.data ?? []
      for (const row of rows) {
        const path = `${folder}/${row.name}`
        if (row.id) files.push(path)
        else folders.push(path)
      }
      if (rows.length < LIST_PAGE) break
      offset += LIST_PAGE
    }
  }
  return files
}
