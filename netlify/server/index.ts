import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { Config } from '@netlify/server';
import { getDb } from '../../db/index.js';
import { progressEntries } from '../../db/schema.js';
import { lessons, routine } from '../../public/catalog.mjs';

const cookieName = 'krar_learner';
const headers = { 'Cache-Control': 'private, no-store' };
const lessonIds = new Set(lessons.map((lesson) => lesson.id));
const steps = new Map(routine.map((step) => [step.id, step.minutes]));

function json(data: unknown, status = 200, cookie?: string) {
  return Response.json(data, { status, headers: cookie ? { ...headers, 'Set-Cookie': cookie } : headers });
}

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const config: Config = { path: '/api/progress' };

export default async function handle(request: Request) {
  if (new URL(request.url).pathname !== '/api/progress') return json({ error: 'Not found.' }, 404);
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);

  const existing = request.headers.get('cookie')?.match(/(?:^|;\s*)krar_learner=([a-f0-9]{64})(?=;|$)/)?.[1];
  if (request.method === 'POST' && (!existing || request.headers.get('sec-fetch-site') === 'cross-site')) {
    return json({ error: 'Open your progress page before saving.' }, 403);
  }
  const session = existing ?? randomBytes(32).toString('hex');
  const learner = createHash('sha256').update(session).digest('hex');

  try {
    const db = getDb();
    if (request.method === 'GET') {
      const entries = existing ? await db.select({ kind: progressEntries.kind, item: progressEntries.item, day: progressEntries.day, minutes: progressEntries.minutes, note: progressEntries.note })
        .from(progressEntries).where(eq(progressEntries.learner, learner)).orderBy(desc(progressEntries.createdAt)) : [];
      const secure = new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
      const cookie = `${cookieName}=${session}; Path=/; SameSite=Lax; HttpOnly; Max-Age=31536000${secure ? '; Secure' : ''}`;
      return json({ entries }, 200, cookie);
    }

    if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Expected JSON.' }, 415);
    const payload = await request.text();
    if (payload.length > 5000) return json({ error: 'Entry is too long.' }, 413);
    let input;
    try { input = JSON.parse(payload); } catch { return json({ error: 'Invalid entry.' }, 400); }
    if (!input || !isDay(input.day) || typeof input.id !== 'string') return json({ error: 'Invalid entry.' }, 400);

    const { kind, id, day, done } = input;
    let item = id;
    let minutes = 0;
    let note = '';
    if (kind === 'step' && steps.has(id) && typeof done === 'boolean') {
      item = `${day}:${id}`;
      minutes = steps.get(id)!;
    } else if (kind === 'lesson' && lessonIds.has(id) && typeof done === 'boolean') {
      minutes = 0;
    } else if (kind === 'log' && /^[a-f0-9-]{36}$/.test(id) && Number.isInteger(input.minutes) && input.minutes >= 1 && input.minutes <= 300 && typeof input.note === 'string' && input.note.length <= 350) {
      minutes = input.minutes;
      note = input.note.trim();
    } else {
      return json({ error: 'Invalid practice entry.' }, 400);
    }

    if (kind !== 'log' && !done) {
      await db.delete(progressEntries).where(and(eq(progressEntries.learner, learner), eq(progressEntries.kind, kind), eq(progressEntries.item, item)));
      return json({ removed: item });
    }
    await db.insert(progressEntries).values({ learner, kind, item, day, minutes, note }).onConflictDoNothing();
    return json({ entry: { kind, item, day, minutes, note } });
  } catch {
    return json({ error: 'Progress is temporarily unavailable. Please try again.' }, 503);
  }
}
