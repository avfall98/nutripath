"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Apple, CalendarDays, CalendarRange, LogOut, Salad, Soup, UserRound } from "lucide-react"
import { signOutAction } from "@/app/actions/auth"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const links = [
  { href: "/", label: "Today", icon: CalendarDays },
  { href: "/stats", label: "Stats", icon: CalendarRange },
  { href: "/foods", label: "Foods", icon: Apple },
  { href: "/meals", label: "Meals", icon: Soup },
  { href: "/profile", label: "Profile", icon: UserRound },
]

const primaryLinks = links.slice(0, 4)

function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href)
}

export type NavUser = {
  name?: string | null
  email?: string | null
  image?: string | null
}

function initials(user: NavUser) {
  const base = user.name || user.email || "?"
  return base.trim().charAt(0).toUpperCase()
}

function Brand() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="NutriTrack home">
      <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Salad className="size-5" strokeWidth={2.25} aria-hidden="true" />
      </span>
      <span className="font-display text-[22px] font-semibold leading-none tracking-tight text-foreground">
        NutriTrack
      </span>
    </Link>
  )
}

function UserMenu({ user }: { user: NavUser }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-full outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Account menu"
      >
        <Avatar className="size-9 ring-1 ring-border">
          {user.image ? <AvatarImage src={user.image || "/placeholder.svg"} alt="" /> : null}
          <AvatarFallback className="bg-secondary text-xs font-bold text-foreground">
            {initials(user)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            {user.name ? <span className="truncate font-bold">{user.name}</span> : null}
            {user.email ? (
              <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
            ) : null}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          render={
            <Link href="/profile">
              <UserRound className="size-4" aria-hidden="true" />
              Profile &amp; goals
            </Link>
          }
        />
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          render={
            <Link href="/stats">
              <CalendarRange className="size-4" aria-hidden="true" />
              Nutrition stats
            </Link>
          }
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onClick={() => {
            void signOutAction()
          }}
        >
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppNav({ user }: { user: NavUser | null }) {
  const pathname = usePathname()

  // No chrome on the sign-in screen (or when signed out).
  if (pathname === "/signin" || !user) return null

  // The meal builder has its own sticky Cancel / Save bar on mobile.
  const hasOwnMobileBar = pathname === "/meals/new" || /^\/meals\/[^/]+\/edit$/.test(pathname)

  return (
    <>
      {/* Desktop top bar */}
      <header className="sticky top-0 z-40 hidden h-[72px] border-b border-border/80 bg-background/80 backdrop-blur-xl md:block">
        <div className="mx-auto flex h-full max-w-[1100px] items-center justify-between gap-6 px-8">
          <Brand />
          <nav aria-label="Primary" className="flex items-center gap-1 rounded-full border border-border bg-card/70 p-1">
            {primaryLinks.map(({ href, label, icon: Icon }) => {
              const active = isActive(href, pathname)
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-card-hover hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </Link>
              )
            })}
          </nav>
          <UserMenu user={user} />
        </div>
      </header>

      {/* Mobile top bar — sticky in flow, hidden inside the meal builder */}
      {hasOwnMobileBar ? null : (
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border/80 bg-background/85 px-4 backdrop-blur-xl md:hidden">
          <Brand />
          <UserMenu user={user} />
        </header>
      )}

      {/* Mobile floating tab dock */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch gap-0.5 rounded-[24px] border border-border bg-card/90 p-1.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(href, pathname)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-[10.5px] font-semibold transition-colors"
              >
                <span
                  className={cn(
                    "flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground group-hover:bg-card-hover group-hover:text-foreground",
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                </span>
                <span className={cn("truncate", active ? "text-foreground" : "text-muted-foreground")}>{label}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}
