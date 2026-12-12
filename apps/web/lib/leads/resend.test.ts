/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import { createResendSend, LeadNotifyError } from './resend';

function ok() {
  return vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(new Response(JSON.stringify({ id: 'email-id' }), { status: 200 })),
  );
}

function sent(fetch: ReturnType<typeof ok>) {
  const [url, init] = fetch.mock.calls[0] ?? [];
  return {
    url,
    init,
    headers: new Headers(init?.headers),
    body: JSON.parse(typeof init?.body === 'string' ? init.body : 'null') as unknown,
  };
}

const options = { apiKey: 're_example', from: 'Abar <hello@example.com>' };

describe('createResendSend', () => {
  it('posts the email with the key in the Authorization header', async () => {
    const fetch = ok();
    await createResendSend({ ...options, fetch })({
      to: 'mary@example.com',
      subject: 'Subject',
      text: 'Text',
    });
    const { url, init, headers, body } = sent(fetch);
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(headers.get('Authorization')).toBe('Bearer re_example');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.has('Idempotency-Key')).toBe(false);
    expect(body).toEqual({
      from: 'Abar <hello@example.com>',
      to: ['mary@example.com'],
      subject: 'Subject',
      text: 'Text',
    });
  });

  it('adds the HTML, the reply address, the headers and the idempotency key when given', async () => {
    const fetch = ok();
    await createResendSend({ ...options, fetch })(
      {
        to: 'mary@example.com',
        subject: 'Subject',
        text: 'Text',
        html: '<p>Text</p>',
        replyTo: 'team@example.com',
        headers: { 'List-Unsubscribe': '<mailto:team@example.com?subject=unsubscribe>' },
      },
      'confirm-1',
    );
    const { headers, body } = sent(fetch);
    expect(headers.get('Idempotency-Key')).toBe('confirm-1');
    expect(body).toEqual({
      from: 'Abar <hello@example.com>',
      to: ['mary@example.com'],
      subject: 'Subject',
      text: 'Text',
      html: '<p>Text</p>',
      reply_to: 'team@example.com',
      headers: { 'List-Unsubscribe': '<mailto:team@example.com?subject=unsubscribe>' },
    });
  });

  it('reports only the status of a refused email', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response('{"message":"mary@example.com rejected"}', { status: 422 })),
    );
    const error = await createResendSend({ ...options, fetch })({
      to: 'mary@example.com',
      subject: 'Subject',
      text: 'Text',
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LeadNotifyError);
    expect((error as Error).message).toBe('Resend answered 422');
  });
});
