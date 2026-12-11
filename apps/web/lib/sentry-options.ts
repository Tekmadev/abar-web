/**
 * Sentry options shared by the browser, Node and edge runtimes. Sentry is off unless a DSN
 * is set, and it never sends personal data: no IP addresses, cookies or request bodies.
 */
export function sentryOptions(dsn: string, environment: string | undefined) {
  return {
    dsn,
    environment: environment ?? 'development',
    release: undefined as string | undefined,
    sendDefaultPii: false,
    // Performance sampling stays low on the free plan; errors are always sent.
    tracesSampleRate: environment === 'production' ? 0.1 : 1,
  };
}
