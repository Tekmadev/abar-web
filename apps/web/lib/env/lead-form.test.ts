/** @vitest-environment node */
import { BUSINESS_DETAIL_FIELDS } from '@tekmadev/abar-shared/business';
import { describe, expect, it } from 'vitest';

import { assertLeadFormReady, type LeadFormCheckInput, leadFormProblems } from './lead-form';

// Fictional values only: low-entropy stand-ins for the real secrets.
const ready: LeadFormCheckInput = {
  server: {
    ABAR_LEAD_FORM: true,
    SUPABASE_SECRET_KEY: 'sb_secret_example',
    ABAR_LEAD_IP_SECRET: 'x'.repeat(32),
    CRON_SECRET: 'c'.repeat(32),
    RESEND_API_KEY: undefined,
    ABAR_LEAD_NOTIFY_EMAIL: undefined,
    ABAR_EMAIL_FROM: undefined,
  },
  public: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co' },
  missingDetails: [],
};

function withServer(changes: Partial<LeadFormCheckInput['server']>): LeadFormCheckInput {
  return { ...ready, server: { ...ready.server, ...changes } };
}

describe('leadFormProblems', () => {
  it('asks for nothing while the form is off, even with nothing set', () => {
    expect(
      leadFormProblems({
        server: {
          ABAR_LEAD_FORM: false,
          SUPABASE_SECRET_KEY: undefined,
          ABAR_LEAD_IP_SECRET: undefined,
          CRON_SECRET: undefined,
          RESEND_API_KEY: undefined,
          ABAR_LEAD_NOTIFY_EMAIL: undefined,
          ABAR_EMAIL_FROM: undefined,
        },
        public: { NEXT_PUBLIC_SUPABASE_URL: undefined },
        missingDetails: [...BUSINESS_DETAIL_FIELDS],
      }),
    ).toEqual([]);
  });

  it('is happy when the form is on with everything it needs', () => {
    expect(leadFormProblems(ready)).toEqual([]);
    expect(
      leadFormProblems(
        withServer({
          RESEND_API_KEY: 're_example',
          ABAR_LEAD_NOTIFY_EMAIL: 'founder@example.com',
          ABAR_EMAIL_FROM: 'Abar <hello@example.com>',
        }),
      ),
    ).toEqual([]);
  });

  it('needs the Supabase URL, of a project that is not abar-dev', () => {
    expect(leadFormProblems({ ...ready, public: { NEXT_PUBLIC_SUPABASE_URL: undefined } })).toEqual(
      [expect.stringMatching(/^NEXT_PUBLIC_SUPABASE_URL is not set/)],
    );
    expect(
      leadFormProblems({
        ...ready,
        public: { NEXT_PUBLIC_SUPABASE_URL: 'https://iycyawpuhjfhrjacftup.supabase.co' },
      }),
    ).toEqual([expect.stringMatching(/points at abar-dev/)]);
  });

  it('needs the secret key and the IP secret', () => {
    expect(leadFormProblems(withServer({ SUPABASE_SECRET_KEY: undefined }))).toEqual([
      expect.stringMatching(/^SUPABASE_SECRET_KEY is not set/),
    ]);
    expect(leadFormProblems(withServer({ ABAR_LEAD_IP_SECRET: undefined }))).toEqual([
      expect.stringMatching(/^ABAR_LEAD_IP_SECRET is not set/),
    ]);
  });

  it('needs the cron secret, so the keep-alive job can run', () => {
    expect(leadFormProblems(withServer({ CRON_SECRET: undefined }))).toEqual([
      expect.stringMatching(/^CRON_SECRET is not set\..*keep-alive/),
    ]);
  });

  it('wants all three notification settings or none', () => {
    expect(leadFormProblems(withServer({ RESEND_API_KEY: 're_example' }))).toEqual([
      expect.stringMatching(/go together/),
    ]);
  });

  it('needs every business detail', () => {
    expect(leadFormProblems({ ...ready, missingDetails: ['legalName', 'mailingAddress'] })).toEqual(
      [
        'Business details are missing in packages/shared/src/business.ts: legalName, mailingAddress.',
      ],
    );
  });
});

describe('assertLeadFormReady', () => {
  it('passes quietly when there is nothing to fix', () => {
    expect(() => {
      assertLeadFormReady(ready);
    }).not.toThrow();
  });

  it('lists every problem in one message, with the way out', () => {
    let message = '';
    try {
      assertLeadFormReady({
        ...withServer({
          SUPABASE_SECRET_KEY: undefined,
          ABAR_LEAD_IP_SECRET: undefined,
          CRON_SECRET: undefined,
        }),
        missingDetails: ['contactEmail'],
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message.split('\n')).toEqual([
      'The restaurant lead form is switched on (ABAR_LEAD_FORM) but is not ready:',
      expect.stringMatching(/^ {2}- SUPABASE_SECRET_KEY is not set/),
      expect.stringMatching(/^ {2}- ABAR_LEAD_IP_SECRET is not set/),
      expect.stringMatching(/^ {2}- CRON_SECRET is not set/),
      expect.stringMatching(/^ {2}- Business details are missing .*: contactEmail\.$/),
      expect.stringMatching(/ABAR_LEAD_FORM=0.*docs\/RUNBOOK\.md/),
    ]);
  });
});
