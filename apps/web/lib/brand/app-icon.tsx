import { colors, radius } from '@tekmadev/abar-shared/tokens';
import { ImageResponse } from 'next/og';

/** The Abar app icon (brand tile with the initial), drawn from tokens at any size. */
export function appIcon(size: number): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: colors.brand,
        color: colors.onBrand,
        borderRadius: Math.round((radius.logo / 40) * size),
        fontSize: Math.round(size * 0.62),
        fontWeight: 800,
        fontFamily: 'sans-serif',
      }}
    >
      A
    </div>,
    { width: size, height: size },
  );
}
