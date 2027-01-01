"use client"

import * as React from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import { BadgeCheckIcon, BellIcon, LogOutIcon, SunIcon } from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useThemeTransition } from "@/hooks/use-theme-transition"
import { profileUpdatedEvent } from "@/lib/profile"
import { createClient } from "@/lib/supabase/client"

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
}

export function LandingAccount({ className, tabIndex }: { className?: string; tabIndex?: number }) {
  const { resolvedTheme } = useTheme()
  const toggleTheme = useThemeTransition()
  const themeButtonRef = React.useRef<HTMLButtonElement>(null)
  const [user, setUser] = React.useState({ name: "Account", email: "" })
  const [ready, setReady] = React.useState(false)

  function changeTheme(theme: "light" | "dark") {
    if (theme === resolvedTheme) return
    const rect = themeButtonRef.current?.getBoundingClientRect()
    void toggleTheme(
      rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth - 48, y: 40 },
      theme,
    )
  }

  React.useEffect(() => {
    const supabase = createClient()
    let active = true
    async function load() {
      const { data } = await supabase.auth.getUser()
      const current = data.user
      if (!current || !active) {
        if (active) setReady(true)
        return
      }
      const { data: profile } = await supabase
        .from("profiles_directory")
        .select("display_name, email")
        .eq("id", current.id)
        .maybeSingle()
      if (!active) return
      const email = profile?.email || current.email || ""
      setUser({ name: profile?.display_name?.trim() || email || "Account", email })
      setReady(true)
    }
    void load()
    const refresh = () => void load()
    window.addEventListener(profileUpdatedEvent, refresh)
    return () => {
      active = false
      window.removeEventListener(profileUpdatedEvent, refresh)
    }
  }, [])

  async function signOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.assign("/")
  }

  const fallback = initials(user.name) || "A"

  if (!ready) {
    return <Skeleton className="size-8 rounded-full" />
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            ref={themeButtonRef}
            type="button"
            className={className}
            aria-label={user.name}
            tabIndex={tabIndex}
          />
        }
      >
        <Avatar className="size-8">
          <AvatarFallback className="bg-white text-xs text-neutral-950">{fallback}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="p-0 font-normal">
            <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
              <Avatar className="size-8">
                <AvatarFallback>{fallback}</AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </div>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/app/account" />}>
            <BadgeCheckIcon />
            Account
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/app/account/settings?section=preferences" />}>
            <BellIcon />
            Notifications
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <SunIcon />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onClick={() => changeTheme("light")}>Light</DropdownMenuItem>
              <DropdownMenuItem onClick={() => changeTheme("dark")}>Dark</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}>
          <LogOutIcon />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
