import type { ReactNode, RefObject } from 'react';

/** What a step of the page says first; it takes the focus when the step changes. */
export function Title({
  headingRef,
  icon,
  title,
  body,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  icon?: ReactNode;
  title: string;
  body: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {icon}
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
      >
        {title}
      </h1>
      <p className="text-body text-pretty wrap-anywhere text-muted">{body}</p>
    </div>
  );
}
