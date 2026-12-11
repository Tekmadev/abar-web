import { assertEquals } from 'jsr:@std/assert@1';

import { handleHealth } from './handler.ts';

const fixedNow = () => new Date('2026-01-01T12:00:00.000Z');

Deno.test('GET returns ok, the time and no-store', async () => {
  const response = handleHealth(new Request('http://localhost/health'), fixedNow);
  assertEquals(response.status, 200);
  assertEquals(response.headers.get('cache-control'), 'no-store');
  assertEquals(response.headers.get('content-type'), 'application/json; charset=utf-8');
  assertEquals(await response.json(), { status: 'ok', time: '2026-01-01T12:00:00.000Z' });
});

Deno.test('other methods get 405 with an Allow header', async () => {
  const response = handleHealth(new Request('http://localhost/health', { method: 'POST' }), fixedNow);
  assertEquals(response.status, 405);
  assertEquals(response.headers.get('allow'), 'GET, HEAD');
  assertEquals(await response.json(), { error: 'method_not_allowed' });
});
