import type { Position } from '../domain/types';
import { pixel, resizeToWidth, type Rect, type RGBA } from '../image/rgba';
import { detectCards, type CardBlob } from './cards';

// Captura de pantalla completa con la mesa de WPT abierta (Windows + Impr Pant a media mano).
// Aquí se busca la ventana de la mesa, se recorta y se mide. Los textos se leen en `ocr/tableShot.ts`.

// Medidas de la ventana tomadas de capturas reales, con la barra de título aparte: todo lo demás
// va en estas coordenadas (x desde el borde izquierdo de la ventana, y desde debajo de la barra).
const BASE_W = 985;
const BASE_H = 630;
const ASPECT = BASE_W / BASE_H;
/** Ancho al que se pasa la mesa: el de las manos descargadas de WPT, que enseñan la misma mesa. */
const TABLE_W = 1280;
const K = TABLE_W / BASE_W;

const isTitleBar = (r: number, g: number, b: number) => Math.abs(r - 9) <= 2 && Math.abs(g - 10) <= 2 && Math.abs(b - 13) <= 2;

/** Tramos de la fila `y`, entre `from` y `to`, con el color de la barra de título. */
function titleRuns(img: RGBA, y: number, from = 0, to = img.width - 1): { x0: number; x1: number }[] {
  const runs: { x0: number; x1: number }[] = [];
  let start = -1;
  for (let x = from; x <= to + 1; x++) {
    const on = x <= to && isTitleBar(...pixel(img, x, y));
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      runs.push({ x0: start, x1: x - 1 });
      start = -1;
    }
  }
  return runs;
}

const widest = (runs: { x0: number; x1: number }[]) => runs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a), { x0: 0, x1: -1 });

/** La mesa con las proporciones de siempre. `left` y `right`: de qué columna a cuál es de verdad la ventana. */
export interface TableRect extends Rect { left: number; right: number }

/**
 * Dónde está la mesa (sin la barra de título), o null si no hay ninguna a la vista. La captura puede
 * ser de varios monitores. Si la ventana asoma fuera de la pantalla por un lado, o es más estrecha
 * que la de las medidas, el rectángulo se sale de ella.
 */
export function findTable(img: RGBA): TableRect | null {
  const minRun = Math.min(480, img.width * 0.25);
  const rejected: { x0: number; x1: number; end: number }[] = [];
  for (let y = 0; y < img.height; y++) {
    for (const top of titleRuns(img, y)) {
      if (top.x1 - top.x0 < minRun) continue;
      if (rejected.some((r) => y <= r.end && top.x0 <= r.x1 && top.x1 >= r.x0)) continue;
      // La última fila de la barra, por debajo de los iconos, vuelve a ser lisa de lado a lado.
      let end = y;
      let bar = top;
      for (let miss = 0, yy = y + 1; yy < img.height && miss < 2; yy++) {
        const run = widest(titleRuns(img, yy, Math.max(0, top.x0 - 20), Math.min(img.width - 1, top.x1 + 20)));
        // Entre el nombre de la mesa y los iconos siempre queda un buen tramo liso.
        if (run.x1 - run.x0 < (top.x1 - top.x0) * 0.2) { miss++; continue; }
        end = yy;
        if (run.x1 - run.x0 >= bar.x1 - bar.x0) bar = run;
      }
      const bottom = end - y < 15 ? null : findBottom(img, bar, end + 1);
      const rect = bottom === null ? null : tableRect(img, top, bar, end + 1, bottom);
      if (rect) return rect;
      rejected.push({ x0: bar.x0, x1: bar.x1, end });
    }
  }
  return null;
}

