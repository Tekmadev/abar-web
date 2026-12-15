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

| Event                       | Properties                                                                                                                          | When                                                                                                                                     | Phase       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `dev_gallery_theme_changed` | `theme`: theme id                                                                                                                   | A theme chip is chosen in the dev component gallery. A smoke test for the pipeline; never fires in production.                           | W0          |
| `lead_form_opened`          | none                                                                                                                                | The person opens the restaurant pre-sign-up form ("I'm interested"). Not when the browser opens it by itself (find in page, a result).   | Pre-sign-up |
| `lead_form_started`         | none                                                                                                                                | The first time the person types or ticks something in the form, once per page load.                                                      | Pre-sign-up |
| `lead_form_submitted`       | none                                                                                                                                | The person sends the form. Only with JavaScript: without it, the form sends no events.                                                   | Pre-sign-up |
| `lead_form_result`          | `outcome`: `success`, `invalid`, `rate_limited`, `error` or `offline`; `fields`: the names of the fields to fix, only for `invalid` | What sending the form gave. `success` covers a new lead and an email already on the list alike, as the form does.                        | Pre-sign-up |
| `restaurant_viewed`         | `restaurant`: the restaurant's slug; `has_table`: whether the page was opened for a table (`?t=`)                                   | A restaurant's page opens on the web, once per page load. The app sends the same event.                                                  | W5          |
| `item_added`                | `restaurant`: slug; `quantity`: how many were added; `has_options`: whether a size or choices were picked                           | A dish goes into the diner's order, from the menu's "+" or the dish sheet. The app sends the same event. Not sent when a quantity drops. | W5          |

The pre-sign-up funnel (opening-soon page) is these four events: opened, started, submitted, result. They carry field names and fixed values only; nothing anyone types in the form reaches PostHog. Where each lead came from (campaign tags, the referring site, the device, the browser's language) is stored with the lead in the database instead (docs/DATA_MODEL.md, "Restaurant leads"), so a lead and its source are never joined in PostHog.
