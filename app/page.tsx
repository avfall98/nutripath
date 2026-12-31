import { Suspense } from "react"
import { getProfile } from "@/app/actions/profile"
import { getMealGroups } from "@/app/actions/meal-groups"
import { getFoodSummaries } from "@/app/actions/foods"
import { Dashboard } from "@/components/dashboard/dashboard"
import { Skeleton } from "@/components/ui/skeleton"

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-[1100px] px-4 pb-16 pt-6 md:px-8 md:pt-8">
      <Suspense fallback={<DashboardFallback />}>
        <HomeDashboard />
      </Suspense>
    </main>
  )
}

async function HomeDashboard() {
  const [profile, mealGroups, foods] = await Promise.all([
    getProfile(),
    getMealGroups(),
    getFoodSummaries(),
  ])

  return <Dashboard profile={profile} mealGroups={mealGroups} foods={foods} />
}

function DashboardFallback() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-16 w-full rounded-xl" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    </div>
  )
}
