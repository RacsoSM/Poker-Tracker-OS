import { allinFromActions, inferPot, type ActionVerb, type BlindPost, type HandActions, type PlayerAction } from '../domain/allin';
import { positionFromPreflopIndex } from '../domain/positions';
import type { Position, Rank, SizeClass, Street, Suit } from '../domain/types';
import type { Rect } from '../image/rgba';
import type { OcrWord } from '../ocr/types';
import type { RowBox } from '../vision/rows';
import { LAYOUT_COLUMNS, type HandLayout, type LayoutCard, type LayoutColumn } from './handLayout';
import { AMOUNT, CURRENCY, isNegativeSign, parseAmount, SIGN } from './money';
import { nameMatches } from './names';
import { readingOrder } from './words';

export interface PartialCard { rank: Rank | null; suit: Suit | null }
export type HandField = 'heroPosition' | 'heroCards' | 'board' | 'heroResultCny' | 'allin';
export interface GlyphRef { slot: 'hero' | 'board'; index: number; sizeClass: SizeClass; glyph: string; guessed: Rank | null }
export interface AllinDraft { street: Street | null; heroEquity: number | null; potContested: number | null; heroInvested: number | null }
export interface HandDraft {
  // El identificador y la fecha no se leen de la captura (ver `importedHandDraft`): quien
  // analiza el archivo los pone.
  handId: string | null;
  playedAt: number | null;
  heroPosition: Position | null;
  heroCards: PartialCard[];
  board: PartialCard[];
  heroResultCny: number | null;
  kind: 'allin' | 'study';
  allin: AllinDraft | null;
  /** Si el héroe llegó a showdown según las acciones de la captura; null si no se pudo leer. */
  showdown: boolean | null;
  uncertain: HandField[];
  glyphs: GlyphRef[];
}
export interface HandOcr { full: OcrWord[]; columns: Record<LayoutColumn, OcrWord[]>; table?: OcrWord[] }

const MONEY = new RegExp(`(${SIGN})?\\s*${CURRENCY}\\s*(${AMOUNT})`);
// Verbos de acción en los dos idiomas de la app: marcan dónde acaba el bloque de ciegas
// cuando el móvil funde ciegas y pre-flop en una sola columna.
const ACTION = /^(fold|check|call|bet|raise|all-?in|no|ir|noir|pasar|igualar|apostar|subir)$/i;
// Verbos que delatan una fila de acción en RIVER, con las erratas habituales del OCR ("Tgualar",
// "Nair"). Sin "no" ni "ir" sueltos: el OCR los saca a veces de los dorsos de las cartas.
const RIVER_ACTION = /^(fold|check|call|bet|raise|all-?in|allin|noir|nair|pasar|[it]?gualar|apostar|subir)$/i;
// Las filas de resultado miden todas lo mismo; una fila de acción suele ser más baja (o más alta
// si lleva la etiqueta "All-in").
const RESULT_ROW_TOLERANCE = 0.06;
const MAX_BLIND_ROWS = 4;
// Para el showdown: quién se retira, quién apuesta y quién paga. "No ir" sale a veces como una
// sola palabra ("Noir", "Nair") y a veces como dos.
// "Fold" sale a veces como "fod" o "foid".
const FOLD = /^(f[o0][il1]?d|noir|nair)$/i;
const AGGRESSION = /^(bet|raise|all-?in|allin|apostar|subir)$/i;
const CALL = /^(call|[it]?gualar)$/i;
const SIGNED_RESULT = /^[+-]\s*(CN)?[¥Y]?\s*\d/;
// "STR" del straddle; el OCR lee a veces "5TR".
const STR = /^[S5]TR$/i;
const PCT = /^(\d{1,3})%$/;
const MIN_PCT_CONF = 60;
const MIN_MONEY_CONF = 50;
const MAX_RAKE = 0.06;
const EMPTY_CARD: PartialCard = { rank: null, suit: null };

