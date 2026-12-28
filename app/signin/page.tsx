import { redirect } from "next/navigation"
import { Apple, ChartLine, Dna, Salad } from "lucide-react"
import { auth } from "@/auth"
import { signInWithGoogle } from "@/app/actions/auth"
import { Button } from "@/components/ui/button"

const highlights = [
  {
    icon: Apple,
    title: "A food library that remembers",
    description: "Save the foods you eat often with photos and nutrition, then log them in one tap.",
  },
  {
    icon: Dna,
    title: "Protein and calorie scores",
    description: "See how filling and protein-dense each food is before it lands on your plate.",
  },
  {
    icon: ChartLine,
    title: "A week you can read at a glance",
    description: "Daily averages, trends, and your most common foods, without spreadsheet fatigue.",
  },
]

export default async function SignInPage() {
  // Already signed in? Skip the sign-in screen.
  const session = await auth()
  if (session?.user) redirect("/")

  return (
    <main className="flex min-h-svh flex-col justify-center px-5 py-10 md:px-8">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-10 md:grid-cols-[1.15fr_0.85fr] md:gap-16">
        <section className="flex flex-col gap-7">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Salad className="size-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="font-display text-2xl font-semibold leading-none tracking-tight">NutriTrack</span>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Nutrition, made legible</p>
            <h1 className="mt-2 font-display text-[40px] font-semibold leading-[1.05] tracking-tight text-balance md:text-6xl">
              Eat with intention.
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted-foreground text-pretty">
              Track your meals in seconds, hit your protein target, and watch the week add up — all in one calm,
              clutter-free place.
            </p>
          </div>

          <ul className="hidden flex-col gap-4 md:flex">
            {highlights.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                  <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div className="pt-0.5">
                  <p className="text-sm font-semibold text-foreground">{title}</p>
                  <p className="mt-0.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-border bg-card p-6 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] md:p-8">
          <h2 className="font-display text-[26px] font-semibold leading-tight tracking-tight">Sign in to start</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            One tap with Google. Your foods, meals, and daily targets stay tied to your account.
          </p>

          <form action={signInWithGoogle} className="mt-7">
            <Button
              type="submit"
              size="lg"
              className="h-12 w-full gap-3 rounded-full text-[15px] font-bold"
            >
              <GoogleIcon className="size-5" />
              Continue with Google
            </Button>
          </form>

          <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-faint">
            Free to use. Built for people who want their nutrition to make sense at a glance.
          </p>
        </section>
      </div>
    </main>
  )
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}
