# Analytics

Product analytics go to PostHog. Errors go to Sentry, not here.

## Rules

- Every event is declared in `apps/web/lib/analytics/events.ts` with its properties, and listed below, in the same pull request.
- Never put names, phone numbers, emails, codes or anything a person typed into event properties. Use ids and fixed values.
- Event names are `snake_case`, written as `<object>_<past-tense verb>`, for example `reward_claimed`.
- Call `track()` from `@/lib/analytics/client`. It is safe before PostHog has loaded (events wait in a small queue) and does nothing when analytics is off.

## Privacy settings

Set in `apps/web/components/analytics/analytics-loader.tsx`:

| Setting           | Value                  | Why                                                |
| ----------------- | ---------------------- | -------------------------------------------------- |
| Loading           | after the page is idle | never delays the first screen                      |
| `autocapture`     | off                    | no clicks or page text are collected automatically |
| Session replay    | off                    | no screen recording                                |
| `respect_dnt`     | on                     | Do Not Track is honored                            |
| `person_profiles` | `identified_only`      | anonymous visitors do not get a person profile     |
| `persistence`     | `localStorage`         | no cookies                                         |
| Page views        | on history changes     | single-page navigation is counted correctly        |

Without `NEXT_PUBLIC_POSTHOG_KEY`, PostHog never loads and nothing is sent.

## Properties on every event

| Property | Values                         | Set by                            |
| -------- | ------------------------------ | --------------------------------- |
| `area`   | `diner`, `dashboard`, `orders` | the loader, from the host or path |

## Events

| Event                       | Properties        | When                                                                                                           | Phase |
| --------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------- | ----- |
| `dev_gallery_theme_changed` | `theme`: theme id | A theme chip is chosen in the dev component gallery. A smoke test for the pipeline; never fires in production. | W0    |

The restaurant pre-sign-up form (opening-soon page) sends no events. Page views of the opening-soon page and `/privacy` are counted as for any page, and nothing anyone types in the form reaches PostHog.