export function emptyHandDraft(): HandDraft {
  return {
    handId: null, playedAt: null, heroPosition: null,
    heroCards: [{ ...EMPTY_CARD }, { ...EMPTY_CARD }], board: [], heroResultCny: null,
    kind: 'study', allin: null, showdown: null,
    uncertain: ['heroPosition', 'heroCards', 'heroResultCny'], glyphs: [],
  };
}

export function parseMoneyText(text: string): number | null {
  const m = MONEY.exec(text);
  if (!m) return null;
  const v = parseAmount(m[2]);
  if (v === null) return null;
  return isNegativeSign(m[1]) ? -v : v;
}

const cx = (w: OcrWord) => (w.x0 + w.x1) / 2;
const cy = (w: OcrWord) => (w.y0 + w.y1) / 2;
const inRect = (w: OcrWord, r: Rect) => cx(w) >= r.x && cx(w) < r.x + r.w && cy(w) >= r.y && cy(w) < r.y + r.h;
const inRow = (w: OcrWord, row: RowBox) => cy(w) >= row.y0 && cy(w) <= row.y1;

// Palabras de una columna según ambas pasadas (la completa y la de columna).
function columnWords(ocr: HandOcr, layout: HandLayout, col: LayoutColumn): OcrWord[] {
  return columnPasses(ocr, layout, col).flat();
}

// Las dos pasadas por separado: mezcladas en una misma fila, sus palabras se intercalan
// ("CN¥ Cy 2 2") y el importe deja de reconocerse.
function columnPasses(ocr: HandOcr, layout: HandLayout, col: LayoutColumn): OcrWord[][] {
  const rect = layout.columns[col].rect;
  return [ocr.full.filter((w) => inRect(w, rect)), ocr.columns[col]];
}

const rowHeight = (row: RowBox) => row.y1 - row.y0;

// La columna RIVER empieza con las acciones del river, si las hubo, y acaba con una fila por
// jugador con su resultado. Esas últimas son el bloque final de filas igual de altas y sin verbo.
function resultRows(ocr: HandOcr, layout: HandLayout): RowBox[] {
  const rows = layout.columns[layout.resultColumn].rows;
  const words = columnWords(ocr, layout, layout.resultColumn);
  let end = rows.length;
  // Una fila cortada por el borde inferior de la captura no es un jugador completo.
  if (end >= 2 && rows[end - 1].y1 >= layout.height - 2 && rowHeight(rows[end - 1]) < rowHeight(rows[end - 2]) * (1 - RESULT_ROW_TOLERANCE)) end--;
  if (end === 0) return [];
  const h = rowHeight(rows[end - 1]);
  let start = end;
  while (start > 0) {
    const row = rows[start - 1];
    if (Math.abs(rowHeight(row) - h) > h * RESULT_ROW_TOLERANCE) break;
    // Un importe con signo ("+¥47.00", "-¥1.00") es de resultado: el OCR a veces lee un "Bet"
    // en el ruido del avatar de esas filas, y eso no las convierte en acciones.
    const ws = words.filter((w) => inRow(w, row));
    if (ws.some((w) => RIVER_ACTION.test(w.text)) && !ws.some((w) => SIGNED_RESULT.test(w.text))) break;
    start--;
  }
  return rows.slice(start, end);
}

type RowAction = 'fold' | 'call' | 'aggression' | 'check' | null;

function rowAction(ws: OcrWord[]): RowAction {
  if (ws.some((w) => FOLD.test(w.text)) || (ws.some((w) => /^no$/i.test(w.text)) && ws.some((w) => /^ir$/i.test(w.text)))) return 'fold';
  // "Call" con la etiqueta "All-in" debajo es un call que deja al jugador sin fichas, no una apuesta.
  if (ws.some((w) => CALL.test(w.text))) return 'call';
  if (ws.some((w) => AGGRESSION.test(w.text))) return 'aggression';
  if (ws.some((w) => /^(check|pasar)$/i.test(w.text))) return 'check';
  return null;
}

