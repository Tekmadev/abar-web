import type { Metadata } from 'next';

import { LoadingScreen } from '@/components/brand/loading-screen';

export const metadata: Metadata = {
  title: 'Loading',
};

/** The loading screen of a restaurant's menu, held: in the real page it goes when the menu is there. */
export default function LoadingPreviewPage() {
  return <LoadingScreen scene="table" />;
}
