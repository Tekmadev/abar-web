import 'server-only';

import type { CompleteBusinessDetails } from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';
import {
  colors,
  fontFamilies,
  fontWeights,
  layout,
  radius,
  space,
  type TypeStyle,
  typography,
} from '@tekmadev/abar-shared/tokens';

import { EMAIL_LOGO } from '@/lib/brand/assets';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

import type { ResendMessage, ResendSend } from './resend';

/**
 * The email each new restaurant gets right after sending the form (copy `leads.confirmation`).
 *
 * - Sent once per lead, for a lead the database has just created: never for a repeat of the
 *   same address, never when the lead was not stored. The lead id is the idempotency key.
 * - It never repeats what the person typed (names, restaurant, city): anyone can type any
 *   address into the form, and the email must not carry their words to someone else.
 * - Replies go to the business's contact email. It names the sender, the mailing address and
 *   the contact email, says how to unsubscribe, and has a `List-Unsubscribe` header (CASL).
 * - Built for email clients: tables, inline styles, a column up to 600 px wide that narrows on
 *   phones, a PNG logo (no SVG in Gmail or Outlook), no web fonts, images or links that track,
 *   and a dark version for clients that follow the system setting (Apple Mail, Outlook). The
 *   plain-text part says the same.
 *
 * Colours, type and spacing come from the shared tokens.
 */

export interface ConfirmationEmailInput {
  business: CompleteBusinessDetails;
  /** The public site, for example `https://abar.food`: the logo and the links point there. */
  siteUrl: string;
  /** The person ticked the news box. */
  newsOptIn: boolean;
}

export interface ConfirmationEmail {
  subject: string;
  text: string;
  html: string;
  replyTo: string;
  headers: Readonly<Record<string, string>>;
}

/** HTML-escapes text for an element or a double-quoted attribute. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Emails need units on every size: the token numbers are pixels. */
const px = (value: number) => `${String(value)}px`;

/** Font stacks: the brand fonts when installed, then each platform's system font. */
const SYSTEM_FONTS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const HEADING_FONT = `'${fontFamilies.heading.name}', ${SYSTEM_FONTS}`;
const BODY_FONT = `'${fontFamilies.body.name}', ${SYSTEM_FONTS}`;

function type(style: TypeStyle): string {
  const family = style.fontFamily === 'heading' ? HEADING_FONT : BODY_FONT;
  return [
    `font-family:${family}`,
    `font-size:${px(style.fontSize)}`,
    `line-height:${px(style.lineHeight)}`,
    `font-weight:${String(style.fontWeight)}`,
    `letter-spacing:${px(style.letterSpacing)}`,
  ].join(';');
}

// allow-hardcoded-style: the column's widest size; 600 px is the usual one in email clients.
const COLUMN_WIDTH = 600;
// allow-hardcoded-style: below the column width plus the page margins, the margins shrink.
const NARROW_SCREEN = 632;
/** The logo shows at a third of the PNG's size, sharp on high-density screens. */
const LOGO_WIDTH = Math.round(EMAIL_LOGO.light.width / 3);
const LOGO_HEIGHT = Math.round(EMAIL_LOGO.light.height / 3);
const STEP_BADGE = space.xl + space.xs;

/**
 * The email's style blocks. Gmail drops a whole block over a rule it rejects, so each kind of
 * rule has its own block, the one Gmail uses first:
 * - smaller margins on phones;
 * - dark colours for clients that follow the system setting (Apple Mail, Outlook for Mac and
 *   phones);
 * - the same for Outlook.com, which marks its dark mode with `data-ogsc`/`data-ogsb`.
 * Gmail's apps make their own dark version instead: see `logo()`.
 */
