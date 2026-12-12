import type { Metadata } from 'next';

import { Gallery } from './gallery';

export const metadata: Metadata = {
  title: 'Components',
};

/** Every base component in every state, in the Abar theme and the five demo themes (W0). */
export default function ComponentsPage() {
  return <Gallery />;
}
