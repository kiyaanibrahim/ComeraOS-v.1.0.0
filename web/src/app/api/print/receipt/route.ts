import { spawn } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { NextResponse } from "next/server"

import {
  parseThermalOptions,
  receiptPlainText,
  thermalPrinterName,
  type ReceiptDocument,
  type ReceiptLine,
  type ReceiptTender,
} from "@/lib/print/receipt"

const script = `
param(
  [Parameter(Mandatory = $true)][string]$Path,
  [Parameter(Mandatory = $true)][string]$Printer
)
$ErrorActionPreference = "Stop"
if (-not (Get-Printer -Name $Printer -ErrorAction SilentlyContinue)) {
  throw "Printer not found: $Printer"
}
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class ComeraRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DocInfo {
    [MarshalAs(UnmanagedType.LPWStr)] public string Name;
    [MarshalAs(UnmanagedType.LPWStr)] public string Output;
    [MarshalAs(UnmanagedType.LPWStr)] public string DataType;
  }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool StartDocPrinter(IntPtr handle, int level, [In] DocInfo info);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr handle, IntPtr bytes, int count, out int written);
  public static void Send(string printer, byte[] payload) {
    IntPtr handle;
    if (!OpenPrinter(printer, out handle, IntPtr.Zero)) throw new System.ComponentModel.Win32Exception();
    try {
      DocInfo info = new DocInfo();
      info.Name = "Comera receipt";
      info.DataType = "RAW";
      if (!StartDocPrinter(handle, 1, info)) throw new System.ComponentModel.Win32Exception();
      try {
        if (!StartPagePrinter(handle)) throw new System.ComponentModel.Win32Exception();
        IntPtr ptr = Marshal.AllocCoTaskMem(payload.Length);
        try {
          Marshal.Copy(payload, 0, ptr, payload.Length);
          int written;
          if (!WritePrinter(handle, ptr, payload.Length, out written)) throw new System.ComponentModel.Win32Exception();
        } finally {
          Marshal.FreeCoTaskMem(ptr);
        }
        EndPagePrinter(handle);
      } finally {
        EndDocPrinter(handle);
      }
    } finally {
      ClosePrinter(handle);
    }
  }
}
"@
$bytes = [System.IO.File]::ReadAllBytes($Path)
[ComeraRawPrinter]::Send($Printer, $bytes)
`

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

function amount(value: unknown) {
  const number = typeof value === "number" ? value : Number(value)
  return Number.isFinite(number) ? number : 0
}

function readTenders(value: unknown): ReceiptTender[] {
  if (!Array.isArray(value)) return []
  const tenders: ReceiptTender[] = []
  for (const entry of value.slice(0, 8)) {
    if (!entry || typeof entry !== "object") continue
    const row = entry as Record<string, unknown>
    const method = text(row.method, 40)
    if (!method) continue
    tenders.push({
      method,
      amount: amount(row.amount),
      tendered: row.tendered === null || row.tendered === undefined ? null : amount(row.tendered),
    })
  }
  return tenders
}

function readReceipt(value: unknown): ReceiptDocument | null {
  if (!value || typeof value !== "object") return null
  const source = value as Record<string, unknown>
  const lines = Array.isArray(source.lines) ? source.lines.slice(0, 40) : []
  const parsed: ReceiptLine[] = []
  for (const line of lines) {
    if (!line || typeof line !== "object") continue
    const row = line as Record<string, unknown>
    const name = text(row.name, 120)
    if (!name) continue
    parsed.push({
      name,
      code: text(row.code, 40),
      quantity: amount(row.quantity),
      unitPrice: amount(row.unitPrice),
      amount: amount(row.amount),
    })
  }
  return {
    businessName: text(source.businessName, 80) || "Receipt",
    address: text(source.address, 160),
    cashier: text(source.cashier, 80),
    register: text(source.register, 80),
    customer: text(source.customer, 80),
    customerPhone: text(source.customerPhone, 40),
    customerAddress: text(source.customerAddress, 160),
    billNumber: text(source.billNumber, 40),
    soldAt: text(source.soldAt, 40) || new Date().toISOString(),
    currency: text(source.currency, 8) || "MVR",
    timeZone: text(source.timeZone, 64) || undefined,
    lines: parsed,
    subtotal: amount(source.subtotal),
    discount: amount(source.discount),
    tax: amount(source.tax),
    taxRate: amount(source.taxRate),
    total: amount(source.total),
    payment: text(source.payment, 40),
    tenders: readTenders(source.tenders),
    tendered: source.tendered === null || source.tendered === undefined ? null : amount(source.tendered),
    change: source.change === null || source.change === undefined ? null : amount(source.change),
    options: parseThermalOptions(
      source.options && typeof source.options === "object" ? (source.options as never) : null,
    ),
  }
}

function escPos(slip: string) {
  const parts: Buffer[] = [Buffer.from([0x1b, 0x40]), Buffer.from([0x1b, 0x61, 0x00]), Buffer.from([0x1b, 0x4d, 0x00])]
  for (const line of slip.split("\n")) {
    const text = line.trim()
    const emphasize = text.startsWith("Total (") || text.startsWith("Outstanding")
    if (emphasize) parts.push(Buffer.from([0x1b, 0x45, 0x01]))
    parts.push(Buffer.from(`${line}\r\n`, "ascii"))
    if (emphasize) parts.push(Buffer.from([0x1b, 0x45, 0x00]))
  }
  parts.push(Buffer.from([0x0a, 0x0a, 0x0a]), Buffer.from([0x1d, 0x56, 0x42, 0x00]))
  return Buffer.concat(parts)
}

function runPrinter(file: string, scriptFile: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptFile, file, thermalPrinterName],
      { windowsHide: true },
    )
    let stderr = ""
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk)
    })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(stderr.trim() || "The printer did not accept the receipt."))
    })
  })
}

export async function POST(request: Request) {
  if (process.platform !== "win32") {
    return NextResponse.json({ error: "Direct printing is available on this Windows register." }, { status: 400 })
  }
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: "The receipt could not be read." }, { status: 400 })
  }
  const source = payload && typeof payload === "object" ? (payload as { receipt?: unknown }).receipt : null
  const receipt = readReceipt(source)
  if (!receipt) return NextResponse.json({ error: "The receipt could not be read." }, { status: 400 })

  const folder = await mkdtemp(join(tmpdir(), "comera-receipt-"))
  const slipFile = join(folder, "receipt.bin")
  const scriptFile = join(folder, "print.ps1")
  try {
    await writeFile(slipFile, escPos(receiptPlainText(receipt)))
    await writeFile(scriptFile, script, "utf8")
    await runPrinter(slipFile, scriptFile)
  } catch (error) {
    const message = error instanceof Error ? error.message : "The printer did not accept the receipt."
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 500 })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
  return NextResponse.json({ ok: true, printer: thermalPrinterName })
}
