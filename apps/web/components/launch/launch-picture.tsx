import { cn } from '@/lib/cn';
import {
  LAUNCH_PICTURES,
  type LaunchPictureName,
  launchPictureSrcSet,
} from '@/lib/launch/pictures';

/**
 * One of the opening-soon page's pictures. A plain `<picture>`: the files come in the sizes the
 * page shows, so nothing is resized on a server and the page loads no script for them. `sizes`
 * says how wide the picture is drawn; `first` is for the one on the first screen, which the
 * browser fetches before anything else.
 */
export function LaunchPicture({
  name,
  alt,
  sizes,
  first = false,
  className,
}: {
  name: LaunchPictureName;
  alt: string;
  sizes: string;
  first?: boolean;
  className?: string;
}) {
  const { width, height, widths } = LAUNCH_PICTURES[name];
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={launchPictureSrcSet(name, 'avif')} sizes={sizes} />
      <img
        src={`/launch/${name}-${String(widths[1])}.webp`}
        srcSet={launchPictureSrcSet(name, 'webp')}
        sizes={sizes}
        width={widths[1]}
        height={Math.round((widths[1] * height) / width)}
        alt={alt}
        decoding="async"
        {...(first ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
        className={cn('object-cover', className)}
      />
    </picture>
  );
}
