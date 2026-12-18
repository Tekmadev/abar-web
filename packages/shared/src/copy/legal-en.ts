/**
 * The text of the legal pages, /privacy and /terms, in English.
 *
 * It lives apart from `en` because `en` is one object: every web page that calls `t()` in the
 * browser downloads all of it, and these long texts show only on two pages the server renders.
 * Read it with `tLegal()` from `@tekmadev/abar-shared/copy/legal`, in server code.
 */
export const legalEn = {
  /**
   * The privacy notice at /privacy. A lawyer reviews it before the lead form goes live. Its
   * version is `LEGAL_VERSIONS.privacy` (`legal.ts`): change the text only with a new version
   * and a new `updated` date.
   */
  privacy: {
    metaTitle: 'Privacy',
    title: 'Privacy notice',
    updated: 'Last updated December 12, 2026.',
    intro:
      'This notice explains how {legalName} handles personal information on abar.food before Abar opens, including the restaurant pre-sign-up form: what we collect, why, who handles it, how we protect it, how long we keep it and your rights.',
    audience: 'This site is meant for restaurant owners and managers. It is not aimed at children.',
    termsLink: 'Our terms of use explain what sending the form means.',
    pendingTitle: 'Our privacy notice is being finalised',
    pendingBody: 'Please check back soon.',
    collectTitle: 'What we collect',
    collectBody:
      'When you fill in the restaurant pre-sign-up form, we collect your restaurant name, your name and your email address, and a phone number and city if you give them. We also record the wording you agreed to, the versions of our terms of use and this notice that you accepted, and when you sent the form. With it, we keep how you found us (the website that sent you and any campaign tags in the link you followed), whether you used a phone, tablet or computer, and the language set in your browser. We store these details in our database. We may also email a copy to the Abar team, for example so your request is not lost if the database is unavailable. To stop spam, we use your IP address to limit how often the form can be sent, and keep only a scrambled code made from it, never the address itself.',
    collectEmailsBody:
      'If you email us, we keep your message and our reply so we can answer you and keep track of what you asked.',
    consentTitle: 'Your consent',
    consentBody:
      'We ask only for what we need for the purposes in this notice. By sending the form, you agree that we collect and use your details as this notice describes. Your phone number, your city and the box for news are optional: you can leave them out and still send the form. You can withdraw your consent at any time (see Your rights). We then stop using your details for that purpose, which may mean we can no longer invite you.',
    useTitle: 'How we use it',
    useBody:
      'Right after you send the form, we email you once to confirm we got it. We use your details to email you an invitation to set up Abar for your restaurant and to help you get started. If you ticked the box for news, we also email you news and offers about Abar. We use your phone number only to reach you if an email does not get through, and your city to see where restaurants are waiting for Abar. How you found us tells us which of our efforts reach restaurants.',
    useLimitsBody:
      "We don't sell or rent your information, we don't use it for advertising, and we don't make automated decisions about you. We use it for a new purpose only after telling you and, where the law requires it, asking for your consent again.",
    providersTitle: 'Who else handles it',
    providersBody:
      'Service providers run parts of this site for us, and we share your information with them only so they can provide their service to us. Supabase stores the form in its database in Canada (Montreal), Vercel hosts the website, Resend sends our emails, PostHog counts visits and Sentry receives error reports. Some of them store or process information outside your province and outside Canada, including in the United States, where local law may allow authorities to access it.',
    shareBody:
      "We don't share your information with anyone else, except when the law requires it, such as a court order, or if {legalName} or Abar is sold or merged. In that case the buyer may receive it, and may use it only as this notice describes.",
    visitsTitle: 'When you visit',
    visitsBody:
      "We count page visits, and steps such as opening or sending the form, with PostHog, which keeps a random identifier in your browser's storage instead of a cookie, and we receive error reports through Sentry. Neither receives your name, email address, phone number or anything you type.",
    visitsControlBody:
      "We use no advertising cookies or trackers. If your browser sends a Do Not Track signal, PostHog counts nothing, and you can remove its identifier at any time by clearing this site's data in your browser. Vercel, which hosts the site, keeps short-lived technical logs, including IP addresses, to run and protect it.",
    securityTitle: 'How we protect it',
    securityBody:
      'Your information travels to and from this site over encrypted connections. Only the people at {legalName} who need your details can see them. The website can add a request to our database but cannot read the details back. No system is perfectly secure, but we take reasonable steps to protect your information against loss, theft and access by anyone who should not have it.',
    incidentBody:
      'If a privacy breach involving your information creates a real risk of serious harm to you, we will tell you and report it to the privacy authorities, as the law requires.',
    keepTitle: 'How long we keep it',
    keepBody:
      "If your restaurant doesn't join Abar, we delete your details 24 months after you send the form, or sooner if you ask. We usually delete the scrambled code made from your IP address after two days, and always within a month.",
    keepWithdrawnBody:
      'If you withdraw your consent, we stop contacting you and keep your details only until they are deleted as above, unless you ask us to delete them sooner.',
    rightsTitle: 'Your rights',
    rightsBody:
      'You can ask to see the information we hold about you, to get a copy of it in a common format, to correct it or to delete it, and you can withdraw your consent at any time. Email {contactEmail} or write to {mailingAddress}. We may ask you to confirm who you are. We answer within 30 days, at no cost to you.',
    rightsNewsBody:
      'To stop only the news and offers, reply to any of our emails or write to {contactEmail}.',
    changesTitle: 'Changes to this notice',
    changesBody:
      'If we change this notice, we post the new version here with a new date. If a change affects how we use information you already gave us, we tell you by email before it applies.',
    contactTitle: 'Who to contact',
    contactBody:
      'The person responsible for privacy at {legalName} is {privacyContact}. You can reach them at {contactEmail} or {mailingAddress}.',
    complaintsBody:
      "If you're not satisfied with our answer, you can contact the Office of the Privacy Commissioner of Canada or, in Quebec, the Commission d'accès à l'information.",
  },
  /**
   * The terms of use at /terms, for abar.food before launch and the restaurant pre-sign-up form.
   * A lawyer reviews them before the lead form goes live. Their version is
   * `LEGAL_VERSIONS.terms` (`legal.ts`): change the text only with a new version and a new
   * `updated` date. The legal name ends with a period, so it never ends a sentence here.
   */
  terms: {
    metaTitle: 'Terms',
    title: 'Terms of use',
    updated: 'Last updated December 12, 2026.',
    intro:
      'These terms cover abar.food before Abar opens, including the restaurant pre-sign-up form. By using the site or sending the form, you agree to them.',
    privacyLink: 'Our privacy notice explains how we handle the details you send.',
    pendingTitle: 'Our terms of use are being finalised',
    pendingBody: 'Please check back soon.',
    aboutTitle: 'Who we are',
    aboutBody:
      '{legalName} makes Abar. In these terms, "we", "us" and "our" mean {legalName}, and "you" means the person who uses this site or sends the form.',
    formTitle: 'What sending the form means',
    formBody:
      'Sending the form asks us for an invitation to set up Abar for your restaurant. It does not create an account or buy anything, and it does not commit you or us to working together. There is no fee and no obligation for either of us. Our plans may change: Abar may open later than planned, or not at all.',
    emailsTitle: 'The emails we send',
    emailsBody:
      'Right after you send the form, we email you once to confirm we got it. When Abar opens for restaurants, we email you your invitation, then messages to help you get started. The form asks for your consent to these emails. We may also send you service messages about your request, such as telling you about changes to these terms or our privacy notice. We send you news and offers about Abar only if you tick that box on the form, and you can unsubscribe from them at any time.',
    detailsTitle: 'Your details',
    detailsBody:
      'Please give accurate details, and send the form only for a restaurant you own or have permission to speak for.',
    fairUseTitle: 'Using the site fairly',
    fairUseBody:
      'Please use the site and the form only for what they are for. Do not send the form with a bot, a script or another automated tool, send false or abusive requests, or try to overload, break into or disrupt the site. We may ignore or delete requests that break these terms.',
    contentTitle: 'Our content',
    contentBody:
      "{legalName} or its licensors own this site and its content, including the Abar name and logo and the site's text and design. Please do not copy or reuse them without our permission.",
    liabilityTitle: 'No guarantees',
    liabilityBody:
      'We provide the site as it is, without any promise that it will always be available, free of errors or right for your needs. To the extent the law allows, we are not responsible for any loss or damage that comes from using the site, sending the form, or Abar opening late or not at all. Nothing in these terms limits a right that the law does not allow us to limit.',
    changesTitle: 'Changes to these terms',
    changesBody:
      'We may change these terms. When we do, we post the new terms on this page with a new date. If you sent the form, we may also tell you about the change by email.',
    lawTitle: 'Which law applies',
    lawBody:
      'The laws of Ontario, and the federal laws of Canada that apply there, govern these terms.',
    contactTitle: 'Contact us',
    contactBody:
      'If you have questions about these terms, email us at {contactEmail} or write to us at {mailingAddress}.',
  },
} as const;
