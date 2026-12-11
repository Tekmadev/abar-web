import { json, methodNotAllowed } from '../_shared/http.ts';

/** Liveness check for the Edge Functions runtime. Returns no data about the project. */
export function handleHealth(request: Request, now: () => Date = () => new Date()): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowed(['GET', 'HEAD']);
  }
  return json({ status: 'ok', time: now().toISOString() });
}
