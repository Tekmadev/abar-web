'use server';

import { LEGAL_VERSIONS } from '@tekmadev/abar-shared/legal';
import { headers } from 'next/headers';
import { after } from 'next/server';

import { publicEnv } from '@/lib/env/public';
import { reportServerError } from '@/lib/report-server-error';
import { OPENING_SOON_PATH } from '@/lib/routing/prelaunch';

import { createBackupEmailLimiter } from './backup-limit';
import { leadFormSetup, leadServerConfig } from './config';
import { sendLeadConfirmation } from './confirmation-email';
import { createResendNotifier, sendLeadNotification } from './notify';
import { createResendSend } from './resend';
import type { LeadFormState } from './state';
import { createSupabaseLeadStore } from './store';
import { checkLeadForm, readLeadValues, submitLead } from './submit';

const AREA = 'lead-form';

/**
 * The "not saved" email's limits, kept for as long as this server instance lives (Vercel reuses
 * an instance for many requests). See backup-limit.ts.
 */
const backupLimiter = createBackupEmailLimiter();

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
  if (setup === undefined) {
    // Switched off: nothing is stored and nothing is sent. The answers to the fields still come
    // first, so the form behaves the same wherever it is shown (the preview of the
    // opening-soon page and its tests included).
    const checked = checkLeadForm(formData);
    return checked.status === 'invalid' ? checked : { status: 'error', values: checked.values };
  }

  const config = leadServerConfig();
  if (config === undefined) {
    // The build checks these when the form is on; reaching this means the runtime differs.
    report(new Error('The lead form is on but its server settings are missing'));
    return { status: 'error', values: readLeadValues(formData) };
  }

  const store = createSupabaseLeadStore({ url: config.supabaseUrl, secretKey: config.secretKey });
  const requestHeaders = await headers();
  const ip = config.trustRealIp ? (requestHeaders.get('x-real-ip') ?? undefined) : undefined;
  const { email } = config;
  // The confirmation each new restaurant gets, when Resend is set up.
  const send = email === undefined ? undefined : createResendSend(email);
  // The Abar team's copy of each lead, only when ABAR_LEAD_NOTIFY_EMAIL is set too.
  const notifier =
    email?.teamTo === undefined
      ? undefined
      : createResendNotifier({ apiKey: email.apiKey, from: email.from, to: email.teamTo });

  return submitLead(formData, {
    store,
    consent: setup.consent,
    legal: LEGAL_VERSIONS,
    locale: 'en',
    sourcePath: OPENING_SOON_PATH,
    ip,
    ipSecret: config.ipSecret,
    request: {
      // The page the form was sent from, with its campaign tags: a same-origin POST carries the
      // whole address (Referrer-Policy strict-origin-when-cross-origin, next.config.ts).
      pageUrl: requestHeaders.get('referer'),
      userAgent: requestHeaders.get('user-agent'),
      acceptLanguage: requestHeaders.get('accept-language'),
      siteHost: publicEnv.NEXT_PUBLIC_ROOT_DOMAIN,
    },
    onCreated: (lead) => {
      const reportError = (error: unknown) => reportServerError(error, AREA);
      if (send !== undefined) {
        after(() =>
          sendLeadConfirmation(
            { leadId: lead.leadId, email: lead.email, newsOptIn: lead.news !== undefined },
            {
              send,
              business: setup.business,
              siteUrl: `https://${publicEnv.NEXT_PUBLIC_ROOT_DOMAIN}`,
              reportError,
            },
          ),
        );
      }
      if (notifier !== undefined) {
        after(() => sendLeadNotification(lead, { notifier, store, reportError }));
      }
    },
    // Not in after(): the person sees the thank-you only once this email is sent.
    sendBackup: notifier === undefined ? undefined : (lead) => notifier.sendBackup(lead),
    backupLimiter,
    now: () => new Date(),
    reportError: report,
  });
}