// La primera acción que aparece debajo del nombre del héroe. No basta con mirar toda la fila:
// a veces el detector junta en una sola fila a varios jugadores y el "No ir" de otro parecería suyo.
function heroFoldsInRow(ws: OcrWord[], heroName: string): boolean {
  const name = ws.find((w) => nameMatches(w.text, heroName));
  if (!name) return false;
  const verb = /^(f[o0][il1]?d|noir|nair|no|call|[it]?gualar|bet|raise|all-?in|allin|apostar|subir|check|pasar)$/i;
  const first = ws.filter((w) => cy(w) > cy(name) && verb.test(w.text)).sort((a, b) => cy(a) - cy(b))[0];
  return first !== undefined && (FOLD.test(first.text) || /^no$/i.test(first.text));
}

// Cuántos "Fold" / "No ir" hay en una fila. Normalmente uno, pero en el móvil el detector junta
// a veces a varios jugadores en una sola fila. Las dos pasadas leen la misma fila: vale la que más vea.
function foldsInRow(passes: OcrWord[][], row: RowBox): number {
  return Math.max(
    ...passes.map((ws) => {
      const inThis = ws.filter((w) => inRow(w, row));
      const single = inThis.filter((w) => FOLD.test(w.text)).length;
      const pairs = Math.min(inThis.filter((w) => /^no$/i.test(w.text)).length, inThis.filter((w) => /^ir$/i.test(w.text)).length);
      return single + pairs;
    }),
  );
}

// Filas de acción de una columna (sin las de resultado del river; sin repetir las de ciegas y
// pre-flop cuando el móvil las funde en una sola columna).
function actionRows(layout: HandLayout, col: LayoutColumn, results: RowBox[]): RowBox[] {
  if (col === 'blinds' && layout.mergedBlinds) return [];
  const rows = layout.columns[col].rows;
  return col === layout.resultColumn ? rows.filter((r) => !results.includes(r)) : rows;
}

// Hay showdown si al acabar la mano quedan dos o más jugadores sin retirarse y el héroe es uno
// de ellos. Se decide con los "Fold" de las acciones: ni las cartas visibles (las del héroe se ven
// siempre y a veces también las de quien se retiró) ni que el board tenga 5 cartas dicen nada.
// Cada jugador se retira como mucho una vez, así que los que quedan son las filas de resultado
// (una por jugador) menos los "Fold" que se vean.
function deriveShowdown(ocr: HandOcr, layout: HandLayout, heroName: string, results: RowBox[]): boolean | null {
  let folds = 0;
  for (const col of LAYOUT_COLUMNS) {
    const passes = columnPasses(ocr, layout, col);
    const words = passes.flat();
    for (const row of actionRows(layout, col, results)) {
      if (heroFoldsInRow(words.filter((w) => inRow(w, row)), heroName)) return false;
      folds += foldsInRow(passes, row);
    }
  }
  if (results.length === 0) return null;
  return results.length - folds >= 2;
}

const BLINDS_LABEL = /^(blinds|ciegas)$/i;

function verbOf(ws: OcrWord[]): ActionVerb | null {
  const a = rowAction(ws);
  return a === 'aggression' ? 'raise' : a;
}

// El nombre es la primera línea de la fila. La pasada por columna lo lee mejor.
function rowPlayer(passes: OcrWord[][], row: RowBox, heroName: string): { player: string; hero: boolean } {
  const lines = passes.map((ws) => readingOrder(ws.filter((w) => inRow(w, row))));
  const firstLine = (ws: OcrWord[]) => ws.filter((w) => ws.length > 0 && Math.abs(cy(w) - cy(ws[0])) <= Math.max(1, ws[0].y1 - ws[0].y0) * 0.6);
  const hero = lines.some((ws) => firstLine(ws).some((w) => nameMatches(w.text, heroName)));
  const name = firstLine(lines[1]).map((w) => w.text).join('') || firstLine(lines[0]).map((w) => w.text).join('');
  return { player: name, hero };
}

