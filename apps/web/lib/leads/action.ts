'use server';

import { headers } from 'next/headers';
import { after } from 'next/server';

import { reportServerError } from '@/lib/report-server-error';
import { OPENING_SOON_PATH } from '@/lib/routing/prelaunch';

import { leadFormSetup, leadServerConfig } from './config';
import { createResendNotifier, sendLeadNotification } from './notify';
import type { LeadFormState } from './state';
import { createSupabaseLeadStore } from './store';
import { readLeadValues, submitLead } from './submit';

const AREA = 'lead-form';

function report(error: unknown) {
  after(() => reportServerError(error, AREA));
}

/**
 * The lead form's server action (`useActionState`). Anyone can POST to it, so it checks the
 * switch, the settings and everything in `submitLead()` itself. It never throws: every
 * outcome is a state the form can show.
 */
export async function submitLeadAction(
  _previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const setup = leadFormSetup();
  if (setup === undefined) return { status: 'error', values: readLeadValues(formData) };

  const config = leadServerConfig();
  if (config === undefined) {
    // The build checks these when the form is on; reaching this means the runtime differs.
    report(new Error('The lead form is on but its server settings are missing'));
    return { status: 'error', values: readLeadValues(formData) };
  }

  const store = createSupabaseLeadStore({ url: config.supabaseUrl, secretKey: config.secretKey });
  const ip = config.trustRealIp ? ((await headers()).get('x-real-ip') ?? undefined) : undefined;
  const { notify } = config;

  return submitLead(formData, {
    store,
    consent: setup.consent,
    locale: 'en',
    sourcePath: OPENING_SOON_PATH,
    ip,
    ipSecret: config.ipSecret,
    onCreated: (lead) => {
      if (notify === undefined) return;
      const notifier = createResendNotifier(notify);
      after(() =>
        sendLeadNotification(lead, {
          notifier,
          store,
          reportError: (error) => reportServerError(error, AREA),
        }),
      );
    },
    reportError: report,
  });
}
