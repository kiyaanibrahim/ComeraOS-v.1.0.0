import { Suspense } from "react"
import { connection } from "next/server"

export const instant = false

export default function StorefrontLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <DynamicStorefront>{children}</DynamicStorefront>
    </Suspense>
  )
}

async function DynamicStorefront({ children }: { children: React.ReactNode }) {
  await connection()
  return <div className="min-h-dvh">{children}</div>
}
