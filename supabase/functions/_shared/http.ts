/** A JSON response that is never cached. */
export function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(body), { ...init, headers });
}

/** 405 for any method a function does not accept. */
export function methodNotAllowed(allowed: readonly string[]): Response {
  return json({ error: 'method_not_allowed' }, { status: 405, headers: { allow: allowed.join(', ') } });
}
