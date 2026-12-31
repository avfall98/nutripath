"use client"

import { useEffect } from "react"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("Root layout error:", error)
  }, [error])

  return (
    <html lang="en" className="dark bg-background">
      <body className="flex min-h-[100dvh] items-center justify-center bg-background px-6 text-foreground">
        <div className="flex w-full max-w-md flex-col items-center text-center">
          <span className="mb-6 flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-7" aria-hidden>
              <path d="M12 9v4" strokeLinecap="round" />
              <path d="M12 17h.01" strokeLinecap="round" />
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinejoin="round" />
            </svg>
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-balance">NutriTrack hit an unexpected error</h1>
          <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
            The app couldn&apos;t start this page. Try reloading — your logged meals are safe.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-8 h-9 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition-colors hover:opacity-90"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  )
}
