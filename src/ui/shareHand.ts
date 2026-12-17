import { toBlob } from '../image/blob';
import type { StoredImage } from '../domain/types';

export type ShareOutcome = 'shared' | 'cancelled' | 'copied';

/** Una captura para adjuntar, con el nombre de archivo (sin extensión) con que la verá quien la reciba. */
export interface NamedImage { image: StoredImage; name: string }

/**
 * Abre el menú de compartir del teléfono con las capturas y el texto, para mandarlos a la app de Claude (o a cualquier otra).
 * Algunas apps (la de Claude, entre ellas), al recibir imágenes, descartan el texto que las acompaña: por eso el texto
 * viaja también como archivo `analisis.txt` adjunto, y se copia al portapapeles.
 * Sin menú de compartir (p. ej. en el ordenador) solo se copia el texto.
 */
export async function shareForAnalysis(text: string, images: NamedImage[], nav: Navigator = navigator): Promise<ShareOutcome> {
  try {
    await nav.clipboard?.writeText(text);
  } catch {
    // sin permiso de portapapeles: se comparte igual
  }
  const files = images.map(({ image, name }) => new File([toBlob(image.bytes, image.mime)], `${name}.${image.mime.split('/')[1] ?? 'png'}`, { type: image.mime }));
  const withText = [new File([text], 'analisis.txt', { type: 'text/plain' }), ...files];
  const data: ShareData = !files.length
    ? { text }
    : nav.canShare?.({ files: withText })
      ? { files: withText, text }
      : nav.canShare?.({ files })
        ? { files, text }
        : { text };
  if (!nav.share) return 'copied';
  try {
    await nav.share(data);
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    return 'copied';
  }
}
