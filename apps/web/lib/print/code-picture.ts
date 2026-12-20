import 'server-only';

import { colors } from '@tekmadev/abar-shared/tokens';
import sharp from 'sharp';
import { encode } from 'uqr';

import { codePath } from './table-card';

/** About 2,000 dots, for a sign or a menu made elsewhere. A multiple of the code keeps it sharp. */
const DOTS = 2000;

/** A QR code alone, black on white with its quiet zone, as a PNG. */
export async function codePicture(url: string): Promise<Buffer> {
  const { data, size } = encode(url, { ecc: 'M', border: 4 });
  const side = String(size * Math.ceil(DOTS / size));
  const squares = String(size);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${squares} ${squares}" shape-rendering="crispEdges"><rect width="${squares}" height="${squares}" fill="${colors.surface}"/><path d="${codePath(data)}" fill="${colors.ink}"/></svg>`;
  return sharp(Buffer.from(svg)).png({ palette: true }).toBuffer();
}
