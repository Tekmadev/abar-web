'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { NativeSelect } from '@/components/ui/native-select';
import { TextButton } from '@/components/ui/text-button';
import { signOutOwnerAction } from '@/lib/orders-screen/actions';

/** For someone who runs several restaurants: which one the dashboard shows. */
export function RestaurantPicker({
  current,
  restaurants,
}: {
  current: string;
  restaurants: ManagedRestaurant[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <NativeSelect
      aria-label={tStaff('dashboard.switchRestaurant')}
      value={current}
      disabled={pending}
      onChange={(event) => {
        const slug = event.target.value;
        startTransition(() => {
          router.push(`?restaurant=${encodeURIComponent(slug)}`);
        });
      }}
    >
      {restaurants.map((restaurant) => (
        <option key={restaurant.id} value={restaurant.slug}>
          {restaurant.name}
        </option>
      ))}
    </NativeSelect>
  );
}

/** Ends the owner's sign-in on this browser. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await signOutOwnerAction();
      router.refresh();
    } catch {
      setBusy(false);
    }
  };
  return (
    <TextButton size="touch" disabled={busy} className={className} onClick={() => void signOut()}>
      {tStaff('dashboard.signOut')}
    </TextButton>
  );
}
