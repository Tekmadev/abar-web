# Compliance

Written in W8: consent capture for SMS and push (CASL), records of consent, opt-out handling, quiet hours, data retention and deletion, privacy policy and terms.

Legal wording is a placeholder until a lawyer reviews it before launch (open question 3).

Already true from W0:

- The repository holds no real phone numbers or customer data; demo data is fictional.
- Analytics: no autocapture, no session replay, Do Not Track respected, no cookies (see `docs/ANALYTICS.md`).
- Sentry does not receive personal data (`sendDefaultPii: false`).
