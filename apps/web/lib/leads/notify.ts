import 'server-only';

import { t } from '@tekmadev/abar-shared/copy';

import type { LeadStore } from './store';

/**
 * The founder's email about each new lead, sent with Resend's REST API after the response
 * (`after()` in the server action). It holds as little personal data as works: the
 * restaurant, the contact's name and the city, never the email address or phone number.
 * The lead id is the idempotency key, so a retried send never mails twice.
 */

export interface LeadNotice {
  leadId: string;
  restaurantName: string;
  contactName: string;
  city?: string;
}

export interface LeadNotifier {
  notify(lead: LeadNotice): Promise<void>;
}

export class LeadNotifyError extends Error {
  override name = 'LeadNotifyError';
}

export function leadNotificationEmail(lead: LeadNotice): { subject: string; text: string } {
  return {
    subject: t('leads.notification.subject', { restaurantName: lead.restaurantName }),
    text: [
      t('leads.notification.intro', { restaurantName: lead.restaurantName }),
      '',
      t('leads.notification.contact', { contactName: lead.contactName }),
      lead.city === undefined
        ? t('leads.notification.noCity')
        : t('leads.notification.city', { city: lead.city }),
      t('leads.notification.lead', { leadId: lead.leadId }),
      '',
      t('leads.notification.where'),
    ].join('\n'),
  };
}

export interface ResendNotifierOptions {
  apiKey: string;
  /** ABAR_EMAIL_FROM, on a domain verified in Resend. */
  from: string;
  /** ABAR_LEAD_NOTIFY_EMAIL */
  to: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export function createResendNotifier({
  apiKey,
  from,
  to,
  fetch: fetchImpl = fetch,
  timeoutMs = 10_000,
}: ResendNotifierOptions): LeadNotifier {
  return {
    async notify(lead) {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `lead-${lead.leadId}`,
        },
        body: JSON.stringify({ from, to: [to], ...leadNotificationEmail(lead) }),
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        // Resend's error body can quote the request, so only the status is kept.
        throw new LeadNotifyError(`Resend answered ${String(response.status)}`);
      }
    },
  };
}

export interface SendLeadNotificationDeps {
  notifier: LeadNotifier;
  store: Pick<LeadStore, 'markNotified'>;
  reportError: (error: unknown) => Promise<void>;
}

/** Sends the email, then records `notified_at`. Failures are reported, never thrown. */
export async function sendLeadNotification(
  lead: LeadNotice,
  { notifier, store, reportError }: SendLeadNotificationDeps,
): Promise<void> {
  try {
    await notifier.notify(lead);
  } catch (error) {
    await reportError(error);
    return;
  }
  try {
    await store.markNotified(lead.leadId);
  } catch (error) {
    await reportError(error);
  }
}
