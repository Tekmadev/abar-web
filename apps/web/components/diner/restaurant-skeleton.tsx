import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';

/** The page's shape while the menu loads: header, search, chips and a few dishes. */
export function RestaurantSkeleton() {
  return (
    <SkeletonGroup className="mx-auto flex min-h-dvh max-w-phone flex-col gap-5 bg-bg px-screen pt-4">
      <div className="flex items-start gap-4">
        <Skeleton className="size-16 rounded-logo" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
      <Skeleton className="h-input w-full rounded-pill" />
      <div className="flex gap-2">
        <Skeleton className="h-chip w-24 rounded-pill" />
        <Skeleton className="h-chip w-20 rounded-pill" />
        <Skeleton className="h-chip w-28 rounded-pill" />
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex gap-4 py-2">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-2/3" />
            <SkeletonText lines={2} />
          </div>
          <Skeleton className="size-26 rounded-card" />
        </div>
      ))}
    </SkeletonGroup>
  );
}
