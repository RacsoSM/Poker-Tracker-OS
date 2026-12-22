import { fmtTime } from './format';
import { playingDay } from './stats';
import type { Hand, PlayerNote } from './types';

/** Encabezado del bloque de notas que se le pide a la IA; le sigue el día (AAAA-MM-DD). */
export const NOTES_HEADER = 'NOTAS DE JUGADORES';

export type NoteInput = Omit<PlayerNote, 'id' | 'createdAt'>;
export interface PlayerGroup { key: string; name: string; notes: PlayerNote[] }

/** El mismo jugador aunque cambien las mayúsculas o los espacios de los lados. */
export const playerKey = (name: string) => name.trim().normalize('NFKC').toLowerCase();

/** Para buscar: además, sin acentos. */
const searchKey = (s: string) => playerKey(s).normalize('NFD').replace(/\p{M}/gu, '');

/** Un grupo por jugador, primero los que tienen más notas y luego por orden alfabético; dentro, sus notas de la más reciente a la más antigua. */
export function groupNotes(notes: PlayerNote[]): PlayerGroup[] {
  const groups = new Map<string, PlayerGroup>();
  for (const n of [...notes].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || b.createdAt - a.createdAt)) {
    const key = playerKey(n.player);
    const group = groups.get(key);
    if (group) group.notes.push(n);
    else groups.set(key, { key, name: n.player, notes: [n] });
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

export const sameNote = (a: NoteInput, b: NoteInput) =>
  playerKey(a.player) === playerKey(b.player) && a.text.trim() === b.text.trim() && a.day === b.day;

export interface ParsedNote { player: string; text: string; day?: string; number: number; time?: string }

/**
 * Saca las notas de la respuesta de la IA, entera o solo el bloque (o varios seguidos):
 *   NOTAS DE JUGADORES 2026-12-18
 *   Nombre | #3 21:15 | nota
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
    if (player) notes.push({ player, text: m[4], day, number: Number(m[2]), time: m[3]?.padStart(5, '0') });
  }
  return { found: found || notes.length > 0, notes };
}

/**
 * La mano de la que habla una nota. Manda la hora: el número de la lista cambia si después se guardan más manos de ese día,
 * y solo sirve para desempatar entre manos del mismo minuto. Ante la duda, ninguna.
 */
export function findNoteHand(note: ParsedNote, hands: Hand[], cutoffHour: number): Hand | undefined {
  if (!note.day || !note.time) return undefined;
  const ofDay = hands.filter((h) => playingDay(h.playedAt, cutoffHour) === note.day).sort((a, b) => a.playedAt - b.playedAt);
  const sameTime = ofDay.filter((h) => fmtTime(h.playedAt) === note.time);
  return sameTime.length === 1 ? sameTime[0] : sameTime.find((h) => ofDay.indexOf(h) + 1 === note.number);
}
