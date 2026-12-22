import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { canPickFolder, forgetFolder, pickFolder, getSavedFolder, rememberFolder, writeBatches, zipBatches, type DirHandleLike, type FolderBatch } from './saveToFolder';

const PNG = new Uint8Array([137, 80, 78, 71]);

/** Carpeta en memoria con la forma de FileSystemDirectoryHandle. */
function memDir(name: string, tree: Map<string, unknown> = new Map()): DirHandleLike & { tree: Map<string, unknown> } {
  return {
    name,
    tree,
    async getDirectoryHandle(n, opts) {
      if (!tree.has(n)) {
        if (!opts?.create) throw new DOMException('no', 'NotFoundError');
        tree.set(n, memDir(n));
      }
      return tree.get(n) as DirHandleLike;
    },
    async getFileHandle(n) {
      return {
        async createWritable() {
          const parts: (Blob | string)[] = [];
          return {
            async write(d) { parts.push(d); },
            async close() { tree.set(n, await new Blob(parts).text()); },
          };
        },
      };
    },
    async removeEntry(n) {
      if (!tree.delete(n)) throw new DOMException('no', 'NotFoundError');
    },
  };
}

const batches: FolderBatch[] = [
  { folder: '2026-12-18-tanda-1', text: 'resumen 1', images: [{ image: { bytes: PNG, mime: 'image/png' } as never, name: 'mano-01' }] },
  { folder: '2026-12-18-tanda-2', text: 'resumen 2', images: [] },
];

describe('guardar tandas en carpeta', () => {
  it('escribe una subcarpeta por tanda con analisis.txt y las capturas', async () => {
    const root = memDir('tandas');
    expect(await writeBatches(root, batches)).toEqual(['2026-12-18-tanda-1', '2026-12-18-tanda-2']);
    const t1 = (root.tree.get('2026-12-18-tanda-1') as ReturnType<typeof memDir>).tree;
    expect(t1.get('analisis.txt')).toBe('resumen 1');
    expect(t1.has('mano-01.png')).toBe(true);
  });

  it('al volver a guardar vacía la subcarpeta: no quedan capturas viejas', async () => {
    const root = memDir('tandas');
    await writeBatches(root, batches);
    await writeBatches(root, [{ ...batches[0]!, images: [] }]);
    const t1 = (root.tree.get('2026-12-18-tanda-1') as ReturnType<typeof memDir>).tree;
    expect([...t1.keys()]).toEqual(['analisis.txt']);
  });

  it('sin acceso a carpetas, arma un zip con la misma estructura', () => {
    const files = unzipSync(zipBatches(batches));
    expect(Object.keys(files).filter((k) => !k.endsWith('/')).sort()).toEqual([
      '2026-12-18-tanda-1/analisis.txt', '2026-12-18-tanda-1/mano-01.png', '2026-12-18-tanda-2/analisis.txt',
    ]);
    expect(strFromU8(files['2026-12-18-tanda-2/analisis.txt']!)).toBe('resumen 2');
  });

  it('detecta si el navegador deja elegir carpeta', () => {
    expect(canPickFolder({})).toBe(false);
    expect(canPickFolder({ showDirectoryPicker: () => undefined })).toBe(true);
  });

  it('recuerda la carpeta elegida y la olvida', async () => {
    await rememberFolder({ name: 'tandas' } as DirHandleLike);
    expect((await getSavedFolder())?.name).toBe('tandas');
    await forgetFolder();
    expect(await getSavedFolder()).toBeUndefined();
  });

  it('el selector se abre en el Escritorio y la carpeta elegida queda recordada', async () => {
    let opts: unknown;
    const w = { showDirectoryPicker: async (o: unknown) => { opts = o; return { name: 'tandas' } as DirHandleLike; } };
    expect((await pickFolder(w))?.name).toBe('tandas');
    expect(opts).toMatchObject({ startIn: 'desktop', mode: 'readwrite' });
    expect((await getSavedFolder())?.name).toBe('tandas');
    await forgetFolder();
  });
});
