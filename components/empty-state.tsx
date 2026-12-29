import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 text-center",
        compact ? "gap-2.5 px-5 py-7" : "gap-4 px-6 py-10 md:py-14",
        className,
      )}
    >
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-2xl bg-accent text-primary ring-1 ring-primary/25",
          compact ? "size-10" : "size-12",
        )}
        aria-hidden="true"
      >
        <Icon className={compact ? "size-[18px]" : "size-5"} />
      </span>
      <div className="flex max-w-sm flex-col items-center gap-1.5">
        <h3
          className={cn(
            "font-display font-semibold tracking-tight text-balance text-foreground",
            compact ? "text-base" : "text-xl",
          )}
        >
          {title}
        </h3>
        {description ? <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{description}</p> : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  )
}
