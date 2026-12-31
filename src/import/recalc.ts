import type { PtDb } from '../db/db';
import { allinEv, REVIEW_TAG } from '../domain/stats';
import { DEFAULT_SETTINGS, type AllinData, type Hand } from '../domain/types';
import type { HandDraft } from '../parsers/hand';
import { analyzeFile, type AnalyzeDeps } from './pipeline';

/** Lo que cambió en una mano guardada al volver a leer su captura. */
export interface RecalcChange {
  id: string;
  num?: number;
  playedAt: number;
  heroResultCny: number;
  showdown?: { before: boolean; after: boolean };
  /** EV del all-in en CNY, antes y después; `before` es null si la mano no estaba guardada como all-in. */
  ev?: { before: number | null; after: number };
  /** Resultado en CNY, si el guardado estaba mal. */
  result?: { before: number; after: number };
  /** Se le quitó la etiqueta "revisar". */
  reviewed?: boolean;
}

// Diferencia de equity a partir de la cual el dato guardado estaba mal leído (WPT redondea al entero).
const EQUITY_GAP = 0.035;
const sameMoney = (a: number, b: number) => Math.abs(a - b) < 0.01;

/**
 * La mano guardada con lo que ahora se lee mejor, o null si no cambia nada. Quien la guardó puede
 * haber corregido datos a mano, así que solo se toca lo que se sabe que salía mal:
 * - el resultado, si los de todos los jugadores de la captura suman cero (el leído es seguro) o si
 *   se guardó el número de una captura en BB como si fueran yuanes;
 * - el bote, la inversión y la equity de los all-ins, y los all-ins que no se detectaban, siempre
 *   que la lectura nueva cuadre con la captura (una en duda sería peor que lo guardado);
 * - el showdown (salía de ver 5 cartas en el board);
 * - la etiqueta "revisar", si ya no queda ninguna duda.
 */
export function reanalyzedHand(h: Hand, d: HandDraft, bb: number): { hand: Hand; change: RecalcChange } | null {
  let hand = h;
  const change: RecalcChange = { id: h.id, num: h.num, playedAt: h.playedAt, heroResultCny: h.heroResultCny };
  const read = d.uncertain.includes('heroResultCny') ? null : d.heroResultCny;
  const savedInBb = d.unit === 'BB' && read !== null && sameMoney(h.heroResultCny * bb, read);
  if (read !== null && !sameMoney(h.heroResultCny, read) && (d.resultProven || savedInBb)) {
    hand = { ...hand, heroResultCny: read };
    change.heroResultCny = read;
    change.result = { before: h.heroResultCny, after: read };
  }
  // El bote se calcula con el resultado: si el guardado es otro, no corresponde a esta mano.
  const a = d.allin;
  if (a && a.street && a.heroEquity !== null && a.potContested !== null && a.heroInvested !== null && !d.uncertain.includes('allin') && read !== null && sameMoney(read, hand.heroResultCny)) {
    const saved = h.kind === 'allin' ? h.allin : undefined;
    const keepEquity = saved && saved.street === a.street && Math.abs(saved.heroEquity - a.heroEquity) <= EQUITY_GAP;
    const allin: AllinData = { street: a.street, heroEquity: keepEquity ? saved.heroEquity : a.heroEquity, potContested: a.potContested, heroInvested: a.heroInvested };
    if (!saved || allin.street !== saved.street || allin.heroEquity !== saved.heroEquity || allin.potContested !== saved.potContested || allin.heroInvested !== saved.heroInvested) {
      hand = { ...hand, kind: 'allin', allin, showdown: true };
      change.ev = { before: saved ? allinEv(saved) : null, after: allinEv(allin) };
    }
  }
  if (hand.kind !== 'allin' && d.showdown !== null && d.showdown !== (h.showdown === true)) {
    hand = { ...hand, showdown: d.showdown };
    change.showdown = { before: h.showdown === true, after: d.showdown };
  }
  if (h.tags.includes(REVIEW_TAG) && d.uncertain.length === 0 && d.kind === hand.kind && read !== null && sameMoney(read, hand.heroResultCny)) {
    hand = { ...hand, tags: h.tags.filter((t) => t !== REVIEW_TAG) };
    change.reviewed = true;
  }
  return hand === h ? null : { hand, change };
}

export interface RecalcProgress { done: number; total: number; changes: RecalcChange[] }

/**
 * Vuelve a leer la captura de cada mano guardada con el analizador actual y corrige lo que salía
 * mal (ver `reanalyzedHand`). Empieza por las más recientes. `skip` son las manos ya recalculadas (para poder seguir donde se quedó).
 */
export async function recalcSavedHands(
  db: PtDb,
  deps: AnalyzeDeps,
  opts: { skip?: Set<string>; onProgress?: (p: RecalcProgress, id: string) => void; signal?: AbortSignal } = {},
): Promise<RecalcProgress> {
  const hands = (await db.hands.toArray()).filter((h) => h.imageId && !opts.skip?.has(h.id)).sort((a, b) => b.playedAt - a.playedAt);
  const progress: RecalcProgress = { done: 0, total: hands.length, changes: [] };
  for (const h of hands) {
    if (opts.signal?.aborted) break;
    const img = await db.images.get(h.imageId!);
    if (img) {
      try {
        const a = await analyzeFile({ bytes: img.bytes, mime: img.mime, lastModified: 0, name: h.id }, deps);
        const r = a.kind === 'hand' ? reanalyzedHand(h, a.draft, (deps.stakes ?? DEFAULT_SETTINGS.stakes).bb) : null;
        if (r) {
          // Se relee por si se editó mientras tanto.
          const current = await db.hands.get(h.id);
          if (current && JSON.stringify(current) === JSON.stringify(h)) {
            await db.hands.put(r.hand);
            progress.changes.push(r.change);
          }
        }
      } catch (e) {
        console.error('No se pudo recalcular la mano', h.id, e);
      }
    }
    progress.done++;
    opts.onProgress?.({ ...progress, changes: [...progress.changes] }, h.id);
  }
  return progress;
}
