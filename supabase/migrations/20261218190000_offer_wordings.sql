-- The offers statements for one channel at a time, for the account screen's own "Email offers" and
-- "Text offers" switches. The offers box at sign-up keeps its one statement for both
-- (promo-sms-2026-12 and promo-email-2026-12).
--
-- Word for word as en.consent.offersSms and offersEmail in packages/shared/src/copy/en.ts
-- (CONSENT_WORDINGS.offersSms and offersEmail).
insert into public.consent_wordings (version, channel, locale, body, body_sha256) values
  (
    'offers-sms-2026-12',
    'sms',
    'en',
    '{restaurant} may send me offers and news by text through Abar, no more than one message every 3 days. Message and data rates may apply. I can reply STOP at any time.',
    'd9065c7764aaaa1c36fb9e819c8b25abfe1f8c023afc1fa5eb9aae9ca34b5c4c'
  ),
  (
    'offers-email-2026-12',
    'email',
    'en',
    '{restaurant} may send me offers and news by email through Abar, no more than one message every 3 days. I can unsubscribe at any time.',
    '759fa4404e27ff9bfc81035a993885aab86ab33b67a8611ae8d401d54a034e52'
  );
