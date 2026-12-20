import { qrCodeLink } from '@tekmadev/abar-shared/rules';
import type { NextRequest } from 'next/server';

import { answerCodesFile, codesFile, fileName } from '@/lib/dashboard/codes';
import { codePicture } from '@/lib/print/code-picture';

/** `?code=`: one QR code alone, as a picture to save. */
export function GET(request: NextRequest): Promise<Response> {
  return answerCodesFile(request, async ({ restaurant, codes: [printed] }) => {
    if (printed === undefined) throw new Error('A picture is of one code');
    const picture = await codePicture(qrCodeLink(printed.code));
    const name = `${fileName(restaurant.slug, printed.label)}-qr.png`;
    return codesFile(picture, 'image/png', { name, save: true });
  });
}
