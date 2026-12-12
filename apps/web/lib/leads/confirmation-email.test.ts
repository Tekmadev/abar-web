/** @vitest-environment node */
import { t } from '@tekmadev/abar-shared/copy';
import { colors } from '@tekmadev/abar-shared/tokens';
import { describe, expect, it, vi } from 'vitest';

import { EMAIL_LOGO } from '@/lib/brand/assets';

import {
  escapeHtml,
  leadConfirmationEmail,
  leadConfirmationMessage,
  sendLeadConfirmation,
} from './confirmation-email';
import { LeadNotifyError } from './resend';

const business = {
  legalName: 'Example Company Inc.',
  mailingAddress: '100 Example Street, Toronto, ON M5V 1A1, Canada',
  contactEmail: 'hello@example.com',
  privacyContact: 'Privacy Officer',
};
const input = { business, siteUrl: 'https://example.com', newsOptIn: false };

describe('leadConfirmationEmail', () => {
  it('confirms the request and says what happens next, in plain text too', () => {
    const email = leadConfirmationEmail(input);
    expect(email.subject).toBe(t('leads.confirmation.subject'));
    expect(email.text.split('\n')).toEqual([
      t('leads.confirmation.title'),
      '',
      t('leads.confirmation.intro'),
      '',
      t('leads.confirmation.nextTitle'),
      `1. ${t('leads.confirmation.next.invitation')}`,
      `2. ${t('leads.confirmation.next.setup')}`,
      `3. ${t('leads.confirmation.next.wait')}`,
      '',
      t('leads.confirmation.questions'),
      '',
      t('leads.confirmation.signoff'),
      '',
      '--',
      t('leads.confirmation.why', { siteHost: 'example.com' }),
      'Example Company Inc., 100 Example Street, Toronto, ON M5V 1A1, Canada',
      t('leads.confirmation.unsubscribe', { contactEmail: 'hello@example.com' }),
      `${t('leads.confirmation.privacyLink')}: https://example.com/privacy`,
      `${t('leads.confirmation.termsLink')}: https://example.com/terms`,
    ]);
  });

  it('mentions news and offers only to someone who ticked the box', () => {
    const news = t('leads.confirmation.news');
    expect(leadConfirmationEmail(input).text).not.toContain(news);
    expect(leadConfirmationEmail(input).html).not.toContain(escapeHtml(news));
    const withNews = leadConfirmationEmail({ ...input, newsOptIn: true });
    expect(withNews.text).toContain(news);
    expect(withNews.html).toContain(escapeHtml(news));
  });

  it('names the sender, the address and how to unsubscribe, and takes replies (CASL)', () => {
    const email = leadConfirmationEmail(input);
    expect(email.replyTo).toBe('hello@example.com');
    expect(email.headers).toEqual({
      'List-Unsubscribe': '<mailto:hello@example.com?subject=unsubscribe>',
    });
    for (const part of [email.text, email.html]) {
      expect(part).toContain('Example Company Inc.');
      expect(part).toContain('100 Example Street, Toronto, ON M5V 1A1, Canada');
      expect(part).toContain('hello@example.com');
    }
    expect(email.html).toContain(
      escapeHtml(t('leads.confirmation.unsubscribe', { contactEmail: 'hello@example.com' })),
    );
  });

  it('shows the PNG logos from the public site, at a third of their size, with alt text', () => {
    const { html } = leadConfirmationEmail({ ...input, siteUrl: 'https://example.com/' });
    for (const tone of ['light', 'dark'] as const) {
      expect(html).toContain(`src="https://example.com${EMAIL_LOGO[tone].src}"`);
    }
    expect(html.match(/<img [^>]*width="141" height="41" alt="Abar"/g)).toHaveLength(2);
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('href="https://example.com/privacy"');
    expect(html).toContain('href="https://example.com/terms"');
  });

  it('is a complete, email-safe English document with a preview line', () => {
    const { html } = leadConfirmationEmail(input);
    expect(html.startsWith('<!DOCTYPE html>\n<html lang="en"')).toBe(true);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('@media (prefers-color-scheme:dark)');
    expect(html).toContain(escapeHtml(t('leads.confirmation.preheader')));
    expect(html).toContain(`<title>${escapeHtml(t('leads.confirmation.subject'))}</title>`);
    // No scripts, forms, web fonts, tracking pixels or remote styles.
    expect(html).not.toMatch(/<script|<form|<link|@import|@font-face|fonts\.googleapis/i);
    expect(html.match(/<img /g)).toHaveLength(2);
  });

  it('keeps the rules Gmail rejects out of the block it needs', () => {
    const { html } = leadConfirmationEmail(input);
    const blocks = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(([, css]) => css ?? '');
    expect(blocks).toHaveLength(3);
    const [layout = '', dark = '', outlook = ''] = blocks;
    expect(layout).toContain('@media screen and (max-width:632px)');
    expect(layout).not.toMatch(/prefers-color-scheme|data-og|supported-color-schemes/);
    expect(dark).toContain('@media (prefers-color-scheme:dark)');
    expect(outlook).toContain('[data-ogsc] .text');
    expect(outlook).toContain('[data-ogsb] .page');
    // Each block stays well under the size Gmail accepts.
    for (const block of blocks) expect(block.length).toBeLessThan(8192);
  });

  it('keeps the logo on a tile Gmail does not darken, which the dark styles remove', () => {
    const { html } = leadConfirmationEmail(input);
    expect(html).toContain(
      `class="logo-tile" style="padding:4px;border-radius:10px;background-color:${colors.bg};background-image:linear-gradient(${colors.bg},${colors.bg})"`,
    );
    expect(html).toContain(
      '.logo-tile{background-color:transparent !important;background-image:none !important}',
    );
  });

  it('uses only token colours', () => {
    const { html } = leadConfirmationEmail({ ...input, newsOptIn: true });
    const tokens = new Set(Object.values(colors).map((color) => color.toUpperCase()));
    const used = html.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
    expect(used.length).toBeGreaterThan(0);
    for (const color of used) expect(tokens).toContain(color.toUpperCase());
  });

  it('escapes every business detail it shows', () => {
    const { html } = leadConfirmationEmail({
      ...input,
      business: {
        ...business,
        legalName: 'A & B <Example> "Co" Inc.',
        contactEmail: 'a&b@example.com',
      },
    });
    expect(html).toContain('A &amp; B &lt;Example&gt; &quot;Co&quot; Inc.');
    expect(html).toContain('a&amp;b@example.com');
    expect(html).not.toContain('<Example>');
  });
});

