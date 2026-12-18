import { describe, expect, it } from 'vitest';
import { readClipboardImages } from './clipboard';

const item = (types: Record<string, string>) => ({ types: Object.keys(types), getType: async (t: string) => new Blob([types[t]], { type: t }) });
const clip = (read: () => Promise<unknown>) => ({ read }) as unknown as Clipboard;

describe('readClipboardImages', () => {
  it('devuelve las imágenes del portapapeles como archivos e ignora el texto', async () => {
    const r = await readClipboardImages(clip(async () => [item({ 'text/plain': 'hola' }), item({ 'text/html': '<img>', 'image/png': 'png' })]));
    expect('files' in r && r.files.map((f) => [f.name, f.type])).toEqual([['portapapeles-1.png', 'image/png']]);
  });

  it('distingue sin soporte, sin permiso y sin imagen', async () => {
    expect(await readClipboardImages(undefined)).toEqual({ error: 'unsupported' });
    expect(await readClipboardImages(clip(async () => { throw new DOMException('no', 'NotAllowedError'); }))).toEqual({ error: 'denied' });
    expect(await readClipboardImages(clip(async () => [item({ 'text/plain': 'x' })]))).toEqual({ error: 'empty' });
  });
});
