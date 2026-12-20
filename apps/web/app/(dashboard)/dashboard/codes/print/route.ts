import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { NextRequest } from 'next/server';

import { answerCodesFile, cardRestaurant, codesFile, fileName } from '@/lib/dashboard/codes';
import { cardContent } from '@/lib/dashboard/opening-flow';
import { printLogo } from '@/lib/print/logo';
import { tableCardsPdf } from '@/lib/print/table-pdf';

/** The cards to print, as a PDF that opens in the browser: all of them, or `?code=` one. */
export function GET(request: NextRequest): Promise<Response> {
  return answerCodesFile(request, async ({ restaurant, opening, setup, codes }) => {
    const logo = await printLogo(setup.logo_path);
    const about = { ...cardRestaurant(restaurant, { opening, setup }), hasLogo: logo !== null };
    const pdf = await tableCardsPdf(
      codes.map((printed) => cardContent(about, printed)),
      { logo, title: `${setup.name} · ${tStaff('codesPage.title')}` },
    );
    const [only] = codes;
    const name = fileName(restaurant.slug, codes.length === 1 ? (only?.label ?? null) : null);
    return codesFile(pdf, 'application/pdf', { name: `${name}-qr.pdf`, save: false });
  });
}
