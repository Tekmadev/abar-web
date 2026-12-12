export interface DevPagesInput {
  vercelEnv: 'production' | 'preview' | 'development' | undefined;
  nodeEnv: 'development' | 'production' | 'test';
  /** ABAR_ENABLE_DEV_PAGES, used by CI to test a production build locally. */
  flag: boolean;
}

/**
 * Whether dev-only pages such as /dev/components exist in this build.
 * Vercel production: never. Vercel previews: always. Elsewhere: in dev, or when the flag is set.
 */
export function isDevPagesEnabled({ vercelEnv, nodeEnv, flag }: DevPagesInput): boolean {
  if (vercelEnv === 'production') return false;
  if (vercelEnv === 'preview' || vercelEnv === 'development') return true;
  return nodeEnv !== 'production' || flag;
}
