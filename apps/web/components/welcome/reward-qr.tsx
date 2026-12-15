import { rewardQrPayload } from '@tekmadev/abar-shared/rules';
import { encode } from 'uqr';

/** The modules of a QR code as one SVG path: a 1×1 square for each dark module. */
export function qrPath(data: readonly (readonly boolean[])[]): string {
  const parts: string[] = [];
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${String(x)} ${String(y)}h1v1h-1z`);
    });
  });
  return parts.join('');
}

/**
 * A reward's QR code (`abar://redeem/<code>`), drawn on the server as SVG in the ink color, so
 * the page sends no QR library. The caller sets it on a light panel, with the quiet zone
 * (`border`) the scanners need around it.
 */
export function RewardQr({
  code,
  label,
  className,
}: {
  code: string;
  label: string;
  className?: string;
}) {
  const qr = encode(rewardQrPayload(code), { ecc: 'M', border: 2 });
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(qr.size)} ${String(qr.size)}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <path d={qrPath(qr.data)} fill="currentColor" />
    </svg>
  );
}
