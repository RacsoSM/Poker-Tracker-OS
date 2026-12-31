import { afterEach, expect, it, vi } from 'vitest';

// Una Firestore mínima: solo entiende la consulta que hace `pullRecords`.
const cloud = vi.hoisted(() => ({ docs: [] as { id: string; time: number }[] }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({}) }));
vi.mock('firebase/firestore', () => {
  class Timestamp { constructor(public seconds: number, public nanoseconds: number) {} }
  return {
    Timestamp,
    getFirestore: () => ({}),
    collection: () => ({}),
    documentId: () => '__name__',
    orderBy: (field: string) => ({ orderBy: field }),
    limit: (max: number) => ({ max }),
    startAfter: (time: Timestamp, id?: string) => ({ after: { time: time.seconds, id } }),
    query: (_c: unknown, ...parts: object[]) => ({ order: parts.flatMap((p) => ('orderBy' in p ? [p.orderBy] : [])), ...Object.assign({}, ...parts) }),
    getDocs: async (q: { order: string[]; after: { time: number; id?: string }; max: number }) => {
      expect(q.order).toEqual(['updatedAt', '__name__']);
      const docs = [...cloud.docs]
        .sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1))
        .filter((d) => d.time > q.after.time || (d.time === q.after.time && q.after.id !== undefined && d.id > q.after.id))
        .slice(0, q.max);
      return { docs: docs.map((d) => ({ id: d.id, data: () => ({ kind: 'hand', id: d.id, json: '{}', deleted: false, updatedAt: new Timestamp(d.time, 0) }) })) };
    },
  };
});

afterEach(() => vi.unstubAllEnvs());

it('no se salta registros cuando una página corta un grupo subido a la vez', async () => {
  vi.stubEnv('VITE_FIREBASE_CONFIG', JSON.stringify({ apiKey: 'k', projectId: 'p' }));
  const { createFirestoreRemote } = await import('./firebase');
  // 7 grupos de 3 registros con la misma hora, en páginas de 5.
  cloud.docs = Array.from({ length: 21 }, (_, i) => ({ id: `hand__${String(i).padStart(2, '0')}`, time: 1 + Math.floor(i / 3) }));
  const remote = createFirestoreRemote('u1');
  const got: string[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page = await remote.pullRecords(cursor, 5);
    if (!page.length) break;
    got.push(...page.map((r) => r.id));
    cursor = page[page.length - 1].cursor;
  }
  expect(got).toEqual(cloud.docs.map((d) => d.id));
});
