'use client';

// Dev-only gallery section (see gallery.tsx): an order on the Orders screen in each of its
// states, with fictional orders. The buttons only show their states here; nothing is sent.

import type { PlacedOrder } from '@tekmadev/abar-shared/schemas';
import { type ReactNode, useState } from 'react';

import { CancelOrderModal } from '@/components/orders/cancel-order-modal';
import { GroupBill } from '@/components/orders/group-bill';
import { OrderTicket } from '@/components/orders/order-ticket';
import { SegmentedLinks } from '@/components/ui/segmented-links';
import {
  SegmentedTab,
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
} from '@/components/ui/segmented-tabs';

import {
  EXAMPLE_GROUPS,
  EXAMPLE_ORDERS,
  EXAMPLE_ORDERS_NOW,
  EXAMPLE_ROUND,
} from '../example-orders';

const nothing = () => undefined;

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
        <SegmentedTabs defaultValue="active" className="flex flex-col gap-2">
          <SegmentedTabsList label="Orders" className="self-start">
            <SegmentedTab value="active">Active · 4</SegmentedTab>
            <SegmentedTab value="done">Done today · 38</SegmentedTab>
          </SegmentedTabsList>
          <SegmentedTabsContent value="active" className="text-small text-ink">
            Four orders to make.
          </SegmentedTabsContent>
          <SegmentedTabsContent value="done" className="text-small text-ink">
            38 served or cancelled today.
          </SegmentedTabsContent>
        </SegmentedTabs>
        <SegmentedTabs
          defaultValue="active"
          className="flex flex-col gap-2 rounded-card bg-header-bg p-3 text-on-header"
        >
          <SegmentedTabsList label="Orders" tone="header" className="self-start">
            <SegmentedTab value="active" tone="header">
              Active · 4
            </SegmentedTab>
            <SegmentedTab value="done" tone="header">
              Done today · 38
            </SegmentedTab>
          </SegmentedTabsList>
          <SegmentedTabsContent value="active" className="text-small">
            Four orders to make.
          </SegmentedTabsContent>
          <SegmentedTabsContent value="done" className="text-small">
            38 served or cancelled today.
          </SegmentedTabsContent>
        </SegmentedTabs>
        <p className="text-small text-muted">The same look for links, each to a page of its own</p>
        <SegmentedLinks
          label="Days to look at"
          links={[7, 30, 90].map((days) => ({
            href: `?days=${String(days)}#orders`,
            label: `${String(days)} days`,
            current: days === 7,
          }))}
        />
      </div>
      <p className="text-small text-muted">
        Orders: new (outlined, a slow wash until accepted), preparing, ready, sending, served,
        cancelled, and a round of a group, with who each dish is for
      </p>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <li className="flex">{ticket(EXAMPLE_ORDERS.fresh)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.preparing)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.ready)}</li>
        <li className="flex">{ticket({ ...EXAMPLE_ORDERS.ready, id: 'sending' }, true)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.served)}</li>
        <li className="flex">{ticket(EXAMPLE_ORDERS.cancelled)}</li>
        <li className="flex">{ticket(EXAMPLE_ROUND)}</li>
      </ul>
      <p className="text-small text-muted">
        Bills of tables that order together: partly paid, one person paying, all paid, and being
        closed
      </p>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          { group: EXAMPLE_GROUPS.partlyPaid, closing: false },
          { group: EXAMPLE_GROUPS.hostPays, closing: false },
          { group: EXAMPLE_GROUPS.allPaid, closing: false },
          { group: { ...EXAMPLE_GROUPS.allPaid, table_label: '16' }, closing: true },
        ].map(({ group, closing }) => (
          <li key={group.table_label} className="flex">
            <GroupBill
              group={group}
              currency="CAD"
              nowMs={EXAMPLE_ORDERS_NOW}
              busy={closing}
              onPaid={nothing}
              onClose={nothing}
            />
          </li>
        ))}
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
