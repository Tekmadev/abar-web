/**
 * Every product analytics event Abar sends, with its properties. Adding an event means adding
 * it here and to docs/ANALYTICS.md in the same pull request. Never put names, phone numbers,
 * emails or free text that a person typed into event properties.
 */
export interface AnalyticsEvents {
  /** The dev component gallery switched theme (W0 smoke test for the pipeline). */
  dev_gallery_theme_changed: { theme: string };
}

export type AnalyticsEventName = keyof AnalyticsEvents;
