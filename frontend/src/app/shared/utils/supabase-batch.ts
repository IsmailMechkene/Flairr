/** Max ids per `.in()` filter, to keep request URLs well under server limits. */
const IN_CHUNK = 150;

/**
 * `select columns from table where column in (ids)`, split into chunks that
 * run in parallel. `refine` adds extra filters to every chunk's query.
 */
export async function selectIn(
  supabase: any,
  table: string,
  columns: string,
  column: string,
  ids: string[],
  refine: (query: any) => any = q => q
): Promise<any[]> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return [];

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    chunks.push(unique.slice(i, i + IN_CHUNK));
  }

  const results = await Promise.all(
    chunks.map(chunk => refine(supabase.from(table).select(columns).in(column, chunk)))
  );

  const rows: any[] = [];
  for (const { data, error } of results) {
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

/**
 * Collects single-key lookups made close together (for example by every post
 * card in a feed initialising at once) and resolves them with one bulk fetch.
 * Keys missing from the fetched map resolve to `fallback`.
 */
export class Batcher<V> {
  private pending = new Map<string, Array<{ resolve: (v: V) => void; reject: (e: unknown) => void }>>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private fetchMany: (keys: string[]) => Promise<Map<string, V>>,
    private fallback: V,
    private windowMs = 16
  ) {}

  load(key: string): Promise<V> {
    return new Promise<V>((resolve, reject) => {
      const waiters = this.pending.get(key) ?? [];
      waiters.push({ resolve, reject });
      this.pending.set(key, waiters);

      if (!this.timer) {
        this.timer = setTimeout(() => this.flush(), this.windowMs);
      }
    });
  }

  private async flush(): Promise<void> {
    const batch = this.pending;
    this.pending = new Map();
    this.timer = null;

    try {
      const results = await this.fetchMany(Array.from(batch.keys()));
      for (const [key, waiters] of batch) {
        const value = results.has(key) ? results.get(key)! : this.fallback;
        waiters.forEach(w => w.resolve(value));
      }
    } catch (error) {
      for (const waiters of batch.values()) {
        waiters.forEach(w => w.reject(error));
      }
    }
  }
}

/** Splits "scope|id" keys into groups by scope (e.g. by current user id). */
export function groupScopedKeys(keys: string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const key of keys) {
    const sep = key.indexOf('|');
    const scope = key.slice(0, sep);
    const id = key.slice(sep + 1);
    const ids = groups.get(scope) ?? [];
    ids.push(id);
    groups.set(scope, ids);
  }
  return groups;
}
