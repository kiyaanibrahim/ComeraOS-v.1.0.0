"use client"

import { useMemo, useState } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "cn"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { countries, popularCountries } from "@/lib/countries"

export function CountryPicker({
  id,
  value,
  onValueChange,
}: {
  id: string
  value: string
  onValueChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const popular = useMemo(
    () => popularCountries.filter((country) => country.toLowerCase().includes(needle)),
    [needle]
  )
  const all = useMemo(
    () => countries.filter((country) => country.toLowerCase().includes(needle)),
    [needle]
  )

  function choose(country: string) {
    onValueChange(country)
    setQuery("")
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
    >
      <PopoverTrigger
        id={id}
        className="flex h-9 w-full items-center justify-between rounded-lg border border-foreground/15 bg-muted px-2.5 text-left text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="truncate">{value}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </PopoverTrigger>
      <PopoverContent align="start" className="z-[80] w-[var(--anchor-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search countries" value={query} onValueChange={setQuery} />
          <CommandList>
            {popular.length === 0 && all.length === 0 ? <CommandEmpty>No country matches.</CommandEmpty> : null}
            {popular.length > 0 ? (
              <CommandGroup heading="Popular">
                {popular.map((country) => (
                  <CommandItem
                    key={`popular-${country}`}
                    value={`popular-${country}`}
                    data-checked={country === value}
                    className={cn(country === value && "text-primary")}
                    onSelect={() => choose(country)}
                  >
                    {country}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {all.length > 0 ? (
              <CommandGroup heading="All countries">
                {all.map((country) => (
                  <CommandItem
                    key={country}
                    value={country}
                    data-checked={country === value}
                    className={cn(country === value && "text-primary")}
                    onSelect={() => choose(country)}
                  >
                    {country}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
