/**
 * Feature gating (build plan section 3, "Tiers").
 *
 * The MVP has no pricing tiers: every restaurant gets every feature. Call `hasFeature`
 * at every point where a paywall could exist later, so tiers can be added by changing
 * this one function, without redesigning screens. The database has a matching
 * `has_feature()` SQL function (phase W1).
 */
export const FEATURES = [
  'ai_menu_chat',
  'ai_menu_import',
  'ai_theme',
  'ordering',
  'kitchen_printer',
  'automations',
  'sms_messages',
  'push_messages',
  'loyalty_points',
  'referrals',
  'campaigns',
  'advanced_analytics',
  'multi_location',
  'pos_integration',
] as const;

export type Feature = (typeof FEATURES)[number];

/** The minimum a caller must know about the restaurant. More fields can be added later. */
export interface FeatureSubject {
  readonly id: string;
}

export function isFeature(value: string): value is Feature {
  return (FEATURES as readonly string[]).includes(value);
}

/**
 * Whether `restaurant` may use `feature`. Always `true` in the MVP.
 * Unknown features are a programming error and throw, so typos are caught in tests.
 */
export function hasFeature(
  _restaurant: FeatureSubject | null | undefined,
  feature: Feature,
): boolean {
  if (!isFeature(feature)) {
    throw new Error(`Unknown feature: ${String(feature)}`);
  }
  return true;
}
