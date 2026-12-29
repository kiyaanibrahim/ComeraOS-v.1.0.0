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
import { findByCode, includesCode } from "@/lib/scan"

export type InventoryProductChoice = {
  id: string
  name: string
  sku?: string | null
  barcode?: string | null
}

export function InventoryProductPicker({
  id,
  value,
  products,
  onValueChange,
  placeholder = "Product",
  className,
}: {
  id?: string
  value: string
  products: InventoryProductChoice[]
  onValueChange: (value: string) => void
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const selected = products.find((product) => product.id === value)
  const needle = query.trim().toLowerCase()
  const matches = useMemo(
    () =>
      products.filter((product) => {
        if (!needle) return true
        return product.name.toLowerCase().includes(needle) || includesCode(product, needle)
      }),
    [needle, products],
  )

  function choose(productId: string) {
    onValueChange(productId)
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
        className={cn(
          "flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-left text-sm outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50",
          !selected && "text-muted-foreground",
          className,
        )}
      >
        <span className="truncate">{selected?.name ?? placeholder}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </PopoverTrigger>
      <PopoverContent align="start" className="z-[80] w-[var(--anchor-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search name, SKU, or barcode"
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return
              const exact = findByCode(products, query)
              if (!exact) return
              event.preventDefault()
              event.stopPropagation()
              choose(exact.id)
            }}
          />
          <CommandList>
            {matches.length === 0 ? <CommandEmpty>No product matches.</CommandEmpty> : null}
            {matches.length > 0 ? (
              <CommandGroup>
                {matches.map((product) => (
                  <CommandItem
                    key={product.id}
                    value={product.id}
                    data-checked={product.id === value}
                    onSelect={() => choose(product.id)}
                  >
                    <span className="min-w-0 flex-1 truncate">{product.name}</span>
                    {product.sku ? <span className="text-xs text-muted-foreground">{product.sku}</span> : null}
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
