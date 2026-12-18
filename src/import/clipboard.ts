/** Resultado de leer el portapapeles con el botón "Pegar captura". */
export type ClipboardRead = { files: File[] } | { error: 'unsupported' | 'denied' | 'empty' };

/**
 * Lee las imágenes del portapapeles (Clipboard API). El navegador puede pedir permiso la primera vez;
 * en iPhone muestra un globo de "Pegar" que hay que tocar.
 */
export async function readClipboardImages(clipboard: Clipboard | undefined = navigator.clipboard): Promise<ClipboardRead> {
  if (!clipboard?.read) return { error: 'unsupported' };
  let items: ClipboardItems;
  try {
    items = await clipboard.read();
  } catch {
    return { error: 'denied' };
  }
  const files: File[] = [];
  const now = Date.now();
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'));
    if (!type) continue;
    const blob = await item.getType(type);
    files.push(new File([blob], `portapapeles-${files.length + 1}.${type.split('/')[1] ?? 'png'}`, { type, lastModified: now }));
  }
  return files.length ? { files } : { error: 'empty' };
}

export const CLIPBOARD_ERRORS: Record<'unsupported' | 'denied' | 'empty', string> = {
  unsupported: 'Este navegador no deja leer el portapapeles con un botón: pulsa Ctrl+V, o mantén pulsado el recuadro y elige Pegar.',
  denied: 'No pude leer el portapapeles (falta el permiso): pulsa Ctrl+V, o mantén pulsado el recuadro y elige Pegar.',
  empty: 'No hay ninguna imagen en el portapapeles. Copia la captura y vuelve a intentarlo.',
};
