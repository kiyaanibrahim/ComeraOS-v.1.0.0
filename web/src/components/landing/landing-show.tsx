import type { ReactNode } from "react"

import { ProductWindow } from "@/components/landing/product-window"

export function LandingShow({
  id,
  title,
  body,
  path,
  src,
  label,
  frameHeight,
  interactive = true,
  children,
}: {
  id?: string
  title: string
  body: string
  path?: string
  src?: string
  label?: string
  frameHeight?: number
  interactive?: boolean
  children?: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24 py-20">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col items-center px-6 text-center min-[900px]:px-10 min-[1200px]:px-16">
        <h2 className="mb-5 max-w-[560px] text-[24px] leading-[1.35] tracking-[-0.02em] min-[900px]:text-[28px]">{title}</h2>
        <p className="max-w-[640px] text-[15px] leading-[1.6] text-muted-foreground min-[900px]:text-[16px]">{body}</p>
      </div>
      {children ? <div className="mx-auto mt-10 w-full max-w-[1400px] px-6 min-[900px]:px-10 min-[1200px]:px-16">{children}</div> : null}
      <div className="mx-auto mt-10 w-full max-w-[1400px] px-6 min-[900px]:px-10 min-[1200px]:px-16">
        <div className="relative flex items-center justify-center overflow-hidden rounded-[20px] bg-muted px-3 py-6 min-[900px]:px-10 min-[900px]:py-12">
          <div className="w-full">
            <ProductWindow path={path} src={src} label={label} frameHeight={frameHeight} interactive={interactive} />
          </div>
        </div>
      </div>
    </section>
  )
}
