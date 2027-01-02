"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { useMounted } from "@/lib/use-mounted"
import { Apple, CalendarDays, CalendarRange, LogOut, Salad, Soup, UserRound } from "lucide-react"
import { signOutAction } from "@/app/actions/auth"
import { isStaleServerActionError, reloadForStaleAction } from "@/lib/stale-action"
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
]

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

function UserMenu({
  user,
  align = "end",
  side = "bottom",
  variant = "header",
  active = false,
}: {
  user: NavUser
  align?: "end" | "center"
  side?: "bottom" | "top"
  variant?: "header" | "tab"
  active?: boolean
}) {
  return (
    <DropdownMenu>
      {variant === "tab" ? (
        <DropdownMenuTrigger
          className={cn(
            "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-bold outline-none transition-colors",
            active ? "text-primary" : "text-muted-foreground",
          )}
          aria-label="Account menu"
        >
          <Avatar className="size-5">
            {user.image ? <AvatarImage src={user.image || "/placeholder.svg"} alt="" /> : null}
            <AvatarFallback
              className={cn(
                "text-[10px] font-bold text-white",
                active ? "bg-primary" : "bg-sidebar-accent",
              )}
            >
              {initials(user)}
            </AvatarFallback>
          </Avatar>
          Profile
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          className="flex items-center gap-2 rounded-full outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Account menu"
        >
          <Avatar className="size-8">
            {user.image ? <AvatarImage src={user.image || "/placeholder.svg"} alt="" /> : null}
            <AvatarFallback className="bg-sidebar-accent text-xs font-bold text-white">
              {initials(user)}
            </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align={align} side={side} className="w-56">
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
              Profile
            </Link>
          }
        />

        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onClick={() => {
            void signOutAction().catch((err) => {
              if (isStaleServerActionError(err)) reloadForStaleAction()
            })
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
  const mounted = useMounted()

  // No chrome on the sign-in screen (or when signed out).
  if (pathname === "/signin" || !user) return null

  return (
    <>
      {/* Desktop fixed top bar */}
      <header className="fixed inset-x-0 top-0 z-40 hidden h-16 md:block">
        <div className="mx-auto flex h-full max-w-[1100px] items-center justify-between bg-background px-4 md:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Salad className="size-5" />
            </span>
            <span className="text-lg font-bold tracking-tight text-white">NutriTrack</span>
          </Link>
          <nav className="flex items-center gap-1">
            {links.map(({ href, label }) => {
              const active = mounted && isActive(href, pathname)
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-bold transition-colors",
                    active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground hover:text-white",
                  )}
                >
                  {label}
                </Link>
              )
            })}
            <div className="ml-2">
              <UserMenu user={user} />
            </div>
          </nav>
        </div>
      </header>

      {/* Mobile bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 bg-black md:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2 pb-[env(safe-area-inset-bottom)]">
          {links.map(({ href, label, icon: Icon }) => {
            const active = isActive(href, pathname)
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-bold transition-colors",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </Link>
            )
          })}
          <UserMenu user={user} variant="tab" side="top" align="end" active={isActive("/profile", pathname)} />
        </div>
      </nav>
    </>
  )
}
