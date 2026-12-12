# Compliance

Written in W8: consent capture for SMS and push (CASL), records of consent, opt-out handling, quiet hours, data retention and deletion, privacy policy and terms.

Legal wording is a placeholder until a lawyer reviews it before launch (open question 3).

Already true from W0:

- The repository holds no real phone numbers or customer data; demo data is fictional.
- Analytics: no autocapture, no session replay, Do Not Track respected, no cookies (see `docs/ANALYTICS.md`).
- Sentry does not receive personal data (`sendDefaultPii: false`).

Records of consent, from the app sign-in support step (push for now; SMS follows in W8):

- Every statement a diner agrees to has a version. Its exact text is in the shared copy (`consent.push`) and in the `consent_wordings` table with its SHA-256, and a test checks that the two match. The push statement is version `push-2026-12`, in English.
- The app shows the statement on the push primer and in Profile, and sends only the version with the diner's choice. `update_consent` looks that version up (it must be a push wording) and records the wording's hash itself; it never takes a hash from the client.
- Only a diner who has claimed (signed in with a confirmed phone number and has a guest profile) can record a consent. An anonymous diner cannot.
- Each change adds a row to `consents`: guest, restaurant (or none, for Abar-wide), channel, granted or withdrawn, wording version and hash, source and time. Rows are never edited or deleted (an append-only trigger refuses it), and `current_consents` gives the latest choice.
- The source says where the choice was made. Clients may send `app_push_primer` (the primer screen before the phone asks for notification permission), `app_settings` (Profile in the app) and `web_settings` (the web settings page). The other sources (`web_claim`, `app_claim`, `sms_stop`, `sms_start`, `admin`) are written only by server code.
- A changed statement gets a new version and is never edited in place, so every consent keeps pointing at the exact text the diner saw. The wording is a placeholder until the legal review (open questions 3 and 41).
