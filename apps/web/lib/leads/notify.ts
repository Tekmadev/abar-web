import 'server-only';

import { t } from '@tekmadev/abar-shared/copy';

import type { LeadRecord, LeadStore } from './store';

/**
 * The emails to the Abar team about leads, sent with Resend's REST API to
 * ABAR_LEAD_NOTIFY_EMAIL. On Supabase's free plan there are no database backups, so each email
 * carries every detail the person gave, with the consent proof: it is the backup copy.
 *
 * - The new-lead email goes after the response (`after()` in the server action), with the
 *   lead id as the idempotency key, so a retried send never mails twice.
 * - The "not saved" email goes right away, before the form answers, when the database could not
 *   be reached (submit.ts). If it is sent, the lead is safe and the person gets the thank-you.
 *   The database's limits cannot run then, so it has its own (backup-limit.ts).
 *
 * These details go only into these emails and the database: never into logs, error reports or
 * analytics. Errors carry an HTTP status only.
 */

/** Everything the person gave, with the consent proof, the accepted versions, the page and the time. */
export type LeadDetails = Omit<LeadRecord, 'ipHmac'> & {
  /** When the server received the form, ISO 8601 in UTC. */
  submittedAt: string;
};

/** A stored lead: its details and its id in `restaurant_leads`. */
export interface LeadNotice extends LeadDetails {
  leadId: string;
}

export interface LeadNotifier {
  /** The new-lead email for a stored lead. */
  notify(lead: LeadNotice): Promise<void>;
  /** The "not saved" email for a lead the database could not take. */
  sendBackup(lead: LeadDetails): Promise<void>;
}

export class LeadNotifyError extends Error {
  override name = 'LeadNotifyError';
}

export interface LeadEmail {
  subject: string;
  text: string;
}

/** The lines both emails share: every field, then the consent proof and the accepted versions. */
function detailLines(lead: LeadDetails): string[] {
  return [
    t('leads.notification.restaurant', { restaurantName: lead.restaurantName }),
    t('leads.notification.contact', { contactName: lead.contactName }),
    t('leads.notification.email', { email: lead.email }),
    lead.phone === undefined
      ? t('leads.notification.noPhone')
      : t('leads.notification.phone', { phone: lead.phone }),
    lead.city === undefined
      ? t('leads.notification.noCity')
      : t('leads.notification.city', { city: lead.city }),
    lead.news === undefined ? t('leads.notification.newsNo') : t('leads.notification.newsYes'),
    t('leads.notification.language', { locale: lead.locale }),
    t('leads.notification.sent', { time: lead.submittedAt }),
    t('leads.notification.page', { path: lead.sourcePath }),
    t('leads.notification.inviteConsent', {
      version: lead.invite.version,
      sha256: lead.invite.sha256,
    }),
    ...(lead.news === undefined
      ? []
      : [
          t('leads.notification.newsConsent', {
            version: lead.news.version,
            sha256: lead.news.sha256,
          }),
        ]),
    t('leads.notification.terms', { version: lead.accepted.terms }),
    t('leads.notification.privacy', { version: lead.accepted.privacy }),
  ];
}

export function leadNotificationEmail(lead: LeadNotice): LeadEmail {
  return {
    subject: t('leads.notification.subject', { restaurantName: lead.restaurantName }),
    text: [
      t('leads.notification.intro', { restaurantName: lead.restaurantName }),
      '',
      ...detailLines(lead),
      t('leads.notification.lead', { leadId: lead.leadId }),
      '',
      t('leads.notification.where'),
    ].join('\n'),
  };
}

export function leadBackupEmail(lead: LeadDetails): LeadEmail {
  return {
    subject: t('leads.notification.backupSubject', { restaurantName: lead.restaurantName }),
    text: [
      t('leads.notification.backupIntro', { restaurantName: lead.restaurantName }),
      '',
      ...detailLines(lead),
      '',
      t('leads.notification.backupWhat'),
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
  async function send(email: LeadEmail, idempotencyKey?: string) {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey === undefined ? {} : { 'Idempotency-Key': idempotencyKey }),
      },
      body: JSON.stringify({ from, to: [to], ...email }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      // Resend's error body can quote the request, so only the status is kept.
      throw new LeadNotifyError(`Resend answered ${String(response.status)}`);
    }
  }

  return {
    notify: (lead) => send(leadNotificationEmail(lead), `lead-${lead.leadId}`),
    // A lead the database never stored has no id; each one is sent once, right away. There is
    // no idempotency key on purpose: the email carries the time, so a repeat of the same lead
    // would be refused (409) and Resend does not say whether a key from a failed send is kept,
    // so a refusal could not tell "already sent" from "lost". Repeats are bounded by the limits
    // in backup-limit.ts instead.
    sendBackup: (lead) => send(leadBackupEmail(lead)),
  };
}

export interface SendLeadNotificationDeps {
  notifier: Pick<LeadNotifier, 'notify'>;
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
