import { redirect } from "next/navigation"

import { previewSlug } from "@/lib/preview/fixtures"

export default function PreviewIndex() {
  redirect(`/preview/${previewSlug}`)
}
