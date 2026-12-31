"use client"

import { useEffect } from "react"
import Link from "next/link"
import { RotateCcw, TriangleAlert } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("Route error:", error)
  }, [error])

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col items-center justify-center px-4 py-24 md:px-8">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <span className="mb-6 flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <TriangleAlert className="size-7" aria-hidden />
        </span>
        <h1 className="text-2xl font-extrabold tracking-[-0.6px] text-balance">Something went wrong</h1>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
          We couldn&apos;t load this page. It&apos;s usually temporary — try again, and if it keeps happening,
          head back to your day.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" onClick={() => reset()} className="gap-2 px-4 font-bold">
            <RotateCcw className="size-4" aria-hidden />
            Try again
          </Button>
          <Link href="/" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4 font-bold")}>
            Back to today
          </Link>
        </div>
        {error.digest ? <p className="mt-6 text-xs text-faint">Reference: {error.digest}</p> : null}
      </div>
    </main>
  )
}