function rowAmount(passes: OcrWord[][], row: RowBox): number | null {
  const [full, column] = passes.map((ws) => {
    const v = parseMoneyText(readingOrder(ws.filter((w) => inRow(w, row))).map((w) => w.text).join(' '));
    return v === null ? null : Math.abs(v);
  });
  // A una pasada se le escapa a veces el punto decimal ("¥100" por "¥1.00").
  if (full !== null && column !== null && Math.abs(column - full * 100) < 0.5) return full;
  return column ?? full;
}

// El bote al empezar cada calle va encima de su columna, entre la cabecera y la primera fila.
function streetPot(ocr: HandOcr, layout: HandLayout, col: LayoutColumn): number | null {
  const { rect, rows } = layout.columns[col];
  const bottom = rows[0]?.y0 ?? layout.headerBottom + 120;
  const ws = ocr.full.filter((w) => cx(w) >= rect.x && cx(w) < rect.x + rect.w && cy(w) > layout.headerBottom && cy(w) < bottom);
  const v = parseMoneyText(readingOrder(ws).map((w) => w.text).join(' '));
  return v === null ? null : Math.abs(v);
}

/** Las acciones de la mano leídas de las columnas: ciegas, lo que hace cada jugador en cada calle y el bote del river. */
export function parseActions(ocr: HandOcr, layout: HandLayout, heroName: string, results: RowBox[]): HandActions {
  const blindPasses = columnPasses(ocr, layout, 'blinds');
  const nBlinds = layout.mergedBlinds ? blindRowCount(blindPasses, layout.columns.blinds.rows) : layout.columns.blinds.rows.length;
  const blinds: BlindPost[] = [];
  for (const row of layout.columns.blinds.rows.slice(0, nBlinds)) {
    if (blindPasses.flat().some((w) => inRow(w, row) && BLINDS_LABEL.test(w.text))) continue;
    const amount = rowAmount(blindPasses, row);
    if (amount === null) continue;
    blinds.push({ ...rowPlayer(blindPasses, row, heroName), amount });
  }
  const streets = (['preflop', 'flop', 'turn', 'river'] as const).map((col) => {
    const passes = columnPasses(ocr, layout, col);
    let rows = actionRows(layout, col, results);
    if (col === 'preflop' && layout.mergedBlinds) rows = rows.slice(nBlinds);
    const out: PlayerAction[] = [];
    for (const row of rows) {
      const verb = verbOf(passes.flat().filter((w) => inRow(w, row)));
      // La etiqueta "All-in" debajo de la acción.
      if (!verb) continue;
      const ws = passes.flat().filter((w) => inRow(w, row));
      const allIn = ws.some((w) => /^all-?in\.?$/i.test(w.text));
      out.push({ ...rowPlayer(passes, row, heroName), verb, amount: verb === 'call' || verb === 'raise' ? rowAmount(passes, row) : null, allIn });
    }
    return out;
  });
  return { blinds, streets, riverPot: streetPot(ocr, layout, 'river') };
}

function heroRowIndex(words: OcrWord[], rows: RowBox[], heroName: string): number {
  return rows.findIndex((row) => words.some((w) => inRow(w, row) && nameMatches(w.text, heroName)));
}

type RowMoney = { value: number | null; conf: number; digitConf: number };

function rowMoney(words: OcrWord[]): RowMoney {
  const ordered = readingOrder(words);
  const value = parseMoneyText(ordered.map((w) => w.text).join(' '));
  const moneyWords = ordered.filter((w) => /[¥Y]/.test(w.text) || /^\d[\d.,]*$/.test(w.text));
  const digitWords = moneyWords.filter((w) => /\d/.test(w.text));
  const minConf = (ws: OcrWord[]) => (ws.length ? Math.min(...ws.map((w) => w.conf)) : 0);
  return { value, conf: minConf(moneyWords), digitConf: minConf(digitWords) };
}

