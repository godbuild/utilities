export function SiteFooter() {
  return (
    <footer className="border-t border-foreground/15">
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-2 px-4 py-6 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2 bg-accent" />
          Utilities — temporary workbench
        </span>
        <span>Files expire after 30 minutes · No accounts · No history</span>
      </div>
    </footer>
  )
}
