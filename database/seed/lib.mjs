// Shared helpers for seed.mjs and cleanup.mjs.
// Talks to Supabase over REST with the service key, so RLS doesn't apply:
// keep these scripts local and never ship the key to the browser.

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/** Every seeded account uses this email domain; cleanup finds them by it. */
export const SEED_DOMAIN = 'seed.example.com';

const here = dirname(fileURLToPath(import.meta.url));

/** SUPABASE_URL and SUPABASE_SERVICE_KEY from the environment, else backend/.env. */
export function loadEnv() {
  const envFile = resolve(here, '../../backend/.env');
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY (or put them in backend/.env).');
    process.exit(1);
  }
  return { url: url.replace(/\/$/, ''), key };
}

export function client({ url, key }) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  async function call(method, path, body, extra = {}) {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: { ...headers, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} -> ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }

  return {
    /** SELECT; `query` is a PostgREST query string. */
    select: (table, query) => call('GET', `/rest/v1/${table}?${query}`),
    /** INSERT rows, returning them. */
    insert: (table, rows) =>
      rows.length ? call('POST', `/rest/v1/${table}`, rows, { Prefer: 'return=representation' }) : Promise.resolve([]),
    /** INSERT or merge on the primary key / given conflict columns. */
    upsert: (table, rows, onConflict) =>
      call('POST', `/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, rows, {
        Prefer: 'return=representation,resolution=merge-duplicates'
      }),
    /** UPDATE rows matching a PostgREST filter. */
    update: (table, filter, patch) => call('PATCH', `/rest/v1/${table}?${filter}`, patch, { Prefer: 'return=representation' }),
    /** DELETE with a PostgREST filter; returns the deleted rows. */
    remove: (table, filter) => call('DELETE', `/rest/v1/${table}?${filter}`, undefined, { Prefer: 'return=representation' }),
    auth: {
      createUser: body => call('POST', '/auth/v1/admin/users', body),
      deleteUser: id => call('DELETE', `/auth/v1/admin/users/${id}`),
      listUsers: (page = 1) => call('GET', `/auth/v1/admin/users?page=${page}&per_page=200`)
    }
  };
}

/** PostgREST in.(…) list. */
export const inList = ids => `in.(${ids.map(id => `"${id}"`).join(',')})`;

/** Splits a list so URLs stay short. */
export function chunks(list, size = 60) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Small deterministic PRNG, so a dry run shows exactly what --apply writes. */
export function rng(seed = 42) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: list => list[Math.floor(next() * list.length)],
    sample: (list, n) => {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, n);
    }
  };
}