// La pasada por columna es la buena, pero en el móvil a veces no llega a leer importes que
// la pasada completa sí tiene (y al revés): si una falla, se prueba con la otra. Si las dos
// leen el mismo importe, se da por bueno aunque cada una lo leyera con poca confianza.
// Con `loss` (el color del importe, ver `rowIsLoss`) el signo sale del color y no del OCR,
// y la confianza es solo la de las cifras.
function riverRowMoney(ocr: HandOcr, layout: HandLayout, row: RowBox, loss?: boolean): { value: number | null; conf: number } {
  const fromColumn = rowMoney(ocr.columns[layout.resultColumn].filter((w) => inRow(w, row)));
  const rect = layout.columns[layout.resultColumn].rect;
  const fromFull = rowMoney(ocr.full.filter((w) => inRect(w, rect) && inRow(w, row)));
  const sign = (v: number) => (loss === undefined ? v : loss ? -Math.abs(v) : Math.abs(v));
  const same = (a: number | null, b: number | null) => a !== null && b !== null && sign(a) === sign(b);
  if (same(fromColumn.value, fromFull.value)) return { value: sign(fromColumn.value!), conf: 100 };
  const best = fromColumn.value !== null ? fromColumn : fromFull.value !== null ? fromFull : fromColumn;
  if (best.value === null) return { value: null, conf: best.conf };
  return { value: sign(best.value), conf: loss === undefined ? best.conf : best.digitConf };
}

// Lo que ganan unos lo pierden otros, menos el rake: si todas las filas de resultado cuadran,
// los importes y sus signos están bien leídos aunque el OCR les diera poca confianza (el "-CN¥"
// rosa de las pérdidas casi siempre sale así). Con seguro de all-in no cuadran y siguen en duda.
function riverBalances(money: { value: number | null }[]): boolean {
  if (money.length < 2 || money.some((m) => m.value === null)) return false;
  const gains = money.reduce((a, m) => a + Math.max(0, m.value!), 0);
  const losses = money.reduce((a, m) => a - Math.min(0, m.value!), 0);
  const rake = losses - gains;
  return gains > 0 && rake >= -0.01 && rake <= losses * MAX_RAKE + 0.01;
}

// Porcentajes: primero la pasada completa (más fiable, spec §10a), después la de columna.
// `fromColumn` indica que salió de la pasada por columna, que ya leyó "3%" por "13%".
function rowPercent(ocr: HandOcr, layout: HandLayout, col: LayoutColumn, row: RowBox): { value: number; fromColumn: boolean } | null {
  const rect = layout.columns[col].rect;
  const pick = (ws: OcrWord[]) => {
    for (const w of ws) {
      if (!inRect(w, rect) || !inRow(w, row) || w.conf < MIN_PCT_CONF) continue;
      const m = PCT.exec(w.text);
      if (m && Number(m[1]) <= 100) return Number(m[1]) / 100;
    }
    return null;
  };
  const fromFull = pick(ocr.full);
  if (fromFull !== null) return { value: fromFull, fromColumn: false };
  const fromColumn = pick(ocr.columns[col]);
  return fromColumn === null ? null : { value: fromColumn, fromColumn: true };
}

function isAboveName(card: LayoutCard, name: OcrWord, s: number): boolean {
  const ccx = card.x + card.w / 2;
  const bottom = card.y + card.h;
  return ccx >= name.x0 - 80 * s && ccx <= name.x1 + 80 * s && bottom >= name.y0 - 60 * s && bottom <= name.y0 + 20 * s;
}