describe('escapeHtml', () => {
  it('escapes the characters that matter in elements and attributes', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe('leadConfirmationMessage', () => {
  it('goes to the person who sent the form, with replies to the business', () => {
    const email = leadConfirmationEmail(input);
    expect(leadConfirmationMessage('mary@example.com', input)).toEqual({
      to: 'mary@example.com',
      subject: email.subject,
      text: email.text,
      html: email.html,
      replyTo: 'hello@example.com',
      headers: email.headers,
    });
  });
});

describe('sendLeadConfirmation', () => {
  const lead = {
    leadId: '6f1c2a54-3b1e-4c1f-9d2a-1b2c3d4e5f60',
    email: 'mary@example.com',
    newsOptIn: true,
  };

  it('sends one email per lead, with the lead id as the idempotency key', async () => {
    const send = vi.fn(() => Promise.resolve());
    const reportError = vi.fn(() => Promise.resolve());
    await sendLeadConfirmation(lead, {
      send,
      business,
      siteUrl: 'https://example.com',
      reportError,
    });
    expect(send).toHaveBeenCalledExactlyOnceWith(
      leadConfirmationMessage('mary@example.com', { ...input, newsOptIn: true }),
      `confirm-${lead.leadId}`,
    );
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports a failed email without throwing', async () => {
    const failure = new LeadNotifyError('Resend answered 500');
    const reportError = vi.fn(() => Promise.resolve());
    await expect(
      sendLeadConfirmation(lead, {
        send: () => Promise.reject(failure),
        business,
        siteUrl: 'https://example.com',
        reportError,
      }),
    ).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});
