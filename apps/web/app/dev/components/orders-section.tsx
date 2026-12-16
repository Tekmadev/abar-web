'use client';

// Dev-only gallery section (see gallery.tsx): an order on the Orders screen in each of its
// states, with fictional orders. The buttons only show their states here; nothing is sent.

import type { PlacedOrder } from '@tekmadev/abar-shared/schemas';
import { type ReactNode, useState } from 'react';

import { CancelOrderModal } from '@/components/orders/cancel-order-modal';
import { OrderTicket } from '@/components/orders/order-ticket';
import { SegmentedTab, SegmentedTabs, SegmentedTabsList } from '@/components/ui/segmented-tabs';

import { EXAMPLE_ORDERS, EXAMPLE_ORDERS_NOW } from '../example-orders';

export function OrdersSection({
  Section,
}: {
  Section: (props: { id: string; title: string; children: ReactNode }) => ReactNode;
}) {
  const [cancelling, setCancelling] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ticket = (order: PlacedOrder, forceBusy = false) => (
    <OrderTicket
      order={order}
      nowMs={EXAMPLE_ORDERS_NOW}
      busy={forceBusy || busy === order.id}
      onStep={(item) => {
        setBusy(item.id);
        window.setTimeout(() => {
          setBusy(null);
        }, 1200);
      }}
      onCancel={setCancelling}
    />
  );
  return (
    <Section id="orders" title="Orders screen">
      <div className="flex flex-col gap-3">
        <p className="text-small text-muted">Tabs on the page, and on a header</p>
        <SegmentedTabs defaultValue="active">
          <SegmentedTabsList label="Orders">
            <SegmentedTab value="active">Active · 4</SegmentedTab>
            <SegmentedTab value="done">Done today · 38</SegmentedTab>
          </SegmentedTabsList>
        </SegmentedTabs>
        <SegmentedTabs defaultValue="active" className="rounded-card bg-header-bg p-3">
          <SegmentedTabsList label="Orders" tone="header">
            <SegmentedTab value="active" tone="header">
              Active · 4
            </SegmentedTab>
            <SegmentedTab value="done" tone="header">
              Done today · 38
            </SegmentedTab>
          </SegmentedTabsList>
        </SegmentedTabs>
      </div>
      <p className="text-small text-muted">
        Orders: new (outlined, a slow wash until accepted), preparing, ready, sending, served and
        cancelled
      </p>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <li className="flex">{ticket(EXAMPLE_ORDERS.fresh)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.preparing)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.ready)}</li>
        <li className="flex">{ticket({ ...EXAMPLE_ORDERS.ready, id: 'sending' }, true)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.served)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.cancelled)}</li>
      </ul>
      <CancelOrderModal
        order={cancelling}
        busy={false}
        onClose={() => {
          setCancelling(null);
        }}
        onConfirm={() => {
          setCancelling(null);
        }}
      />
    </Section>
  );
}
