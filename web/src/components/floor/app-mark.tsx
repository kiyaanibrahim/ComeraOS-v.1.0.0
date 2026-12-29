import {
  BoxesIcon,
  LandmarkIcon,
  MonitorIcon,
  PackageIcon,
  PieChartIcon,
  ScrollTextIcon,
  Settings2Icon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

const marks: Record<string, { icon: LucideIcon; color: string }> = {
  pos: { icon: MonitorIcon, color: "oklch(0.62 0.16 255)" },
  customers: { icon: UsersIcon, color: "oklch(0.64 0.14 155)" },
  products: { icon: PackageIcon, color: "oklch(0.62 0.16 310)" },
  inventory: { icon: BoxesIcon, color: "oklch(0.62 0.12 200)" },
  procurement: { icon: TruckIcon, color: "oklch(0.62 0.16 25)" },
  analytics: { icon: PieChartIcon, color: "oklch(0.58 0.14 280)" },
  financials: { icon: LandmarkIcon, color: "oklch(0.55 0.08 250)" },
  reporting: { icon: ScrollTextIcon, color: "oklch(0.58 0.12 145)" },
  settings: { icon: Settings2Icon, color: "oklch(0.52 0.03 250)" },
}

const appsQuads = ["oklch(0.62 0.16 255)", "oklch(0.62 0.16 310)", "oklch(0.64 0.14 155)", "oklch(0.62 0.16 25)"]

export function AppMark({ id }: { id: string }) {
  if (id === "apps") {
    return (
      <span className="grid size-11 shrink-0 grid-cols-2 gap-0.5 rounded-xl bg-foreground/10 p-1.5">
        {appsQuads.map((color) => (
          <span key={color} className="rounded-[3px]" style={{ background: color }} />
        ))}
      </span>
    )
  }
  const mark = marks[id] ?? { icon: PackageIcon, color: "oklch(0.5 0 0)" }
  const Icon = mark.icon
  return (
    <span
      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white"
      style={{ background: mark.color }}
    >
      <Icon className="size-5" />
    </span>
  )
}