function styleBlocks(): string[] {
  const dark = {
    page: colors.ink,
    card: colors.ink,
    border: colors.muted,
    text: colors.bg,
    muted: colors.line,
    badge: colors.brand,
    badgeText: colors.onBrand,
  };
  const rules = (prefix: string) =>
    [
      `${prefix}.page{background-color:${dark.page} !important}`,
      `${prefix}.card{background-color:${dark.card} !important;border-color:${dark.border} !important}`,
      `${prefix}.text{color:${dark.text} !important}`,
      `${prefix}.muted{color:${dark.muted} !important}`,
      `${prefix}.link{color:${dark.text} !important}`,
      `${prefix}.badge{background-color:${dark.badge} !important;color:${dark.badgeText} !important}`,
      `${prefix}.logo-tile{background-color:transparent !important;background-image:none !important}`,
      `${prefix}.logo-light{display:none !important;max-height:0 !important;overflow:hidden !important}`,
      `${prefix}.logo-dark{display:block !important;max-height:none !important}`,
    ].join('\n');
  return [
    [
      'body{margin:0;padding:0;width:100% !important;-webkit-text-size-adjust:100%}',
      'table{border-collapse:collapse}',
      'img{border:0;outline:none;text-decoration:none}',
      `@media screen and (max-width:${px(NARROW_SCREEN)}){`,
      `.card-cell{padding:${px(space.xl)} ${px(space.lg)} !important}`,
      `.page-cell{padding:${px(space.lg)} ${px(space.md)} !important}`,
      '}',
    ].join('\n'),
    [
      ':root{color-scheme:light dark;supported-color-schemes:light dark}',
      '@media (prefers-color-scheme:dark){',
      rules(''),
      '}',
    ].join('\n'),
    [rules('[data-ogsc] '), rules('[data-ogsb] ')].join('\n'),
  ];
}

function link(url: string, label: string): string {
  return `<a class="link muted" href="${escapeHtml(url)}" style="color:${colors.muted};text-decoration:underline">${escapeHtml(label)}</a>`;
}

function paragraph(text: string, style: TypeStyle, extra = ''): string {
  return `<p class="text" style="margin:0 0 ${px(space.lg)};color:${colors.ink};${type(style)}${extra}">${escapeHtml(text)}</p>`;
}

function step(number: number, text: string): string {
  const badge = [
    `width:${px(STEP_BADGE)}`,
    `height:${px(STEP_BADGE)}`,
    `line-height:${px(STEP_BADGE)}`,
    `border-radius:${px(STEP_BADGE)}`,
    `background-color:${colors.brandSoft}`,
    `color:${colors.brand}`,
    `text-align:center`,
    `font-family:${HEADING_FONT}`,
    `font-size:${px(typography.small.fontSize)}`,
    `font-weight:${String(fontWeights.extrabold)}`,
  ].join(';');
  return [
    '<tr>',
    `<td valign="top" style="padding:0 ${px(space.md)} ${px(space.md)} 0;width:${px(STEP_BADGE)}">`,
    `<div class="badge" style="${badge}">${String(number)}</div>`,
    '</td>',
    `<td valign="top" class="text" style="padding:${px(space.xs / 2)} 0 ${px(space.md)};color:${colors.ink};${type(typography.body)}">${escapeHtml(text)}</td>`,
    '</tr>',
  ].join('');
}

/**
 * The logo, linked to the site. Clients with a dark mode the styles reach get the light-on-dark
 * version. Gmail's apps instead turn light colours dark on their own but leave pictures alone,
 * which would put the dark wordmark on a dark page: the logo sits on a tile of the page colour,
 * painted as a background image too, which those apps keep. In light mode the tile does not show.
 */