// Con ciegas y pre-flop fundidos (móvil), las primeras filas son el bloque de ciegas:
// "Ciegas", la SB, la BB y el straddle si lo hay. Se corta en la primera fila que ya es una
// acción (verbo reconocido o fila sin importe) y, como mucho, tras cuatro filas.
function blindRowCount(passes: OcrWord[][], rows: RowBox[]): number {
  let n = 0;
  while (n < rows.length && n < MAX_BLIND_ROWS) {
    const row = rows[n];
    const inThisRow = passes.map((ws) => ws.filter((w) => inRow(w, row)));
    const hasMoney = inThisRow.some((ws) => parseMoneyText(readingOrder(ws).map((w) => w.text).join(' ')) !== null);
    if (n > 0 && (inThisRow.flat().some((w) => ACTION.test(w.text)) || !hasMoney)) break;
    n++;
  }
  return n;
}

function derivePosition(ocr: HandOcr, layout: HandLayout, heroName: string, nPlayers: number): Position | null {
  const bw = columnWords(ocr, layout, 'blinds');
  const nBlinds = layout.mergedBlinds ? blindRowCount(columnPasses(ocr, layout, 'blinds'), layout.columns.blinds.rows) : layout.columns.blinds.rows.length;
  const blindRows = layout.columns.blinds.rows.slice(0, nBlinds);
  // En el móvil el bloque de ciegas es "Ciegas", SB, BB y, si hay straddle, una cuarta fila:
  // basta con contarlas aunque el OCR no lea bien la etiqueta.
  const straddle =
    (layout.mergedBlinds && nBlinds >= MAX_BLIND_ROWS) || blindRows.some((row) => bw.some((w) => inRow(w, row) && STR.test(w.text)));
  for (const row of blindRows) {
    const ws = bw.filter((w) => inRow(w, row));
    if (!ws.some((w) => nameMatches(w.text, heroName))) continue;
    if (ws.some((w) => /^SB$/i.test(w.text))) return 'SB';
    if (ws.some((w) => /^BB$/i.test(w.text))) return 'BB';
    if (ws.some((w) => STR.test(w.text))) return 'UTG';
  }
  const pfRows = layout.mergedBlinds ? layout.columns.preflop.rows.slice(nBlinds) : layout.columns.preflop.rows;
  const idx = heroRowIndex(columnWords(ocr, layout, 'preflop'), pfRows, heroName);
  return idx < 0 ? null : positionFromPreflopIndex(idx, nPlayers, straddle);
}

