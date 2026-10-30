// The digest DO must arm its flush alarm from the site's digest_minutes
// setting, not a hard-coded 15 minutes. Exercised end-to-end through the
// public /api/track path so the DO runs the same code production does.
import { SELF, env } from 'cloudflare:test';
import { beforeAll, expect, test } from 'vitest';

let siteId = '';
let siteKey = '';

beforeAll(async () => {
  const r = await SELF.fetch('http://localhost/auth/magic', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'digest-window@example.com' }),
  });
  const { devLink } = await r.json();
  const v = await SELF.fetch(devLink, { redirect: 'manual' });
  const cookie = (v.headers.get('set-cookie') ?? '').split(';')[0];
  const h = { 'Content-Type': 'application/json', cookie };
  const team = await (await SELF.fetch('http://localhost/api/teams', { method: 'POST', headers: h, body: JSON.stringify({ name: 'DW' }) })).json() as any;
  const site = await (await SELF.fetch('http://localhost/api/sites', {
    method: 'POST', headers: h, body: JSON.stringify({ name: 'DW', domain: 'dw.test' }),
  })).json() as any;
  siteId = site.site.id;
  siteKey = site.site.site_key;
});

test('alarm is armed from digest_minutes', async () => {
  const ns = env as any;
  const stub = ns.DIGEST.get(ns.DIGEST.idFromName(siteId)) as DurableObjectStub;
  // drain anything buffered, then set a distinctive window
  await stub.fetch('https://digest/flush', { method: 'POST' });
  await env.DB.prepare('UPDATE websites SET digest_minutes = 120 WHERE id = ?').bind(siteId).run();

  const t0 = Date.now();
  const t = await SELF.fetch('http://localhost/api/track', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteKey, url: 'https://dw.test/a' }),
  });
  expect(t.status).toBe(200);

  // waitUntil delivers the DO event asynchronously; poll for the alarm
  let alarm: number | null = null;
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 50));
    alarm = ((await (await stub.fetch('https://digest/alarm')).json()) as any).alarm;
    if (alarm != null) break;
  }
  expect(alarm).not.toBeNull();
  const minutesAway = (alarm! - t0) / 60_000;
  expect(minutesAway).toBeGreaterThan(118);
  expect(minutesAway).toBeLessThan(121);
});

test('paused alerts keep events buffered, not deleted', async () => {
  await env.DB.prepare('UPDATE websites SET notify_enabled = 0 WHERE id = ?').bind(siteId).run();
  const ns = env as any;
  const stub = ns.DIGEST.get(ns.DIGEST.idFromName(siteId));
  await stub.fetch('https://digest/flush', { method: 'POST' });
  const t = await SELF.fetch('http://localhost/api/track', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteKey, url: 'https://dw.test/paused-a' }),
  });
  expect(t.status).toBe(200);
  // wait for waitUntil to deliver the event to the DO
  let buffered = 0;
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 50));
    await stub.fetch('https://digest/flush', { method: 'POST' });
    buffered = ((await (await stub.fetch('https://digest/buffer')).json()) as any).events;
    if (buffered) break;
  }
  expect(buffered).toBeGreaterThan(0);
  // and the flush while paused must not have deleted them
  const after = ((await (await stub.fetch('https://digest/buffer')).json()) as any).events;
  expect(after).toBe(buffered);
});
