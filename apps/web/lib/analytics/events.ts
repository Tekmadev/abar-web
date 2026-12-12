/**
 * Every product analytics event Abar sends, with its properties. Adding an event means adding
 * it here and to docs/ANALYTICS.md in the same pull request. Never put names, phone numbers,
 * emails or free text that a person typed into event properties.
 */
export interface AnalyticsEvents {
  /** The dev component gallery switched theme (W0 smoke test for the pipeline). */
  dev_gallery_theme_changed: { theme: string };
  /** The restaurant pre-sign-up form was opened by the person ("I'm interested"). */
  lead_form_opened: Record<string, never>;
  /** The person first typed or ticked something in the form. Once per page load. */
  lead_form_started: Record<string, never>;
  /** The person sent the form (with JavaScript; without it, nothing is tracked). */
  lead_form_submitted: Record<string, never>;
  /**
   * What sending the form gave. `fields`: the names of the fields to fix (never what was in
   * them), only for `invalid`.
   */
  lead_form_result: {
    outcome: 'success' | 'invalid' | 'rate_limited' | 'error' | 'offline';
    fields?: string[];
  };
}

export type AnalyticsEventName = keyof AnalyticsEvents;
