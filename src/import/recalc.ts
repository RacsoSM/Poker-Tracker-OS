import type { PtDb } from '../db/db';
import { allinEv, REVIEW_TAG } from '../domain/stats';
import type { Hand } from '../domain/types';
import type { HandDraft } from '../parsers/hand';
import { analyzeFile, type AnalyzeDeps } from './pipeline';

/** Lo que cambió en una mano guardada al volver a leer su captura. */
export interface RecalcChange {
  id: string;
  playedAt: number;
  heroResultCny: number;
  showdown?: { before: boolean; after: boolean };
  /** EV del all-in en CNY, antes y después. */
  ev?: { before: number; after: number };
}

// Quien guarda la mano puede haber corregido a mano el resultado, las cartas o la equity: eso se
// respeta. Solo se rehacen el bote y la inversión del all-in (salían de los netos de los demás) y
// el showdown (salía de ver 5 cartas en el board).
export function reanalyzedHand(h: Hand, d: HandDraft): { hand: Hand; change: RecalcChange } | null {
  let hand = h;
  const change: RecalcChange = { id: h.id, playedAt: h.playedAt, heroResultCny: h.heroResultCny };
  if (h.kind === 'allin' && h.allin && d.allin && d.allin.potContested !== null && d.allin.heroInvested !== null) {
    const allin = { ...h.allin, potContested: d.allin.potContested, heroInvested: d.allin.heroInvested };
    if (allin.potContested !== h.allin.potContested || allin.heroInvested !== h.allin.heroInvested) {
      // Si el bote nuevo no cuadra del todo con la captura, se marca para revisar.
      const tags = d.uncertain.includes('allin') && !h.tags.includes(REVIEW_TAG) ? [...h.tags, REVIEW_TAG] : h.tags;
      hand = { ...hand, allin, tags };
      change.ev = { before: allinEv(h.allin), after: allinEv(allin) };
    }
  }
  if (h.kind !== 'allin' && d.showdown !== null && d.showdown !== (h.showdown === true)) {
    hand = { ...hand, showdown: d.showdown };
    change.showdown = { before: h.showdown === true, after: d.showdown };
  }
  return hand === h ? null : { hand, change };
}

export interface RecalcProgress { done: number; total: number; changes: RecalcChange[] }

/**
 * Vuelve a leer la captura de cada mano guardada con el analizador actual y corrige el EV de los
 * all-ins y el showdown. `skip` son las manos ya recalculadas (para poder seguir donde se quedó).
 */
export async function recalcSavedHands(
  db: PtDb,
  deps: AnalyzeDeps,
  opts: { skip?: Set<string>; onProgress?: (p: RecalcProgress, id: string) => void; signal?: AbortSignal } = {},
): Promise<RecalcProgress> {
  const hands = (await db.hands.toArray()).filter((h) => h.imageId && !opts.skip?.has(h.id)).sort((a, b) => a.playedAt - b.playedAt);
  const progress: RecalcProgress = { done: 0, total: hands.length, changes: [] };
  for (const h of hands) {
    if (opts.signal?.aborted) break;
    const img = await db.images.get(h.imageId!);
    if (img) {
      try {
        const a = await analyzeFile({ bytes: img.bytes, mime: img.mime, lastModified: 0, name: h.id }, deps);
        const r = a.kind === 'hand' ? reanalyzedHand(h, a.draft) : null;
        if (r) {
          // Se relee por si se editó mientras tanto.
          const current = await db.hands.get(h.id);
          if (current && current.allin?.potContested === h.allin?.potContested && current.showdown === h.showdown) {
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
