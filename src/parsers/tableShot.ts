import type { Position, Stakes } from '../domain/types';
import { round2 } from '../domain/format';
import type { TableAmounts } from '../ocr/tableShot';
import { extractGlyph, glyphToString, matchRank, type RankTemplate } from '../vision/glyph';
import type { CardBlob } from '../vision/cards';
import { SEATS, seatPosition, type Seat, type TableShot } from '../vision/tableShot';
import { emptyHandDraft, type GlyphRef, type HandDraft, type HandField, type PartialCard } from './hand';

/** Lo apostado en la calle y lo que había en el centro suman el «Total pot» (WPT redondea los de tres cifras). */
function addsUp(a: TableAmounts): boolean {
  if (a.total === undefined) return false;
  const sum = (a.center ?? 0) + SEATS.reduce((n, s) => n + (a[s] ?? 0), 0);
  return Math.abs(sum - a.total) <= (a.total >= 100 ? 1 : 0.1);
}

/**
 * Lo que yo llevaba puesto en la mano, en ciegas grandes. Lo de esta calle está delante de mí. Del
 * centro me toca una parte igual que a los demás que siguen o acaban de apostar, quitando las ciegas
 * de los que se fueron. Se queda corto o se pasa si alguien se retiró en una calle anterior.
 */
export function investedBb(a: TableAmounts, live: readonly Seat[], dealer: Seat | null, postflop: boolean, stakes: Stakes): number | null {
  const mine = a.hero ?? 0;
  if (!postflop) return a.total === undefined ? null : mine;
  if (a.center === undefined) return null;
  const inHand = new Set<Seat>(['hero', ...live, ...SEATS.filter((s) => (a[s] ?? 0) > 0)]);
  const blinds: Partial<Record<Position, number>> = { SB: stakes.sb, BB: stakes.bb, UTG: stakes.straddle };
  const dead = dealer ? SEATS.filter((s) => !inHand.has(s)).reduce((n, s) => n + (blinds[seatPosition(s, dealer)] ?? 0), 0) / stakes.bb : 0;
  return mine + Math.max(0, a.center - dead) / inHand.size;
}

/**
 * La mano de una captura hecha a media mano. Si me tocaba decidir, se supone que hice fold justo
 * después, así que el resultado es lo que ya había puesto. Si la mano ya había acabado no se sabe
 * cuánto gané o perdí, y el resultado queda por completar.
 */
export function tableDraft(shot: TableShot, readings: TableAmounts[], templates: RankTemplate[], stakes: Stakes): HandDraft {
  const uncertain: HandField[] = [];
  const glyphs: GlyphRef[] = [];
  const card = (slot: 'hero' | 'board') => (c: CardBlob, index: number): PartialCard => {
    const g = extractGlyph(shot.table, c);
    const rank = g ? (matchRank(g, templates)?.rank ?? null) : null;
    if (g) glyphs.push({ slot, index, sizeClass: c.sizeClass, glyph: glyphToString(g), guessed: rank });
    return { rank, suit: c.suit };
  };
  const heroCards = shot.heroCards.slice(0, 2).map(card('hero'));
  while (heroCards.length < 2) heroCards.push({ rank: null, suit: null });
  const board = shot.board.map(card('board'));
  if (shot.heroCards.length !== 2 || heroCards.some((c) => !c.rank)) uncertain.push('heroCards');
  if (![0, 3, 4, 5].includes(board.length) || board.some((c) => !c.rank)) uncertain.push('board');
  if (!shot.dealer) uncertain.push('heroPosition');

  const amounts = readings.find(addsUp) ?? readings[0];
  const invested = shot.deciding && amounts ? investedBb(amounts, shot.live, shot.dealer, board.length > 0, stakes) : null;
  if (invested === null || !addsUp(amounts)) uncertain.push('heroResultCny');

  return {
    ...emptyHandDraft(),
    heroPosition: shot.dealer ? seatPosition('hero', shot.dealer) : null,
    heroCards, board, glyphs, uncertain,
    heroResultCny: invested === null ? null : round2(-invested * stakes.bb) || 0,
    unit: 'BB',
    ...(shot.deciding ? { showdown: false, estimated: true } : {}),
  };
}
