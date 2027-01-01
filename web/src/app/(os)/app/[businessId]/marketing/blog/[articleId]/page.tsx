import { Suspense } from "react"

import { MarketingArticleEditor } from "@/components/marketing/blog"
import { PageSkeleton } from "@/components/ui/skeleton"

export default function Page({ params }: { params: Promise<{ businessId: string; articleId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Screen params={params} />
    </Suspense>
  )
}

async function Screen({ params }: { params: Promise<{ businessId: string; articleId: string }> }) {
  const { businessId, articleId } = await params
  return <MarketingArticleEditor businessKey={businessId} articleId={articleId} />
}
