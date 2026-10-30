// DigestDurableObject: one instance per website. Buffers 404 events and flushes
// one digest per window (default 15 min) to every enabled channel for the team.
// SQLite-backed DO (free tier); alarms drive the flush.
import { DurableObject } from 'cloudflare:workers';
import { buildDigest, sendToChannel, type ChannelConfig, type ChannelType, type DigestGroup } from '../lib/notify';
import { getMailer } from '../lib/mailer';
import type { Env } from '../types';

type BufferedEvent = { url: string; ts: number; referrer: string | null };

export class DigestDO extends DurableObject<Env> {
  // Storage: KV-style put/list/delete (works on any DO backend; SQLite storage
  // would also work but isn't typed/enabled consistently in test runs yet).
  private async bufferEvent(ev: { url: string; ts: number; referrer: string | null }): Promise<void> {
    const n = (await this.ctx.storage.get<number>('n')) ?? 0;
    await this.ctx.storage.put(`e:${n}:${ev.ts}`, ev);
    await this.ctx.storage.put('n', n + 1);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/event' && req.method === 'POST') {
      const ev = await req.json<{ url: string; ts?: number; referrer?: string | null }>();
      if (!ev?.url || typeof ev.url !== 'string') return new Response('bad event', { status: 400 });
      await this.bufferEvent({ url: ev.url, ts: ev.ts ?? Date.now(), referrer: ev.referrer ?? null });
      // Ensure a flush alarm exists, honoring the site's digest window. The
      // setting can change between events, so re-arm on every event: keep the
      // earliest deadline so shortening the window takes effect before the
      // old alarm fires.
      const minutes = await this.digestMinutes();
      const deadline = Date.now() + minutes * 60_000;
      const existing = await this.ctx.storage.getAlarm();
      if (existing == null || existing > deadline) await this.ctx.storage.setAlarm(deadline);
      return Response.json({ ok: true });
    }
    if (url.pathname === '/flush' && req.method === 'POST') {
      await this.flush();
      return Response.json({ ok: true });
    }
    if (url.pathname === '/alarm' && req.method === 'GET') {
      return Response.json({ alarm: await this.ctx.storage.getAlarm() });
    }
    if (url.pathname === '/buffer' && req.method === 'GET') {
      return Response.json({ events: [...(await this.ctx.storage.list<BufferedEvent>({ prefix: 'e:' })).keys()].length });
    }
    return new Response('not found', { status: 404 });
  }

  async alarm(): Promise<void> {
    await this.flush();
  }

  private async digestMinutes(): Promise<number> {
    const siteId = this.ctx.id.name;
    if (!siteId) return 15;
    const site = await this.env.DB.prepare('SELECT digest_minutes FROM websites WHERE id = ?')
      .bind(siteId).first<{ digest_minutes: number | null }>();
    return site?.digest_minutes ?? 15;
  }

  private async flush(): Promise<void> {
    // The DO is addressed by name = website id (idFromName in routes).
    const siteId = this.ctx.id.name;
    if (!siteId) return;

    const site = await this.env.DB.prepare(
      'SELECT id, name, notify_enabled, digest_minutes, team_id FROM websites WHERE id = ?',
    ).bind(siteId).first<{ id: string; name: string; notify_enabled: number; digest_minutes: number; team_id: string }>();
    if (!site) return;

    const entries = await this.ctx.storage.list<BufferedEvent>({ prefix: 'e:' });
    const rows = [...entries.values()];
    // Drop the buffer only after knowing alerts are deliverable: with alerts
    // paused there is no digest to send, so keep the events buffered for when
    // notifications come back on (bounded by the 500/hr ingest rate limit).
    if (!rows.length) return;
    if (!site.notify_enabled) return;
    await this.ctx.storage.delete([...entries.keys()]);

    const byUrl = new Map<string, DigestGroup>();
    for (const r of rows) {
      const g = byUrl.get(r.url) ?? { url: r.url, count: 0, lastTs: 0, topReferrer: r.referrer };
      g.count++;
      g.lastTs = Math.max(g.lastTs, r.ts);
      byUrl.set(r.url, g);
    }
    const groups = [...byUrl.values()].sort((a, b) => b.count - a.count).slice(0, 20);
    const digest = buildDigest(site.name, groups, site.digest_minutes || 15);

    const channels = await this.env.DB.prepare(
      'SELECT id, type, config FROM alert_channels WHERE team_id = ? AND enabled = 1',
    ).bind(site.team_id).all<{ id: string; type: ChannelType; config: string }>();
    const mailer = getMailer(this.env);

    for (const ch of channels.results) {
      let config: ChannelConfig;
      try {
        config = JSON.parse(ch.config);
      } catch {
        continue;
      }
      try {
        await sendToChannel(ch.type, config, digest, mailer);
        await this.env.DB.prepare('INSERT INTO alerts (id, website_id, channel_id, summary, sent_at) VALUES (?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), site.id, ch.id, digest.title, Date.now()).run();
      } catch (err) {
        console.error(`digest send failed channel=${ch.id}`, err);
      }
    }
  }
}