export function parseHand(ocr: HandOcr, layout: HandLayout, heroName: string): HandDraft {
  const uncertain = new Set<HandField>();
  const glyphs: GlyphRef[] = [];
  const s = layout.width / 1280;

  const toPartial = (slot: GlyphRef['slot']) => (c: LayoutCard, index: number): PartialCard => {
    if (c.glyph) glyphs.push({ slot, index, sizeClass: c.sizeClass, glyph: c.glyph, guessed: c.rank });
    return { rank: c.rank, suit: c.suit };
  };

  const board = layout.cards.filter((c) => c.sizeClass === 'board').sort((a, b) => a.x - b.x).slice(0, 5).map(toPartial('board'));
  if (board.some((c) => c.rank === null)) uncertain.add('board');

  const nameWord = [...ocr.full, ...(ocr.table ?? [])].find((w) => w.y1 < layout.headerTop && nameMatches(w.text, heroName));
  const heroBlobs = nameWord
    ? layout.cards.filter((c) => c.sizeClass === 'hole' && isAboveName(c, nameWord, s)).sort((a, b) => a.x - b.x).slice(0, 2)
    : [];
  const heroCards = heroBlobs.length === 2 ? heroBlobs.map(toPartial('hero')) : [{ ...EMPTY_CARD }, { ...EMPTY_CARD }];
  if (heroCards.some((c) => c.rank === null || c.suit === null)) uncertain.add('heroCards');

  const results = resultRows(ocr, layout);
  // Si ninguna fila sale en rosa, el color no dice nada (el escritorio no lo usa): manda el OCR.
  const colored = layout.riverLoss.some(Boolean);
  const riverMoney = results.map((row) =>
    riverRowMoney(ocr, layout, row, colored ? layout.riverLoss[layout.columns[layout.resultColumn].rows.indexOf(row)] : undefined),
  );
  const heroRiver = heroRowIndex(columnWords(ocr, layout, layout.resultColumn), results, heroName);
  const heroMoney = heroRiver >= 0 ? riverMoney[heroRiver] : null;
  const heroResultCny = heroMoney?.value ?? null;
  const balanced = riverBalances(riverMoney);
  if (heroResultCny === null || (heroMoney && heroMoney.conf < MIN_MONEY_CONF && !balanced)) uncertain.add('heroResultCny');

  const heroPosition = derivePosition(ocr, layout, heroName, results.length);
  if (!heroPosition) uncertain.add('heroPosition');

  let allin: AllinDraft | null = null;
  for (const street of ['preflop', 'flop', 'turn'] as const) {
    const col = layout.columns[street];
    const pcts = col.rows.map((row) => rowPercent(ocr, layout, street, row));
    const equityPlayers = pcts.filter((p) => p !== null).length;
    if (equityPlayers === 0) continue;
    const words = columnWords(ocr, layout, street);
    const idx = col.rows.findIndex((row, i) => pcts[i] !== null && words.some((w) => inRow(w, row) && nameMatches(w.text, heroName)));
    if (idx >= 0) {
      const heroEquity = pcts[idx]!.value;
      if (pcts[idx]!.fromColumn) uncertain.add('allin');
      // El bote se infiere de las filas del héroe, del mayor ganador y de la mayor pérdida:
      // si falta alguna fila de RIVER o esas se leyeron con poca confianza, el bote puede estar mal.
      const known = riverMoney.filter((m) => m.value !== null);
      const maxWin = known.reduce<(typeof known)[number] | null>((a, m) => (m.value! > 0 && (!a || m.value! > a.value!) ? m : a), null);
      const maxLoss = known.reduce<(typeof known)[number] | null>((a, m) => (m.value! < 0 && (!a || m.value! < a.value!) ? m : a), null);
      const used = [heroMoney, maxWin, maxLoss].filter((m) => m !== null);
      if (known.length < riverMoney.length || (used.some((m) => m!.conf < MIN_MONEY_CONF) && !balanced)) uncertain.add('allin');
      if (heroResultCny === null) {
        allin = { street, heroEquity, potContested: null, heroInvested: null };
        uncertain.add('allin');
      } else {
        const others = riverMoney
          .filter((_, i) => i !== heroRiver)
          .map((m) => m.value)
          .filter((v): v is number => v !== null);
        // El bote y la inversión salen de las acciones; los netos de los demás solo como último
        // recurso (con seguro o bote dividido dan un bote que no es).
        const fallback = { ...inferPot(heroResultCny, others, equityPlayers), ambiguous: true };
        const fromActions = allinFromActions(parseActions(ocr, layout, heroName, results));
        // Si las acciones no cuadran con el bote y además dan algo imposible (invertir más que el
        // bote, o perder más de lo invertido), se descartan.
        const absurd = (r: { heroInvested: number; potContested: number }) =>
          r.heroInvested <= 0 || r.potContested < r.heroInvested || -heroResultCny > r.heroInvested + 0.01;
        const inf = fromActions && !(fromActions.ambiguous && absurd(fromActions)) ? fromActions : fallback;
        allin = { street, heroEquity, potContested: inf.potContested, heroInvested: inf.heroInvested };
        if (inf.ambiguous) uncertain.add('allin');
      }
    }
    break;
  }

  const showdown = allin ? true : deriveShowdown(ocr, layout, heroName, results);

  return { handId: null, playedAt: null, heroPosition, heroCards, board, heroResultCny, kind: allin ? 'allin' : 'study', allin, showdown, uncertain: [...uncertain], glyphs };
}
