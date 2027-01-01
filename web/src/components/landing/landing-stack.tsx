"use client"

import Image from "next/image"

const stack = [
  { src: "/stack/nextjs.svg", alt: "Next.js", width: 180, height: 40 },
  { src: "/stack/react.svg", alt: "React", width: 160, height: 40 },
  { src: "/stack/typescript.svg", alt: "TypeScript", width: 190, height: 40 },
  { src: "/stack/supabase.svg", alt: "Supabase", width: 180, height: 40 },
  { src: "/stack/tailwind.svg", alt: "Tailwind CSS", width: 190, height: 40 },
  { src: "/stack/vercel.svg", alt: "Vercel", width: 160, height: 40 },
]

export function LandingStack() {
  const loop = [...stack, ...stack]
  return (
    <div className="landing-marquee">
      <div className="landing-marquee-track items-center px-5">
        {loop.map((item, index) => (
          <div key={`${item.alt}-${index}`} className="flex h-12 items-center rounded-full border border-border bg-card px-5 text-foreground">
            <Image src={item.src} alt={item.alt} width={item.width} height={item.height} unoptimized className="h-7 w-auto dark:invert" />
          </div>
        ))}
      </div>
    </div>
  )
}
