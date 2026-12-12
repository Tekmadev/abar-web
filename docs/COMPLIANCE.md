# Compliance

Written in W8: consent capture for SMS and push (CASL), records of consent, opt-out handling, quiet hours, data retention and deletion, privacy policy and terms.

Legal wording is a placeholder until a lawyer reviews it before launch (open question 3).

Already true from W0:

- The repository holds no real phone numbers or customer data; demo data is fictional.
- Analytics: no autocapture, no session replay, Do Not Track respected, no cookies (see `docs/ANALYTICS.md`).
- Sentry does not receive personal data (`sendDefaultPii: false`).

Restaurant pre-sign-up form (before W2, switched off until the RUNBOOK steps are done):

- Express consent (CASL) for the invitation, stated next to the button with the business's legal name, mailing address, contact email and "you can withdraw your consent at any time". Product news is a separate, unticked, optional box. Nothing is bundled with terms.
- Proof of consent on each lead: wording version, SHA-256 of the exact text shown (`@tekmadev/abar-shared/consent`), time and page.
- Notice at collection with a link to `/privacy`: purpose, what is collected and why phone and city are asked, that details are stored in the database and also emailed to the Abar team, service providers that may process it outside Canada (Supabase, Vercel, Resend), retention (24 months), rights and the privacy contact.
- Each lead is emailed in full to `ABAR_LEAD_NOTIFY_EMAIL` through Resend: on the free Supabase plan there are no backups, so the email is the backup copy, and it keeps a lead when the database cannot be reached (Q29). These details go nowhere else: not into logs, Sentry or analytics. The mailbox is a place where leads live, so withdrawal, deletion and retention cover it too (RUNBOOK; Q30 asks the lawyer whether its provider must be named).
- The notice also says that the form uses the sender's IP address to limit how often it can be sent, that only a scrambled code made from it is kept (an HMAC keyed by a server secret, IPv6 by /64, in `lead_submission_attempts`), and that the code is usually deleted after two days and always within a month. Each submission deletes codes older than two days, and the monthly admin pass catches the rest while no one submits (RUNBOOK; Q30 lists this wording for the lawyer, Q31 the deletion).
- Leads live in three places: the production project (never `abar-dev`), the `ABAR_LEAD_NOTIFY_EMAIL` mailbox and the occasional CSV export of the table. The web app can add them but not read them. Withdrawal, deletion and retention cover every copy and are handled by an admin by hand for now (RUNBOOK, Restaurant lead form; Q31, Q32).
