"use client"

import * as React from "react"

import type { Business } from "@/lib/businesses"
import type { BusinessRecord } from "@/lib/flow/use-business"
import type { BusinessShellData, ShellProfile, ShellShortcut } from "@/lib/shell-data"

type ShellDataValue = {
  profile: ShellProfile | null
  businesses: Business[]
  business: BusinessShellData | null
}

const ShellDataContext = React.createContext<ShellDataValue>({
  profile: null,
  businesses: [],
  business: null,
})

const noShortcuts: ShellShortcut[] = []
const missingShortcuts = {
  businessId: null,
  shortcuts: noShortcuts,
  customized: false,
}

export function ShellDataProvider({
  profile,
  businesses,
  business = null,
  children,
}: {
  profile: ShellProfile | null
  businesses: Business[]
  business?: BusinessShellData | null
  children: React.ReactNode
}) {
  const parent = React.useContext(ShellDataContext)
  const value = React.useMemo<ShellDataValue>(
    () => ({
      profile: profile ?? parent.profile,
      businesses: businesses.length ? businesses : parent.businesses,
      business: business ?? parent.business,
    }),
    [business, businesses, parent.business, parent.businesses, parent.profile, profile],
  )
  return <ShellDataContext.Provider value={value}>{children}</ShellDataContext.Provider>
}

export function useShellData() {
  return React.useContext(ShellDataContext)
}

export function useShellBusiness(key: string | null): BusinessRecord | null {
  const { business } = useShellData()
  if (!key || !business) return null
  if (business.record.slug === key || business.record.id === key) return business.record
  return null
}

export function useShellShortcuts(businessKey: string | null): {
  businessId: string | null
  shortcuts: ShellShortcut[]
  customized: boolean
} {
  const { business } = useShellData()
  return React.useMemo(() => {
    if (!businessKey || !business) return missingShortcuts
    if (business.record.slug !== businessKey && business.record.id !== businessKey) {
      return missingShortcuts
    }
    return {
      businessId: business.record.id,
      shortcuts: business.shortcuts,
      customized: business.shortcutsCustomized,
    }
  }, [business, businessKey])
}
