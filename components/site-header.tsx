export function SiteHeader() {
  return (
    <>
      <a
        href="#workbench"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:border focus:border-foreground focus:bg-accent focus:px-3 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-[0.14em] focus:text-accent-foreground"
      >
        Skip to tools
      </a>
      <header className="sticky top-0 z-40 border-b border-foreground/15 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className="mx-auto flex h-14 w-full max-w-[1360px] items-center justify-between px-4 sm:px-6 lg:px-10">
          <a href="#top" className="group flex items-center gap-2.5" aria-label="UTILITIES, back to top">
            <span
              aria-hidden="true"
              className="size-3 bg-accent ring-1 ring-foreground transition-transform duration-200 group-hover:rotate-45"
            />
            <span className="text-[17px] font-black uppercase leading-none tracking-[-0.04em] text-foreground">
              Utilities
            </span>
            <span className="hidden border border-foreground/25 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground sm:inline-block">
              Toolkit
            </span>
          </a>

          <div className="hidden items-center gap-2 md:flex">
            <span aria-hidden="true" className="size-1.5 animate-blink-square bg-status-strong" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Temp vault · 30 min TTL
            </span>
          </div>
        </div>
      </header>
    </>
  )
}
