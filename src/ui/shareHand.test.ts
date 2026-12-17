import { describe, expect, it, vi } from 'vitest';
import { shareForAnalysis } from './shareHand';

const IMG = { id: 'i', bytes: new Uint8Array([1, 2, 3]), mime: 'image/png', width: 1, height: 1 };

function fakeNav(p: { share?: (d: ShareData) => Promise<void>; canShareFiles?: boolean }) {
  const writeText = vi.fn(async () => {});
  return {
    nav: { clipboard: { writeText }, share: p.share, canShare: () => p.canShareFiles ?? true } as unknown as Navigator,
    writeText,
  };
}

describe('shareForAnalysis', () => {
  it('comparte la captura con el texto y además copia el texto', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { nav, writeText } = fakeNav({ share });
    expect(await shareForAnalysis('hola', [{ image: IMG, name: 'mano' }, { image: IMG, name: 'mano-02' }], nav)).toBe('shared');
    expect(writeText).toHaveBeenCalledWith('hola');
    const data = share.mock.calls[0][0];
    expect(data.text).toBe('hola');
    expect(data.files?.map((f) => f.name)).toEqual(['mano.png', 'mano-02.png']);
  });

  it('si no se pueden compartir archivos, comparte solo el texto', async () => {
    const share = vi.fn(async (_data: ShareData) => {});
    const { nav } = fakeNav({ share, canShareFiles: false });
    await shareForAnalysis('hola', [{ image: IMG, name: 'mano' }], nav);
    expect(share).toHaveBeenCalledWith({ text: 'hola' });
  });

  it('sin menú de compartir solo copia; cancelar no es un error', async () => {
    expect(await shareForAnalysis('hola', [{ image: IMG, name: 'mano' }], fakeNav({}).nav)).toBe('copied');
    const abort = vi.fn(async () => { throw new DOMException('cancelado', 'AbortError'); });
    expect(await shareForAnalysis('hola', [], fakeNav({ share: abort }).nav)).toBe('cancelled');
  });
});
