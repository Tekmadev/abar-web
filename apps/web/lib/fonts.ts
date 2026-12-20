import { Inter, JetBrains_Mono, Nunito } from 'next/font/google';

// Self-hosted by next/font at build time: no request goes to Google from the browser.
// Weights match fontFamilies in @tekmadev/abar-shared/tokens. `subsets` says what every page loads
// ahead: the rest of each font (letters such as ő or ł) is still here, and a browser fetches it
// when a page has such a letter.
export const nunito = Nunito({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-nunito',
  display: 'swap',
});

export const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
  preload: false,
});

export const fontVariables = [nunito.variable, inter.variable, jetbrainsMono.variable].join(' ');
