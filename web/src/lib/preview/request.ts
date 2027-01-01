import { headers } from "next/headers"

export async function isPreviewRequest() {
  const store = await headers()
  return store.get("x-comera-preview") === "1"
}

export async function previewDeskRoot() {
  return (await isPreviewRequest()) ? "/preview" : "/app"
}
