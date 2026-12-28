import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { ChevronDown } from 'lucide-react';

/** The questions people ask about Abar, in the order they come up: guests first. */
const QUESTIONS = ['how', 'back', 'restaurant', 'when'] as const;

/**
 * What Abar is, in plain words, for people who want to know more and for whatever answers
 * questions about it: search engines and AI assistants quote text they find on the page
 * (docs/RUNBOOK.md, "Google and AI assistants"). The questions open natively, so the page stays
 * short, needs no script for them, and still holds every answer. Only what Abar does today.
 */
export function AboutSection() {
  return (
    <section
      aria-labelledby="about-heading"
      className="mx-auto grid w-full max-w-6xl gap-x-12 gap-y-6 px-screen pt-12 pb-6 md:grid-cols-2 md:py-16"
    >
      <div className="flex flex-col gap-3">
        <h2 id="about-heading" className="text-display text-balance text-ink md:text-hero">
          {tLaunch('about.title')}
        </h2>
        <p className="max-w-md text-body text-pretty text-ink">{tLaunch('about.body')}</p>
      </div>
      <div className="flex flex-col divide-y divide-line border-y border-line">
        {QUESTIONS.map((key) => (
          <details key={key} className="group">
            <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 rounded-checkbox py-4 focus-visible:focus-ring [&::-webkit-details-marker]:hidden">
              <h3 className="font-heading text-h3 text-ink">
                {tLaunch(`about.questions.${key}.question`)}
              </h3>
              <ChevronDown
                aria-hidden="true"
                className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="max-w-prose pb-4 text-body text-pretty text-ink">
              {tLaunch(`about.questions.${key}.answer`)}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
