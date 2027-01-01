"use client"

import dynamic from "next/dynamic"

const pulse = <div className="h-[28rem] animate-pulse rounded-2xl border border-border bg-muted/40" />

export const LandingTabs = dynamic(() => import("@/components/landing/landing-tabs").then((mod) => mod.LandingTabs), {
  ssr: false,
  loading: () => pulse,
})

export const LandingProblem = dynamic(() => import("@/components/landing/landing-problem").then((mod) => mod.LandingProblem), {
  loading: () => <div className="h-[32rem] animate-pulse rounded-2xl bg-muted/40" />,
})

export const LandingBuiltFor = dynamic(() => import("@/components/landing/landing-built-for").then((mod) => mod.LandingBuiltFor), {
  loading: () => <div className="min-h-[70vh]" />,
})

export const LandingHeroMac = dynamic(() => import("@/components/landing/landing-hero-mac").then((mod) => mod.LandingHeroMac), {
  ssr: false,
  loading: () => <div className="h-[150vh] animate-pulse bg-muted/20" />,
})

export const LandingProcurement = dynamic(() => import("@/components/landing/landing-procurement").then((mod) => mod.LandingProcurement), {
  loading: () => pulse,
})

export const LandingFaq = dynamic(() => import("@/components/landing/landing-faq").then((mod) => mod.LandingFaq), {
  loading: () => <div className="h-64 animate-pulse rounded-2xl bg-muted/40" />,
})

export const LandingStack = dynamic(() => import("@/components/landing/landing-stack").then((mod) => mod.LandingStack), {
  loading: () => <div className="h-16 animate-pulse rounded-2xl bg-muted/40" />,
})

export const LandingJourney = dynamic(() => import("@/components/landing/landing-journey").then((mod) => mod.LandingJourney), {
  loading: () => <div className="h-40 animate-pulse rounded-2xl bg-muted/40" />,
})
