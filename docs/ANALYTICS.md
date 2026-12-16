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

| Event                       | Properties                                                                                                                                                                             | When                                                                                                                                     | Phase       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `dev_gallery_theme_changed` | `theme`: theme id                                                                                                                                                                      | A theme chip is chosen in the dev component gallery. A smoke test for the pipeline; never fires in production.                           | W0          |
| `lead_form_opened`          | none                                                                                                                                                                                   | The person opens the restaurant pre-sign-up form ("I'm interested"). Not when the browser opens it by itself (find in page, a result).   | Pre-sign-up |
| `lead_form_started`         | none                                                                                                                                                                                   | The first time the person types or ticks something in the form, once per page load.                                                      | Pre-sign-up |
| `lead_form_submitted`       | none                                                                                                                                                                                   | The person sends the form. Only with JavaScript: without it, the form sends no events.                                                   | Pre-sign-up |
| `lead_form_result`          | `outcome`: `success`, `invalid`, `rate_limited`, `error` or `offline`; `fields`: the names of the fields to fix, only for `invalid`                                                    | What sending the form gave. `success` covers a new lead and an email already on the list alike, as the form does.                        | Pre-sign-up |
| `restaurant_viewed`         | `restaurant`: the restaurant's slug; `has_table`: whether the page was opened for a table (`?t=`)                                                                                      | A restaurant's page opens on the web, once per page load. The app sends the same event.                                                  | W5          |
| `item_added`                | `restaurant`: slug; `quantity`: how many were added; `has_options`: whether a size or choices were picked                                                                              | A dish goes into the diner's order, from the menu's "+" or the dish sheet. The app sends the same event. Not sent when a quantity drops. | W5          |
| `order_placed`              | `restaurant`: slug; `lines`: how many lines; `items`: how many dishes in all; `table`: `qr`, `typed` or `none`; `has_notes`: whether there were notes for the kitchen                  | An order went through from the order sheet (A6). Never the notes or the table number.                                                    | W6          |
| `order_failed`              | `restaurant`: slug; `error`: `issues`, `invalid`, `too_many_attempts`, `unavailable` or `network`; `issues`: the fixed codes `place_order` gave (`item_sold_out`, `table_required`...) | "Place order" did not go through.                                                                                                        | W6          |
| `order_viewed`              | `restaurant`: slug; `status`: the order's status; `fresh`: just placed                                                                                                                 | The order page (A7) opens, once per page load.                                                                                           | W6          |
| `orders_screen_paired`      | `restaurant`: slug                                                                                                                                                                     | A device became the restaurant's Orders screen (D1), after an owner or manager signed in on it.                                          | W6          |
| `orders_screen_left`        | `restaurant`: slug                                                                                                                                                                     | "Sign out this screen" on the Orders screen: the device stops being the screen.                                                          | W6          |
| `order_status_changed`      | `restaurant`: slug; `to`: the new status; `reason`: for a cancellation, `soldOut`, `closing`, `guestLeft`, `duplicate` or `other`                                                      | Staff accepted, readied, served or cancelled an order on the Orders screen. Never the words typed for another reason.                    | W6          |
| `welcome_claim_started`     | `restaurant`: slug                                                                                                                                                                     | "Claim my gift" on the welcome offer (A1), on the menu or its bar.                                                                       | W4          |
| `welcome_code_sent`         | `restaurant`: slug; `add_phone`: the code adds a number to a Google account; `linking`: the number already has an account, so the code signs in to it and connects Google              | A sign-up code was texted (A2).                                                                                                          | W4          |
| `welcome_code_verified`     | `restaurant`: slug; `add_phone`: as above                                                                                                                                              | The texted code was accepted and the diner is signed in.                                                                                 | W4          |
| `welcome_google_linked`     | `restaurant`: slug; `linked`: Google now opens the account (false: it stayed a separate account)                                                                                       | A code sent while `linking` was accepted: the diner is in the number's own account.                                                      | W4          |
| `welcome_failed`            | `restaurant`: slug; `step`: `send_code`, `verify_code` or `finish`; `error`: the reason's code                                                                                         | A sign-up step did not work. The reason is a fixed code (`invalid_code`, `too_many_attempts`...), never what was typed.                  | W4          |
| `welcome_claimed`           | `restaurant`: slug; `result`: `claimed` or `already_claimed`; `promo`: whether the offers box was ticked                                                                               | The last step gave the diner a gift, a new one or the one they had.                                                                      | W4          |
| `reward_viewed`             | `restaurant`: slug; `status`: `active`, `redeemed`, `expired` or `void`; `fresh`: just claimed                                                                                         | A reward page (A3) opens, once per page load.                                                                                            | W4          |
| `app_banner_opened`         | `place`: `banner` ("Get") or `reward` ("Save to the app")                                                                                                                              | The diner asked for the app (A10). Until it is in the stores, this opens the "coming soon" sheet.                                        | W4          |
| `app_banner_dismissed`      | none                                                                                                                                                                                   | The "Get the app" banner was closed; it stays hidden for 7 days.                                                                         | W4          |

The welcome gift funnel is `restaurant_viewed`, `welcome_claim_started`, `welcome_code_sent`, `welcome_code_verified` and `welcome_claimed`, with `welcome_failed` for the steps that did not work. None of them carries a phone number, a name, an email or a birthday.

The ordering funnel on the web is `restaurant_viewed`, `item_added`, `order_placed` (with `order_failed` for attempts that did not go through) and `order_viewed`. None of them carries the table number, the notes or anything else the diner typed.

The kitchen side is `orders_screen_paired`, `order_status_changed` and `orders_screen_left`. They carry no order number, table, line or name, and the Orders screen's device is never identified by its name.

The pre-sign-up funnel (opening-soon page) is these four events: opened, started, submitted, result. They carry field names and fixed values only; nothing anyone types in the form reaches PostHog. Where each lead came from (campaign tags, the referring site, the device, the browser's language) is stored with the lead in the database instead (docs/DATA_MODEL.md, "Restaurant leads"), so a lead and its source are never joined in PostHog.
