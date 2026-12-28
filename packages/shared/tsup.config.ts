import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'tokens/index': 'src/tokens/index.ts',
    'theme/index': 'src/theme/index.ts',
    'copy/index': 'src/copy/index.ts',
    // Staff screens only; diner pages must never import it (see src/copy/staff-en.ts).
    'copy/staff': 'src/copy/staff.ts',
    // React Native app only; web pages never import it (see src/copy/app-en.ts).
    'copy/app': 'src/copy/app.ts',
    // The text of /privacy and /terms; only those two pages import it, on the server.
    'copy/legal': 'src/copy/legal.ts',
    // The words of /opening-soon; only that page imports them, on the server.
    'copy/launch': 'src/copy/launch.ts',
    // The words about an order's points; the website reads them on the server only.
    'copy/order-perks': 'src/copy/order-perks.ts',
    // The words about deleting an account, for its page on the website and for the app.
    'copy/account-deletion': 'src/copy/account-deletion.ts',
    business: 'src/business.ts',
    chat: 'src/chat.ts',
    consent: 'src/consent.ts',
    legal: 'src/legal.ts',
    push: 'src/push.ts',
    features: 'src/features.ts',
    phone: 'src/phone.ts',
    constants: 'src/constants.ts',
    // Staff screens and the server; kept out of diner pages (see src/menu-limits.ts and
    // src/opening.ts).
    'menu-limits': 'src/menu-limits.ts',
    opening: 'src/opening.ts',
    'consent-wordings': 'src/consent-wordings.ts',
    'db/index': 'src/db/index.ts',
    'rules/index': 'src/rules/index.ts',
    'schemas/index': 'src/schemas/index.ts',
  },
  format: ['esm'],
  // Plain ES2020 so Metro (React Native), Next.js and Deno can all read the output.
  target: 'es2020',
  platform: 'neutral',
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: true,
  treeshake: true,
  outDir: 'dist',
});
