import { PublicStore } from "@/lib/storefront/page"

export default async function StoreCatalog({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ preview?: string }>
}) {
  const { slug } = await params
  const query = await searchParams
  return <PublicStore slug={slug} template="catalog" path="/catalog" preview={query.preview === "1"} />
}
