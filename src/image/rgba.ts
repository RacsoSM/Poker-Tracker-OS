import { decode, encode } from 'fast-png';

export interface RGBA { width: number; height: number; data: Uint8Array | Uint8ClampedArray }
export interface Rect { x: number; y: number; w: number; h: number }

export function decodePng(bytes: Uint8Array): RGBA {
  const p = decode(bytes);
  if (p.depth !== 8) throw new Error(`PNG de ${p.depth} bits no soportado`);
  if (p.palette) throw new Error('PNG con paleta no soportado');
  const c = p.channels;
  const src = p.data as Uint8Array;
  if (c === 4) return { width: p.width, height: p.height, data: src };
  const n = p.width * p.height;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = src[i * c];
    data[i * 4] = r;
    data[i * 4 + 1] = c >= 3 ? src[i * c + 1] : r;
    data[i * 4 + 2] = c >= 3 ? src[i * c + 2] : r;
    data[i * 4 + 3] = c === 2 ? src[i * c + 1] : 255;
  }
  return { width: p.width, height: p.height, data };
}

export function encodePng(img: RGBA): Uint8Array {
  return encode({ width: img.width, height: img.height, data: img.data, channels: 4, depth: 8 });
}

export function pixel(img: RGBA, x: number, y: number): [number, number, number] {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

export function binarize(
  img: RGBA,
  rect: Rect,
  isInk: (r: number, g: number, b: number) => boolean,
  scale = 1,
): RGBA {
  const width = rect.w * scale;
  const height = rect.h * scale;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(img, rect.x + Math.floor(x / scale), rect.y + Math.floor(y / scale));
      const v = isInk(r, g, b) ? 0 : 255;
      const o = (y * width + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

// Curva bicúbica de Catmull-Rom: peso de un píxel a `t` píxeles de distancia.
function cubic(t: number): number {
  const a = Math.abs(t);
  if (a < 1) return 1.5 * a ** 3 - 2.5 * a * a + 1;
  if (a < 2) return -0.5 * a ** 3 + 2.5 * a * a - 4 * a + 2;
  return 0;
}

/** Para cada píxel de salida, los de entrada que lo forman y cuánto pesa cada uno. */
function resampling(out: number, input: number, scale: number): [number, number][][] {
  const stretch = Math.max(1, 1 / scale);
  return Array.from({ length: out }, (_, i) => {
    const center = (i + 0.5) / scale - 0.5;
    const parts: [number, number][] = [];
    let sum = 0;
    for (let j = Math.ceil(center - 2 * stretch); j <= Math.floor(center + 2 * stretch); j++) {
      const w = cubic((j - center) / stretch);
      sum += w;
      parts.push([Math.min(input - 1, Math.max(0, j)), w]);
    }
    return parts.map(([j, w]) => [j, w / sum]);
  });
}

/** Cambia el ancho a `width` manteniendo la proporción, con bordes suaves (el OCR lee mejor así que con píxeles repetidos). */
export function resizeToWidth(img: RGBA, width: number): RGBA {
  const scale = width / img.width;
  const height = Math.max(1, Math.round(img.height * scale));
  const cols = resampling(width, img.width, scale);
  const rows = resampling(height, img.height, scale);
  const tmp = new Float32Array(width * img.height * 3);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < width; x++) {
      for (const [j, w] of cols[x]) {
        for (let c = 0; c < 3; c++) tmp[(y * width + x) * 3 + c] += w * img.data[(y * img.width + j) * 4 + c];
      }
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (const [j, w] of rows[y]) v += w * tmp[(j * width + x) * 3 + c];
        data[o + c] = Math.max(0, Math.min(255, Math.round(v)));
      }
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}
