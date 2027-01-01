export function ThemeLivePreview({
  src,
  title,
}: {
  src: string
  title: string
}) {
  return (
    <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_180px]">
      <div className="flex h-[320px] flex-col overflow-hidden rounded-xl border bg-muted/30">
        <div className="flex items-center gap-1.5 border-b px-3 py-2">
          <span className="size-2 rounded-full bg-muted-foreground/40" />
          <span className="size-2 rounded-full bg-muted-foreground/40" />
          <span className="size-2 rounded-full bg-muted-foreground/40" />
          <span className="ml-2 truncate text-xs text-muted-foreground">{title}</span>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
          <iframe
            title={`${title} desktop preview`}
            src={src}
            tabIndex={-1}
            scrolling="no"
            className="pointer-events-none absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50 border-0"
          />
        </div>
      </div>
      <div className="hidden h-[320px] overflow-hidden rounded-[1.4rem] border bg-muted/30 md:block">
        <div className="relative h-full overflow-hidden bg-white">
          <iframe
            title={`${title} mobile preview`}
            src={src}
            tabIndex={-1}
            scrolling="no"
            className="pointer-events-none absolute left-0 top-0 h-[696px] w-[390px] origin-top-left scale-[0.46] border-0"
          />
        </div>
      </div>
    </div>
  )
}
