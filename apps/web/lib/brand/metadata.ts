import { t } from '@tekmadev/abar-shared/copy';

import { OG_IMAGE } from './assets';

/**
 * The social card image (Open Graph and X). A page that sets its own `openGraph` replaces the
 * layout's, so pages add this to their `images` too.
 */
export const brandOgImage = {
  url: OG_IMAGE.src,
  width: OG_IMAGE.width,
  height: OG_IMAGE.height,
  alt: t('brand.name'),
};
