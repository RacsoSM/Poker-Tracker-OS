import { DEFAULT_SETTINGS, type Stakes } from '../domain/types';
import { encodePng, type RGBA } from '../image/rgba';
import { ocrColumns, ocrTable } from '../ocr/columns';
import type { OcrEngine } from '../ocr/engine';
import { ocrSummary } from '../ocr/summary';
import { ocrTableAmounts } from '../ocr/tableShot';
import { detectKind } from '../parsers/detect';
import { emptyHandDraft, parseHand, type HandDraft } from '../parsers/hand';
import { buildHandLayout } from '../parsers/handLayout';
import type { SummaryDraft } from '../parsers/summary';
import { tableDraft } from '../parsers/tableShot';
import type { RankTemplate } from '../vision/glyph';
import { findStatsPanel } from '../vision/statsPanel';
import { cropTable, findTable, measureTable } from '../vision/tableShot';
import { syntheticHandId } from './syntheticId';

/** `folderKey`: con qué nombre está apuntada en la lista de la carpeta vigilada, si viene de ella.
 *  `playedAt`: cuándo se jugó, si se sabe (las manos de la carpeta vigilada: se descargan al momento de jugarlas). */
export interface IncomingFile { bytes: Uint8Array; mime: string; lastModified: number; name: string; playedAt?: number; folderKey?: string }

export type Analysis =
  /** `bytes`: lo que se guarda en vez del archivo, si solo interesa un trozo (la mesa o el recuadro de My stats de una captura de pantalla). */
  | { kind: 'summary'; draft: SummaryDraft; image: RGBA; bytes?: Uint8Array }
  | { kind: 'hand'; draft: HandDraft; image: RGBA; bytes?: Uint8Array }
  | { kind: 'unknown'; image: RGBA };

export interface AnalyzeDeps {
  engine: OcrEngine;
  decode: (f: IncomingFile) => Promise<RGBA>;
  templates: RankTemplate[];
  heroName: string;
  /** Ciegas de la mesa, para pasar a yuanes las capturas con los importes en BB. */
  stakes?: Stakes;
  /** Reloj, para poder fijarlo en las pruebas. */
  now?: () => number;
}

// Ni el identificador ni la fecha se sacan ya de la captura: el "HAND ID" de WPT sale mal del
// OCR más veces de las que sale bien, y las capturas del móvil ni siquiera lo enseñan, así que
// acababa tecleándolos el usuario en cada mano. Se generan siempre.
//
// El identificador es una huella de los bytes del archivo, no un número cualquiera: volver a
// subir la misma captura da el mismo y salta el aviso de mano repetida.
//
// La fecha es la del momento de subir la foto, salvo que el archivo traiga la suya. Ninguno de los dos queda marcado para revisar:
// no son lecturas dudosas, son valores puestos a propósito.
export function importedHandDraft(draft: HandDraft, file: IncomingFile, now: number): HandDraft {
  return { ...draft, handId: syntheticHandId(file.bytes), playedAt: file.playedAt ?? now };
}

/**
 * Lee una captura de pantalla completa con la mesa abierta; null si no se ve ni una mano ni «My stats».
 * Solo se guarda el recorte: lo demás de la pantalla no tiene nada que ver con la partida.
 */
async function analyzeTable(file: IncomingFile, image: RGBA, deps: AnalyzeDeps): Promise<Analysis | null> {
  const rect = findTable(image);
  if (!rect) return null;
  const crop = cropTable(image, rect);
  const panel = findStatsPanel(crop);
  if (panel) {
    const image = cropTable(crop, { ...panel, left: 0, right: crop.width - 1 });
    const bytes = encodePng(image);
    const full = await deps.engine.recognize(bytes, 'block');
    if (detectKind(full) === 'summary') return { kind: 'summary', draft: await ocrSummary(deps.engine, image, full), image, bytes };
  }
  const shot = measureTable(crop);
  if (!shot) return null;
  const draft = tableDraft(shot, await ocrTableAmounts(deps.engine, shot.table), deps.templates, deps.stakes ?? DEFAULT_SETTINGS.stakes);
  return { kind: 'hand', draft: importedHandDraft(draft, file, file.lastModified), image: crop, bytes: encodePng(crop) };
}

/** Para las capturas de la carpeta que pueden ser de cualquier cosa: si no hay mesa, no se lee nada más de ellas. */
export async function analyzeScreen(file: IncomingFile, deps: AnalyzeDeps): Promise<Analysis> {
  const image = await deps.decode(file);
  return (await analyzeTable(file, image, deps)) ?? { kind: 'unknown', image };
}

export async function analyzeFile(file: IncomingFile, deps: AnalyzeDeps): Promise<Analysis> {
  const image = await deps.decode(file);
  const screen = await analyzeTable(file, image, deps);
  if (screen) return screen;
  const full = await deps.engine.recognize(file.bytes, 'block');
  const kind = detectKind(full);
  if (kind === 'summary') return { kind, draft: await ocrSummary(deps.engine, image, full), image };
  if (kind === 'unknown') return { kind, image };
  const now = (deps.now ?? Date.now)();
  const layout = buildHandLayout(image, full, deps.templates);
  if (!layout) return { kind: 'hand', draft: importedHandDraft(emptyHandDraft(), file, now), image };
  const columns = await ocrColumns(deps.engine, image, layout);
  const table = await ocrTable(deps.engine, image, layout.headerTop);
  const draft = parseHand({ full, columns, table }, layout, deps.heroName, deps.stakes);
  return { kind: 'hand', draft: importedHandDraft(draft, file, now), image };
}