function tableRect(img: RGBA, top: { x0: number; x1: number }, bar: { x0: number; x1: number }, y: number, bottom: number): TableRect | null {
  const h = bottom - y;
  const w = Math.round(h * ASPECT);
  const visible = bar.x1 - bar.x0 + 1;
  const at = (x: number) => ({ x, y, w, h, left: bar.x0, right: bar.x1 });
  // Las esquinas redondeadas de arriba dicen que la ventana acaba ahí y no sigue fuera de la pantalla.
  const leftSeen = bar.x0 > 0 || top.x0 > bar.x0;
  const rightSeen = bar.x1 < img.width - 1 || top.x1 < bar.x1;
  // WPT escala la mesa con el alto de la ventana y la centra: si cambia el ancho, sobra o falta a los lados.
  if (leftSeen && rightSeen) return visible / h > 1.42 && visible / h < 1.7 ? at(Math.round((bar.x0 + bar.x1 + 1 - w) / 2)) : null;
  if (visible > w * 1.03) return null;
  return at(leftSeen ? bar.x0 : bar.x1 + 1 - w);
}

/** El borde de abajo de la ventana: la fila en la que cambia de golpe el color de lado a lado. */
function findBottom(img: RGBA, bar: { x0: number; x1: number }, top: number): number | null {
  const w = bar.x1 - bar.x0 + 1;
  const light = (x: number, y: number) => { const [r, g, b] = pixel(img, x, y); return (r + g + b) / 3; };
  for (let y = Math.round(top + w * 0.5); y < Math.min(img.height, top + w * 0.8); y++) {
    let n = 0;
    let total = 0;
    for (let x = bar.x0 + Math.round(w * 0.02); x < bar.x1 - w * 0.02; x += 3) {
      total++;
      if (Math.abs(light(x, y) - light(x, y - 1)) > 8) n++;
    }
    if (n >= total * 0.85) return y;
  }
  return null;
}

/** Recorte con negro donde no llega la ventana. */
export function cropTable(img: RGBA, r: TableRect): RGBA {
  const data = new Uint8Array(r.w * r.h * 4);
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const o = (y * r.w + x) * 4;
      data[o + 3] = 255;
      const sx = r.x + x;
      const sy = r.y + y;
      if (sx < r.left || sy < 0 || sx > r.right || sy >= img.height) continue;
      const [cr, cg, cb] = pixel(img, sx, sy);
      data[o] = cr;
      data[o + 1] = cg;
      data[o + 2] = cb;
    }
  }
  return { width: r.w, height: r.h, data };
}

/** Los ocho asientos en el sentido de las agujas del reloj, empezando por el mío (abajo). */
export const SEATS = ['hero', 'bottomLeft', 'left', 'topLeft', 'top', 'topRight', 'right', 'bottomRight'] as const;
export type Seat = (typeof SEATS)[number];

const AVATARS: Record<Exclude<Seat, 'hero'>, [number, number]> = {
  bottomLeft: [238, 431], left: [120, 282], topLeft: [182, 109], top: [490, 64], topRight: [799, 109], right: [860, 282], bottomRight: [729, 429],
};
const DEALER: Record<Seat, [number, number]> = {
  hero: [567, 452], bottomLeft: [302, 380], left: [210, 286], topLeft: [262, 184], top: [417, 159], topRight: [714, 190], right: [770, 286], bottomRight: [665, 376],
};

/** Centro vertical y extremos de cada importe, sin la ficha que llevan delante. */
const TEXT_BOXES = {
  hero: [448, 565, 429], bottomLeft: [326, 402, 413], left: [209, 282, 320], topLeft: [251, 332, 221],
  top: [448, 565, 188], topRight: [630, 742, 221], right: [700, 800, 320], bottomRight: [572, 664, 407],
  /** «Total pot», que incluye lo apostado en la calle. */
  total: [405, 582, 226],
  /** Lo que ya había en el centro al empezar la calle. */
  center: [448, 565, 368],
} as const satisfies Record<Seat | 'total' | 'center', readonly [number, number, number]>;
export type TextBox = keyof typeof TEXT_BOXES;
export const TEXT_BOX_NAMES = Object.keys(TEXT_BOXES) as TextBox[];

export function textBox(name: TextBox): Rect {
  const [x0, x1, y] = TEXT_BOXES[name];
  return { x: Math.round(x0 * K), y: Math.round((y - 14) * K), w: Math.round((x1 - x0) * K), h: Math.round(28 * K) };
}