function logo(siteUrl: string, alt: string): string {
  const image = (tone: 'light' | 'dark', css: string) =>
    `<img class="logo-${tone}" src="${escapeHtml(`${siteUrl}${EMAIL_LOGO[tone].src}`)}" width="${String(LOGO_WIDTH)}" height="${String(LOGO_HEIGHT)}" alt="${escapeHtml(alt)}" style="${css}">`;
  const tile = [
    `padding:${px(space.xs)}`,
    `border-radius:${px(radius.logo)}`,
    `background-color:${colors.bg}`,
    `background-image:linear-gradient(${colors.bg},${colors.bg})`,
  ].join(';');
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>',
    `<td class="logo-tile" style="${tile}">`,
    `<a href="${escapeHtml(siteUrl)}" style="display:block;text-decoration:none">`,
    image('light', `display:block;width:${px(LOGO_WIDTH)};height:${px(LOGO_HEIGHT)}`),
    // Hidden unless the dark styles show it. mso-hide keeps it out of Outlook for Windows.
    '<!--[if !mso]><!-->',
    image(
      'dark',
      `display:none;max-height:0;overflow:hidden;width:${px(LOGO_WIDTH)};height:${px(LOGO_HEIGHT)};mso-hide:all`,
    ),
    '<!--<![endif]-->',
    '</a>',
    '</td>',
    '</tr></table>',
  ].join('');
}

