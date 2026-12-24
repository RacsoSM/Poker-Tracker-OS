import { fmtTime } from './format';
import { playingDay } from './stats';
import type { Hand, PlayerColor, PlayerNote } from './types';

/** Encabezado del bloque de notas que se le pide a la IA; le sigue el día (AAAA-MM-DD). */
export const NOTES_HEADER = 'NOTAS DE JUGADORES';

export type NoteInput = Omit<PlayerNote, 'id' | 'createdAt'>;
/** `color`: el que se pinta; ausente (gris) si no está identificado. `ownColor`: el que elegí yo, si elegí. */
export interface PlayerGroup { key: string; name: string; notes: PlayerNote[]; color?: PlayerColor; ownColor?: PlayerNote['ownColor'] }

export const PLAYER_COLORS: Record<PlayerColor, string> = {
  azul: 'maníaco', verde: 'recreacional', amarillo: 'regular promedio', rojo: 'avanzado',
};

/** El mismo jugador aunque cambien las mayúsculas o los espacios de los lados. */
export const playerKey = (name: string) => name.trim().normalize('NFKC').toLowerCase();

/** Para buscar: además, sin acentos. */
const searchKey = (s: string) => playerKey(s).normalize('NFD').replace(/\p{M}/gu, '');

/** El color que más se repite en sus notas (van de la más reciente a la más antigua); si empatan, el más reciente. */
function votedColor(notes: PlayerNote[]): PlayerColor | undefined {
  const votes = new Map<PlayerColor, number>();
  for (const { color } of notes) if (color) votes.set(color, (votes.get(color) ?? 0) + 1);
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Un grupo por jugador, primero los que tienen más notas y luego por orden alfabético; dentro, sus notas de la más reciente a la más antigua. */
export function groupNotes(notes: PlayerNote[]): PlayerGroup[] {
  const groups = new Map<string, PlayerGroup>();
  for (const n of [...notes].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || b.createdAt - a.createdAt)) {
    const key = playerKey(n.player);
    const group = groups.get(key);
    if (group) group.notes.push(n);
    else groups.set(key, { key, name: n.player, notes: [n] });
  }
  for (const g of groups.values()) {
    g.ownColor = g.notes.find((n) => n.ownColor)?.ownColor;
    g.color = g.ownColor === 'gris' ? undefined : g.ownColor ?? votedColor(g.notes);
  }
  return [...groups.values()].sort((a, b) => b.notes.length - a.notes.length || a.key.localeCompare(b.key));
}

/** Jugadores cuyo nombre contiene lo escrito; primero los que empiezan por ello. */
export function searchPlayers(groups: PlayerGroup[], query: string): PlayerGroup[] {
  const q = searchKey(query);
  if (!q) return groups;
  const hits = groups.filter((g) => searchKey(g.name).includes(q));
  const starts = (g: PlayerGroup) => searchKey(g.name).startsWith(q);
  return [...hits.filter(starts), ...hits.filter((g) => !starts(g))];
}

/** Dos notas con la misma clave son la misma nota, aunque cambie su color. */
export const noteKey = (n: Pick<NoteInput, 'player' | 'text' | 'day'>) => JSON.stringify([playerKey(n.player), n.text.trim(), n.day ?? null]);

/** Lo que cambia al pegar unas notas: las que no estaban y el color de las que ya estaban (por `id`). */
export function mergeNotes(existing: PlayerNote[], pasted: NoteInput[]): { fresh: NoteInput[]; recolored: { id: string; color: PlayerColor }[]; repeated: number } {
  const known = new Map(existing.map((n) => [noteKey(n), n]));
  const fresh = new Map<string, NoteInput>();
  const recolored = new Map<string, PlayerColor>();
  for (const n of pasted) {
    const key = noteKey(n);
    const old = known.get(key);
    if (!old) {
      if (!fresh.has(key)) fresh.set(key, n);
    } else if (n.color && n.color !== old.color) recolored.set(old.id, n.color);
  }
  return { fresh: [...fresh.values()], recolored: [...recolored].map(([id, color]) => ({ id, color })), repeated: pasted.length - fresh.size };
}

export interface ParsedNote { player: string; text: string; day?: string; number: number; time?: string; color?: PlayerColor }

/**
 * Saca las notas de la respuesta de la IA, entera o solo el bloque (o varios seguidos):
 *   NOTAS DE JUGADORES 2026-12-18
 *   Nombre | #3 21:15 | verde | nota
 * El color puede faltar (respuestas de antes de pedirlo) o ser «gris», sin identificar.
 * `found` dice si había algún bloque, aunque estuviera vacío («ninguna»).
 */
export function parseNotes(text: string): { found: boolean; notes: ParsedNote[] } {
  const lines = text.split(/\r?\n/);
  const header = new RegExp(`${NOTES_HEADER}(?:\\D*(\\d{4}-\\d{2}-\\d{2}))?`, 'i');
  const found = lines.some((l) => header.test(l) && !l.includes('|'));
  let inside = !found; // sin encabezado se intenta con todo: puede que solo se copiaran las líneas
  let day: string | undefined;
  const notes: ParsedNote[] = [];
  for (const raw of lines) {
    const head = raw.includes('|') ? null : header.exec(raw);
    if (head) {
      inside = true;
      day = head[1];
      continue;
    }
    if (!inside) continue;
    // El «#número» del centro separa el nombre de la nota, aunque el nombre lleve una barra.
    const m = /^\s*(?:[-*•]\s+)?(.+?)\s*\|\s*#(\d+)(?:\s+(\d{1,2}:\d{2}))?\s*\|\s*(.+?)\s*$/.exec(raw);
    if (!m) continue;
    const player = m[1].replace(/^(\*\*|`)(.+)\1$/, '$2').trim();
    const tint = /^(azul|verde|amarillo|rojo|gris)\s*\|\s*(.+)$/i.exec(m[4]);
    const color = tint?.[1].toLowerCase();
    if (player) notes.push({
      player, text: tint?.[2] ?? m[4], day, number: Number(m[2]), time: m[3]?.padStart(5, '0'),
      ...(color && color !== 'gris' ? { color: color as PlayerColor } : {}),
    });
  }
  return { found: found || notes.length > 0, notes };
}

/**
 * La mano de la que habla una nota: la que tiene ese número y esa hora. En las respuestas de antes de que el número fuera
 * único era el puesto en la lista del día, que cambia: ahí manda la hora y el puesto desempata. Ante la duda, ninguna.
 */
export function findNoteHand(note: ParsedNote, hands: Hand[], cutoffHour: number): Hand | undefined {
  if (!note.day || !note.time) return undefined;
  const ofDay = hands.filter((h) => playingDay(h.playedAt, cutoffHour) === note.day).sort((a, b) => a.playedAt - b.playedAt);
  const sameTime = ofDay.filter((h) => fmtTime(h.playedAt) === note.time);
  const numbered = sameTime.find((h) => h.num === note.number);
  if (numbered) return numbered;
  return sameTime.length === 1 ? sameTime[0] : sameTime.find((h) => ofDay.indexOf(h) + 1 === note.number);
}
