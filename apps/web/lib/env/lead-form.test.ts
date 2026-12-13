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
  public: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprojectref.supabase.co' },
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

  it('needs the Supabase URL', () => {
    expect(leadFormProblems({ ...ready, public: { NEXT_PUBLIC_SUPABASE_URL: undefined } })).toEqual(
      [expect.stringMatching(/^NEXT_PUBLIC_SUPABASE_URL is not set\..*supabase\.co/)],
    );
  });

  it.each([
    'https://exampleprojectref.supabase.co/',
    'https://ExampleProjectRef.supabase.co',
    'https://exampleprojectref.supabase.co:443',
  ])('takes the project URL as the dashboard shows it: %s', (url) => {
    expect(leadFormProblems({ ...ready, public: { NEXT_PUBLIC_SUPABASE_URL: url } })).toEqual([]);
  });

  it.each([
    ['an address without https://', 'exampleprojectref.supabase.co'],
    ['plain http', 'http://exampleprojectref.supabase.co'],
    ['a local database', 'http://127.0.0.1:54321'],
    ['another host', 'https://example.com'],
    ['a look-alike host', 'https://exampleprojectref.supabase.co.example.com'],
    ['a subdomain of a project', 'https://api.exampleprojectref.supabase.co'],
    ['the dashboard', 'https://supabase.com/dashboard/project/exampleprojectref'],
    ['an API path', 'https://exampleprojectref.supabase.co/rest/v1'],
    ['a port', 'https://exampleprojectref.supabase.co:8443'],
    ['a user name', 'https://someone@exampleprojectref.supabase.co'],
    ['a query', 'https://exampleprojectref.supabase.co/?project=example'],
    ['a fragment', 'https://exampleprojectref.supabase.co/#example'],
  ])('refuses %s as the Supabase URL', (_case, url) => {
    expect(leadFormProblems({ ...ready, public: { NEXT_PUBLIC_SUPABASE_URL: url } })).toEqual([
      'NEXT_PUBLIC_SUPABASE_URL is not a Supabase project URL. Use https://<project ref>.supabase.co with nothing after it: the form sends the secret key there.',
    ]);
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

  it('takes the form with no email settings at all', () => {
    expect(
      leadFormProblems(
        withServer({
          RESEND_API_KEY: undefined,
          ABAR_EMAIL_FROM: undefined,
          ABAR_LEAD_NOTIFY_EMAIL: undefined,
        }),
      ),
    ).toEqual([]);
  });

  it('takes the Resend key and sender without the team email', () => {
    expect(leadFormProblems(withServer({ ABAR_LEAD_NOTIFY_EMAIL: undefined }))).toEqual([]);
  });

  it.each([
    { RESEND_API_KEY: 're_example', ABAR_EMAIL_FROM: undefined },
    { RESEND_API_KEY: undefined, ABAR_EMAIL_FROM: 'Abar <hello@example.com>' },
  ])('wants the Resend key and the sender together (%o)', (email) => {
    expect(leadFormProblems(withServer({ ...email, ABAR_LEAD_NOTIFY_EMAIL: undefined }))).toEqual([
      expect.stringMatching(/^RESEND_API_KEY and ABAR_EMAIL_FROM go together/),
    ]);
  });

  it('wants the Resend key and the sender for the team email', () => {
    expect(
      leadFormProblems(
        withServer({
          RESEND_API_KEY: undefined,
          ABAR_EMAIL_FROM: undefined,
          ABAR_LEAD_NOTIFY_EMAIL: 'team@example.com',
        }),
      ),
    ).toEqual([
      expect.stringMatching(/^ABAR_LEAD_NOTIFY_EMAIL needs RESEND_API_KEY and ABAR_EMAIL_FROM/),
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
