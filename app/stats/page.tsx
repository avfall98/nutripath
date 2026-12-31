import { Suspense } from "react"
import { StatsView } from "@/components/stats/stats-view"
import { getProfile } from "@/app/actions/profile"
import { PageLoading } from "@/components/page-loading"
import { loadStatsData } from "@/lib/stats-query"
import { rangeFromParams } from "@/lib/stats-range"

type StatsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function toSearchParams(params: Record<string, string | string[] | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") search.set(key, value)
  }
  return search
}

export default function StatsPage({ searchParams }: StatsPageProps) {
  return (
    <main className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 md:px-8 md:pt-8">
      <Suspense fallback={<PageLoading label="Loading your stats…" />}>
        <StatsContent searchParams={searchParams} />
      </Suspense>
    </main>
  )
}

async function StatsContent({ searchParams }: StatsPageProps) {
  const params = toSearchParams(await searchParams)
  const today = new Date()
  const range = rangeFromParams(params, today)
  const [profile, data] = await Promise.all([getProfile(), loadStatsData(range, today)])
  return <StatsView profile={profile} range={range} data={data} />
}
