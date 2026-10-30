import { SELF, env } from 'cloudflare:test';
import { beforeAll, expect, test } from 'vitest';

let cookie = '';
beforeAll(async () => {
  const r = await SELF.fetch('http://localhost/auth/magic', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'domains@example.com' }),
  });
  const { devLink } = await r.json();
  const v = await SELF.fetch(devLink, { redirect: 'manual' });
  cookie = (v.headers.get('set-cookie') ?? '').split(';')[0];
});

test('junk domains are rejected, real ones accepted', async () => {
  const h = { 'Content-Type': 'application/json', cookie };
  await SELF.fetch('http://localhost/api/teams', { method: 'POST', headers: h, body: JSON.stringify({ name: 'D' }) });
  for (const domain of ['https', '..', '-', 'x', 'https://', 'example .com']) {
    const r = await SELF.fetch('http://localhost/api/sites', {
      method: 'POST', headers: h, body: JSON.stringify({ name: 'J', domain }),
    });
    expect([domain, r.status]).toEqual([domain, 400]);
  }
  for (const [i, domain] of ['example.com', 'sub.example.co.uk', 'localhost:8321', '192.168.1.5:8080', 'https://example.com/blog'].entries()) {
    // one team per site so the team site quota never interferes
    const t = await (await SELF.fetch('http://localhost/api/teams', { method: 'POST', headers: h, body: JSON.stringify({ name: `T${i}` }) })).json() as any;
    const r = await SELF.fetch('http://localhost/api/sites', {
      method: 'POST', headers: h, body: JSON.stringify({ name: 'J', domain, teamId: t.team.id }),
    });
    expect([domain, r.status]).toEqual([domain, 201]);
    // 'https://example.com/blog' must monitor the host, dropping the path
    if (domain.includes('/blog')) {
      const body = await r.json() as any;
      expect(body.site.domain).toBe('example.com');
    }
  }
});
