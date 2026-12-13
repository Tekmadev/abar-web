import 'server-only';

/**
 * Sends one email with Resend's REST API (no client library). The lead form uses it for the
 * confirmation each new restaurant gets and for the optional emails to the Abar team.
 *
 * Errors carry the HTTP status only: Resend's error body can quote the request, which holds
 * personal details.
 */

export interface ResendMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where replies go, when it is not the sender. */
  replyTo?: string;
  headers?: Readonly<Record<string, string>>;
}

export interface ResendOptions {
  apiKey: string;
  /** ABAR_EMAIL_FROM, on a domain verified in Resend. */
  from: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Sends `message`. With an idempotency key, Resend sends a retried request only once. Throws
 * `LeadNotifyError` when the email was not accepted.
 */
export type ResendSend = (message: ResendMessage, idempotencyKey?: string) => Promise<void>;

export class LeadNotifyError extends Error {
  override name = 'LeadNotifyError';
}

export function createResendSend({
  apiKey,
  from,
  fetch: fetchImpl = fetch,
  timeoutMs = 10_000,
}: ResendOptions): ResendSend {
  return async ({ to, subject, text, html, replyTo, headers }, idempotencyKey) => {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey === undefined ? {} : { 'Idempotency-Key': idempotencyKey }),
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        ...(html === undefined ? {} : { html }),
        ...(replyTo === undefined ? {} : { reply_to: replyTo }),
        ...(headers === undefined ? {} : { headers }),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new LeadNotifyError(`Resend answered ${String(response.status)}`);
    }
  };
}