export interface TableShot {
  /** La mesa a `TABLE_W` de ancho. */
  table: RGBA;
  heroCards: CardBlob[];
  board: CardBlob[];
  /** Rivales con cartas delante, sin contarme a mí. */
  live: Seat[];
  dealer: Seat | null;
  /** Está el botón de Fold: la mano no había acabado y me tocaba decidir. */
  deciding: boolean;
}

function share(img: RGBA, x0: number, y0: number, x1: number, y1: number, test: (r: number, g: number, b: number) => boolean): number {
  let n = 0;
  let total = 0;
  for (let y = Math.round(y0 * K); y < Math.round(y1 * K); y++) {
    for (let x = Math.round(x0 * K); x < Math.round(x1 * K); x++) {
      total++;
      if (test(...pixel(img, Math.min(x, img.width - 1), Math.min(y, img.height - 1)))) n++;
    }
  }
  return n / total;
}

const isButtonRed = (r: number, g: number, b: number) => r > 110 && g < 60 && b < 60;
// Los botones van pegados al borde derecho de la ventana, así que se mueven si es más ancha o más estrecha.
const FOLD_SHIFTS = [0, -20, -40, 20, 40];
const isCardBack = (r: number, g: number, b: number) => r > 130 && g < 95 && b < 95 && r - g > 80;
const isDealerChip = (r: number, g: number, b: number) => Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 40;

// El botón del crupier es un círculo claro de unos 18 píxeles con una «D» oscura. El mío queda medio
// tapado por el reloj, así que se le pide menos.
function findDealer(table: RGBA): Seat | null {
  let best: { seat: Seat; score: number } | null = null;
  for (const seat of SEATS) {
    const [x, y] = DEALER[seat];
    const score = share(table, x - 8, y - 7, x + 8, y + 7, isDealerChip) / (seat === 'hero' ? 0.5 : 1);
    if (score >= 0.35 && (!best || score > best.score)) best = { seat, score };
  }
  return best?.seat ?? null;
}

const inside = (c: CardBlob, x0: number, y0: number, x1: number, y1: number) => {
  const cx = (c.x + c.w / 2) / K;
  const cy = (c.y + c.h / 2) / K;
  return cx > x0 && cx < x1 && cy > y0 && cy < y1;
};

/**
 * Mis dos cartas del mismo palo se funden en una mancha y `detectCards` las reparte a ojo: el corte
 * se come el «1» del 10. Aquí el sitio es siempre el mismo, así que se cortan por donde toca.
 */
function splitMerged(cards: CardBlob[]): CardBlob[] {
  const [l, r] = cards;
  if (cards.length !== 2 || l.suit !== r.suit || l.x + l.w !== r.x) return cards;
  const w = l.w + r.w;
  return [{ ...l, w: Math.round(w * 0.35) }, { ...r, x: l.x + Math.round(w * 0.34), w: Math.round(w * 0.66) }];
}

/** Mide la mesa ya recortada. Sin mis cartas a la vista no hay mano que guardar: null. */
export function measureTable(crop: RGBA): TableShot | null {
  const table = resizeToWidth(crop, TABLE_W);
  const cards = detectCards(table, table.height).sort((a, b) => a.x - b.x);
  const heroCards = splitMerged(cards.filter((c) => inside(c, 425, 450, 560, 540)));
  if (!heroCards.length) return null;
  return {
    table,
    heroCards,
    board: cards.filter((c) => inside(c, 295, 235, 695, 360)),
    live: (Object.keys(AVATARS) as (keyof typeof AVATARS)[]).filter((s) => {
      const [x, y] = AVATARS[s];
      return share(table, x - 54, y, x - 12, y + 18, isCardBack) > 0.4;
    }),
    dealer: findDealer(table),
    deciding: FOLD_SHIFTS.some((dx) => share(table, 612 + dx, 572, 712 + dx, 608, isButtonRed) > 0.6),
  };
}

// Con ocho asientos, desde el botón en el sentido de las agujas del reloj.
const FROM_BUTTON: Position[] = ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'HJ', 'CO'];

export function seatPosition(seat: Seat, dealer: Seat): Position {
  return FROM_BUTTON[(SEATS.indexOf(seat) - SEATS.indexOf(dealer) + 8) % 8];
}
