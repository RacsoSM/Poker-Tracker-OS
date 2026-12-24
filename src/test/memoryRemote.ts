import type { Remote, RemoteImage, RemoteRecord } from '../sync/remote';

/** Una nube en memoria para probar la sincronización. */
export function memoryRemote(): Remote & { records: RemoteRecord[]; images: Map<string, RemoteImage> } {
  const records: RemoteRecord[] = [];
  const images = new Map<string, RemoteImage>();
  let clock = 0;
  return {
    records,
    images,
    async putRecords(rows) {
      for (const r of rows) {
        const i = records.findIndex((x) => x.kind === r.kind && x.id === r.id);
        const next = { ...r, cursor: String(++clock).padStart(8, '0') };
        if (i >= 0) records[i] = next;
        else records.push(next);
      }
    },
    async pullRecords(after, limit) {
      return records.filter((r) => !after || r.cursor > after).sort((a, b) => a.cursor.localeCompare(b.cursor)).slice(0, limit);
    },
    async putImage(id, img) { images.set(id, img); },
    async getImage(id) { return images.get(id) ?? null; },
    async deleteImage(id) { images.delete(id); },
  };
}
