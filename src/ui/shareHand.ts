import { toBlob } from '../image/blob';
import type { StoredImage } from '../domain/types';

export type ShareOutcome = 'shared' | 'cancelled' | 'copied';

/**
 * Abre el menú de compartir del teléfono con la captura y el texto, para mandarlos a la app de Claude (o a cualquier otra).
 * El texto se copia además al portapapeles: algunas apps, al recibir una imagen, descartan el texto que la acompaña.
 * Sin menú de compartir (p. ej. en el ordenador) solo se copia el texto.
 */
export async function shareForAnalysis(text: string, image: StoredImage | undefined, nav: Navigator = navigator): Promise<ShareOutcome> {
  try {
    await nav.clipboard?.writeText(text);
  } catch {
    // sin permiso de portapapeles: se comparte igual
  }
  const files = image ? [new File([toBlob(image.bytes, image.mime)], `mano.${image.mime.split('/')[1] ?? 'png'}`, { type: image.mime })] : [];
  const data: ShareData = files.length && nav.canShare?.({ files }) ? { files, text } : { text };
  if (!nav.share) return 'copied';
  try {
    await nav.share(data);
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    return 'copied';
  }
}
