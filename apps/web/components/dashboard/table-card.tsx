import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { useId } from 'react';

import { cn } from '@/lib/cn';
import {
  CARD,
  type CardContent,
  FONT_WEIGHTS,
  layoutTableCard,
  LOGO_CORNER,
} from '@/lib/print/table-card';

/**
 * A table's card as it prints, on its piece of paper. Drawn from the same layout as the PDF
 * (`lib/print/table-card.ts`), in the same typeface.
 */
export function TableCard({
  content,
  logo,
  className,
}: {
  content: CardContent;
  /** The logo's address, when the restaurant has one. */
  logo: string | null;
  className?: string;
}) {
  const clip = useId();
  return (
    <svg
      role="img"
      aria-label={tStaff('codesPage.print.previewAlt', { restaurant: content.restaurant })}
      viewBox={`0 0 ${String(CARD.width)} ${String(CARD.height)}`}
      className={cn('rounded-input bg-surface font-heading ring-line', className)}
    >
      {layoutTableCard(content).map((shape, index) => {
        switch (shape.kind) {
          case 'box':
            return (
              <rect
                key={index}
                x={shape.x}
                y={shape.y}
                width={shape.width}
                height={shape.height}
                rx={shape.radius}
                fill={shape.fill}
              />
            );
          case 'code':
            return (
              <path
                key={index}
                d={shape.path}
                fill={shape.fill}
                shapeRendering="crispEdges"
                transform={`translate(${String(shape.x)} ${String(shape.y)}) scale(${String(shape.size / shape.modules)})`}
              />
            );
          case 'logo':
            return logo === null ? null : (
              <g key={index}>
                <clipPath id={clip}>
                  <rect
                    x={shape.x}
                    y={shape.y}
                    width={shape.size}
                    height={shape.size}
                    rx={shape.size * LOGO_CORNER}
                  />
                </clipPath>
                <image
                  href={logo}
                  x={shape.x}
                  y={shape.y}
                  width={shape.size}
                  height={shape.size}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${clip})`}
                />
              </g>
            );
          case 'line':
            return (
              <text
                key={index}
                x={shape.x}
                y={shape.y}
                textAnchor="middle"
                fontSize={shape.size}
                fontWeight={FONT_WEIGHTS[shape.font]}
                fill={shape.fill}
              >
                {shape.text}
              </text>
            );
        }
      })}
    </svg>
  );
}