export function leadConfirmationEmail({
  business,
  siteUrl,
  newsOptIn,
}: ConfirmationEmailInput): ConfirmationEmail {
  const site = siteUrl.replace(/\/+$/, '');
  const siteHost = new URL(site).host;
  const privacyUrl = `${site}${PRIVACY_PATH}`;
  const termsUrl = `${site}${TERMS_PATH}`;

  const copy = {
    subject: t('leads.confirmation.subject'),
    preheader: t('leads.confirmation.preheader'),
    title: t('leads.confirmation.title'),
    intro: t('leads.confirmation.intro'),
    nextTitle: t('leads.confirmation.nextTitle'),
    next: [
      t('leads.confirmation.next.invitation'),
      t('leads.confirmation.next.setup'),
      t('leads.confirmation.next.wait'),
    ],
    news: newsOptIn ? t('leads.confirmation.news') : undefined,
    questions: t('leads.confirmation.questions'),
    signoff: t('leads.confirmation.signoff'),
    why: t('leads.confirmation.why', { siteHost }),
    sender: t('leads.confirmation.sender', {
      legalName: business.legalName,
      mailingAddress: business.mailingAddress,
    }),
    unsubscribe: t('leads.confirmation.unsubscribe', { contactEmail: business.contactEmail }),
    privacy: t('leads.confirmation.privacyLink'),
    terms: t('leads.confirmation.termsLink'),
  };

  const text = [
    copy.title,
    '',
    copy.intro,
    '',
    copy.nextTitle,
    ...copy.next.map((line, index) => `${String(index + 1)}. ${line}`),
    '',
    ...(copy.news === undefined ? [] : [copy.news, '']),
    copy.questions,
    '',
    copy.signoff,
    '',
    '--',
    copy.why,
    copy.sender,
    copy.unsubscribe,
    t('leads.confirmation.linkText', { label: copy.privacy, url: privacyUrl }),
    t('leads.confirmation.linkText', { label: copy.terms, url: termsUrl }),
  ].join('\n');

  const footerStyle = `margin:0 0 ${px(space.sm)};color:${colors.muted};${type(typography.caption)}`;
  const footer = (content: string) => `<p class="muted" style="${footerStyle}">${content}</p>`;

  const html = [
    '<!DOCTYPE html>',
    '<html lang="en" xmlns="http://www.w3.org/1999/xhtml">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="x-apple-disable-message-reformatting">',
    '<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">',
    '<meta name="color-scheme" content="light dark">',
    '<meta name="supported-color-schemes" content="light dark">',
    `<title>${escapeHtml(copy.subject)}</title>`,
    ...styleBlocks().map((block) => `<style>\n${block}\n</style>`),
    '</head>',
    `<body class="page" style="margin:0;padding:0;background-color:${colors.bg}">`,
    // The line inbox lists show after the subject. The spacers keep them from filling it with
    // the start of the email.
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(copy.preheader)}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>`,
    `<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${colors.bg}">`,
    '<tr>',
    `<td align="center" class="page-cell" style="padding:${px(space.xxl)} ${px(space.lg)}">`,
    // The column is fluid up to its width, so it fits a phone even where styles are dropped.
    // Outlook for Windows ignores max-width: a fixed table holds it there.
    `<!--[if mso]><table role="presentation" width="${String(COLUMN_WIDTH)}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->`,
    `<table role="presentation" class="column" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${px(COLUMN_WIDTH)};border-collapse:separate;border-spacing:0">`,
    // Logo
    '<tr>',
    `<td style="padding:0 0 ${px(space.xl)}">${logo(site, t('leads.confirmation.logoAlt'))}</td>`,
    '</tr>',
    // Card. The column table keeps its borders separate: collapsed borders lose their rounding.
    '<tr>',
    `<td class="card card-cell" style="background-color:${colors.surface};border:${px(layout.hairline)} solid ${colors.line};border-radius:${px(radius.card)};padding:${px(space.xxl)}">`,
    // A short tomato bar above the title, the brand's accent. Font size 0 keeps Outlook from
    // making it a line tall.
    `<div style="width:${px(space.xxl + space.sm)};height:${px(space.xs)};margin:0 0 ${px(space.lg)};background-color:${colors.brand};border-radius:${px(space.xs)};font-size:0;line-height:0">&nbsp;</div>`,
    `<h1 class="text" style="margin:0 0 ${px(space.md)};color:${colors.ink};${type(typography.h1)}">${escapeHtml(copy.title)}</h1>`,
    paragraph(copy.intro, typography.body, `;margin-bottom:${px(space.xl)}`),
    `<h2 class="text" style="margin:0 0 ${px(space.md)};color:${colors.ink};${type(typography.h3)}">${escapeHtml(copy.nextTitle)}</h2>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${px(space.lg)}">`,
    ...copy.next.map((line, index) => step(index + 1, line)),
    '</table>',
    ...(copy.news === undefined ? [] : [paragraph(copy.news, typography.body)]),
    paragraph(copy.questions, typography.body),
    paragraph(
      copy.signoff,
      typography.body,
      `;margin-bottom:0;font-weight:${String(fontWeights.semibold)}`,
    ),
    '</td>',
    '</tr>',
    // Footer
    '<tr>',
    `<td style="padding:${px(space.xl)} ${px(space.sm)} 0">`,
    footer(escapeHtml(copy.why)),
    footer(escapeHtml(copy.sender)),
    footer(escapeHtml(copy.unsubscribe)),
    footer(`${link(privacyUrl, copy.privacy)} &nbsp;&middot;&nbsp; ${link(termsUrl, copy.terms)}`),
    '</td>',
    '</tr>',
    '</table>',
    '<!--[if mso]></td></tr></table><![endif]-->',
    '</td>',
    '</tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');

  return {
    subject: copy.subject,
    text,
    html,
    replyTo: business.contactEmail,
    headers: {
      'List-Unsubscribe': `<mailto:${business.contactEmail}?subject=unsubscribe>`,
    },
  };
}

/** The confirmation as a Resend message to the person who sent the form. */
export function leadConfirmationMessage(to: string, input: ConfirmationEmailInput): ResendMessage {
  const { subject, text, html, replyTo, headers } = leadConfirmationEmail(input);
  return { to, subject, text, html, replyTo, headers };
}

export interface SendLeadConfirmationDeps {
  send: ResendSend;
  business: CompleteBusinessDetails;
  siteUrl: string;
  reportError: (error: unknown) => Promise<void>;
}

/** Emails the confirmation for a newly stored lead. Failures are reported, never thrown. */
export async function sendLeadConfirmation(
  lead: { leadId: string; email: string; newsOptIn: boolean },
  { send, business, siteUrl, reportError }: SendLeadConfirmationDeps,
): Promise<void> {
  try {
    await send(
      leadConfirmationMessage(lead.email, { business, siteUrl, newsOptIn: lead.newsOptIn }),
      `confirm-${lead.leadId}`,
    );
  } catch (error) {
    await reportError(error);
  }
}
