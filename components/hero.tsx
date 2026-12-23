export function Hero() {
  return (
    <section id="top" className="mx-auto w-full max-w-[1360px] px-4 pb-8 pt-8 sm:px-6 md:pb-10 md:pt-12 lg:px-10">
      <div className="flex items-center justify-between gap-4 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground sm:text-[11px]">
        <span>Toolkit № 01 — five hand tools</span>
        <span className="hidden sm:inline">No account · no history</span>
      </div>

      <h1 className="mt-4 flex items-end gap-3 font-sans text-[clamp(2.6rem,12.2vw,10.5rem)] font-black uppercase leading-[0.82] tracking-[-0.055em] text-foreground sm:gap-4 md:mt-6">
        <span>Utilities</span>
        <span aria-hidden="true" className="mb-[0.11em] inline-block size-[0.13em] shrink-0 bg-accent" />
      </h1>

      <div className="mt-6 grid gap-4 border-t border-foreground/15 pt-5 md:mt-8 md:grid-cols-12 md:gap-8">
        <p className="text-balance text-xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-2xl md:col-span-5">
          Small jobs, done properly.
        </p>
        <p className="max-w-xl text-pretty text-[15px] leading-relaxed text-muted-foreground md:col-span-6 md:col-start-7">
          QR codes with site icons, password minting and grading, DOCX and TXT to PDF, object cutouts, and
          video to GIF — five sharp utilities on one bench. Every upload lands in temporary storage and
          expires after 30 minutes.
        </p>
      </div>

      <div aria-hidden="true" className="bg-ruler mt-7 h-2 w-full opacity-20 md:mt-9" />
    </section>
  )
}
