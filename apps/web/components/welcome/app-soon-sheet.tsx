'use client';

import { Button } from '@/components/ui/button';
import { Sheet, SheetClose } from '@/components/ui/sheet';

import type { AppSoonText } from './app-soon';

/**
 * Where "Get the app" leads until the app is in the stores: a sheet that says it is coming and
 * that rewards wait on the diner's number. Loaded only when first opened (app-soon.tsx).
 */
export default function AppSoonSheet({
  open,
  onOpenChange,
  text,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  text: AppSoonText;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={text.title}
      description={text.body}
      footer={
        <SheetClose asChild>
          <Button fullWidth size="lg">
            {text.done}
          </Button>
        </SheetClose>
      }
    />
  );
}
