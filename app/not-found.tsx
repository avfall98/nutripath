import Link from "next/link"
import { Compass } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col items-center justify-center px-4 py-24 md:px-8">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <span className="mb-6 flex size-14 items-center justify-center rounded-2xl bg-card text-primary">
          <Compass className="size-7" aria-hidden />
        </span>
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint">404</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.6px] text-balance">We couldn&apos;t find that page</h1>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
          The link may be outdated, or the item may have been removed. Your day is still right where you left it.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className={cn(buttonVariants({ variant: "default", size: "lg" }), "px-4 font-bold")}>
            Back to today
          </Link>
          <Link href="/foods" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4 font-bold")}>
            Browse foods
          </Link>
        </div>
      </div>
    </main>
  )
}
