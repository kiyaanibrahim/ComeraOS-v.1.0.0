"use client"

import { useEffect, useRef, type KeyboardEvent } from "react"

type Coded = { sku?: string | null; barcode?: string | null }

export function scanCode(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase()
}

export function matchesCode(item: Coded, code: string) {
  const needle = scanCode(code)
  return needle !== "" && (scanCode(item.barcode) === needle || scanCode(item.sku) === needle)
}

export function findByCode<T extends Coded>(items: readonly T[], code: string) {
  const needle = scanCode(code)
  if (!needle) return undefined
  return items.find((item) => scanCode(item.barcode) === needle) ?? items.find((item) => scanCode(item.sku) === needle)
}

export function includesCode(item: Coded, query: string) {
  const needle = scanCode(query)
  return scanCode(item.sku).includes(needle) || scanCode(item.barcode).includes(needle)
}

export function stopScanSubmit(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return
  event.preventDefault()
  event.currentTarget.select()
}

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
}

export function overlayOpen(selector = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') {
  return [...document.querySelectorAll<HTMLElement>(selector)].some((element) => element.getClientRects().length > 0)
}

/** Catches a scanner's fast keystrokes when focus is not in a text field. */
export function useScanner(enabled: boolean, onScan: (code: string) => void) {
  const handler = useRef(onScan)
  useEffect(() => {
    handler.current = onScan
  })

  useEffect(() => {
    if (!enabled) return
    let buffer = ""
    let last = 0
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target) || overlayOpen()) {
        buffer = ""
        return
      }
      const now = performance.now()
      if (now - last > 80) buffer = ""
      last = now
      if (event.key === "Enter") {
        const code = buffer.trim()
        buffer = ""
        if (code.length < 3) return
        event.preventDefault()
        event.stopPropagation()
        handler.current(code)
        return
      }
      if (event.key.length === 1) buffer += event.key
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [enabled])
}
