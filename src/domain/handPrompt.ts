import { formatCard } from './cards';
import { fmtCny, fmtDay, fmtDuration, fmtMoney, fmtNum, fmtTime, round2 } from './format';
import { aggregate, allinEv, BAD_BEAT_TAG, BAD_PLAY_TAG, COOLER_TAG, FLIP_TAG, handLuck, isBadPlay, isCooler, isFlip, wentToShowdown, WELL_PLAYED_TAG } from './stats';
import type { Hand, SessionChunk, Settings } from './types';

const MARK_LABELS: Record<string, string> = {
  [COOLER_TAG]: 'cooler',
  [FLIP_TAG]: 'flip',
  [BAD_BEAT_TAG]: 'bad beat',
  [WELL_PLAYED_TAG]: 'la volvería a jugar igual',
  [BAD_PLAY_TAG]: 'mal jugada',
};

/** Importe en CNY, con su equivalente en USD si el jugador ve la app en dólares, y en ciegas grandes. */
function money(cny: number, s: Settings): string {
  const usd = s.displayCurrency === 'USD' ? ` (${fmtMoney(cny, { currency: 'USD', cnyPerUsd: s.cnyPerUsd })})` : '';
  const bb = round2(cny / s.stakes.bb);
  return `${fmtCny(cny)}${usd}, ${bb > 0 ? '+' : ''}${bb} bb`;
}

/** Texto para pedirle a Claude que analice la mano: los datos que guarda la app y lo que se quiere de la respuesta. */
export function handAnalysisPrompt(hand: Hand, s: Settings): string {
  const { sb, bb, straddle } = s.stakes;
  const marks = hand.tags.filter((t) => t in MARK_LABELS).map((t) => MARK_LABELS[t]);
  const otherTags = hand.tags.filter((t) => !(t in MARK_LABELS));
  const lines = [
    'Analiza esta mano de póker que jugué. Te adjunto la captura de la repetición de la mano.',
    '',
    `Juego: No Limit Hold'em rápido, ciegas ¥${sb}/¥${bb} con straddle de ¥${straddle}. Mi nombre en la mesa es "${s.heroName}".`,
    `Mi mano: ${hand.heroCards.map(formatCard).join(' ')} en ${hand.heroPosition}.`,
    `Tablero: ${hand.board.map(formatCard).join(' ') || 'no se vio (la mano terminó antes del flop)'}.`,
    `Resultado: ${money(hand.heroResultCny, s)}${wentToShowdown(hand) ? ', llegó a showdown' : ''}.`,
  ];
  if (hand.kind === 'allin' && hand.allin) {
    const a = hand.allin;
    lines.push(
      `All-in en ${a.street} con ${Math.round(a.heroEquity * 100)}% de equity: bote ${fmtCny(a.potContested).replace('+', '')}, puse ${fmtCny(a.heroInvested).replace('+', '')}, EV ${fmtCny(allinEv(a))}, suerte ${fmtCny(handLuck(hand))}.`,
    );
  }
  if (marks.length) lines.push(`Cómo la clasifiqué: ${marks.join(', ')}.`);
  if (otherTags.length) lines.push(`Etiquetas: ${otherTags.join(', ')}.`);
  if (hand.note) lines.push(`Mi nota: ${hand.note}`);
  lines.push(
    '',
    'Revisa la acción calle por calle según la captura. Dime qué decisiones fueron correctas y cuáles no, qué habrías hecho tú en cada punto y por qué (rangos, tamaños de apuesta, odds). Si clasifiqué mal la mano (por ejemplo, la llamé cooler y no lo es), dímelo. Si falta información en la captura, pregúntamela.',
  );
  return lines.join('\n');
}

/** Cuántas capturas se adjuntan al análisis de un día: las apps de chat limitan las imágenes por mensaje. */
export const DAY_IMAGE_LIMIT = 8;

/**
 * Las manos con captura que más pinta tienen de merecer revisión, de más a menos: botes grandes, las marcadas como
 * mal jugadas, con nota o por revisar. Los coolers y flips preflop cuentan poco: ahí no hay decisiones que discutir.
 */
export function pickInterestingHands(hands: Hand[], s: Settings, max = DAY_IMAGE_LIMIT): Hand[] {
  const score = (h: Hand) => {
    const preflopLuck = h.allin?.street === 'preflop' && (isCooler(h) || isFlip(h));
    let n = Math.abs(h.heroResultCny / s.stakes.bb) * (preflopLuck ? 0.2 : 1);
    if (isBadPlay(h)) n += 100;
    if (h.note) n += 30;
    if (h.tags.includes('revisar')) n += 30;
    return n;
  };
  return hands.filter((h) => h.imageId).sort((a, b) => score(b) - score(a)).slice(0, max);
}

/** Nombre del archivo de la captura de la mano número `n` de la lista del día (sin extensión). */
export const dayImageName = (n: number) => `mano-${String(n).padStart(2, '0')}`;

/** Texto para pedir el análisis de un día: el resumen, todas las manos numeradas y qué capturas van adjuntas. */
export function dayAnalysisPrompt(day: string, chunks: SessionChunk[], hands: Hand[], attached: Hand[], s: Settings): string {
  const { sb, bb, straddle } = s.stakes;
  const a = aggregate(chunks, hands);
  const sorted = [...hands].sort((x, y) => x.playedAt - y.playedAt);
  const withImage = new Set(attached.map((h) => h.id));
  const lines = [
    `Analiza mi sesión de póker del ${fmtDay(day)}. Te paso el resumen del día y la lista de las manos que guardé.`,
    '',
    `Juego: No Limit Hold'em rápido, ciegas ¥${sb}/¥${bb} con straddle de ¥${straddle}. Mi nombre en la mesa es "${s.heroName}".`,
    `Resultado del día: ${money(a.resultCny, s)} en ${a.hands} manos jugadas, ${fmtDuration(a.durationSec)} de juego, ${fmtNum(a.bbPer100, 2)} bb/100.`,
  ];
  if (a.allins) lines.push(`All-ins con equity: ${a.allins}; suerte (real − EV) ${money(a.luckCny, s)}.`);
  const marked = [
    a.coolers && `coolers ${a.coolers} (${fmtCny(a.coolerCny)})`,
    a.flips && `flips ${a.flips} (${fmtCny(a.flipCny)})`,
    a.badBeats && `bad beats ${a.badBeats} (${fmtCny(a.badBeatCny)})`,
    a.badPlays && `mal jugadas ${a.badPlays} (${fmtCny(a.badPlayCny)})`,
    a.wellPlayed && `bien jugadas ${a.wellPlayed} (${fmtCny(a.wellPlayedCny)})`,
  ].filter(Boolean);
  if (marked.length) lines.push(`Mis marcas: ${marked.join(', ')}.`);
  lines.push('', `Manos guardadas (${sorted.length}), en orden:`);
  sorted.forEach((h, i) => {
    const parts = [
      `#${i + 1} ${fmtTime(h.playedAt)}`,
      h.heroPosition,
      h.heroCards.map(formatCard).join(''),
      `tablero ${h.board.map(formatCard).join(' ') || '—'}`,
      money(h.heroResultCny, s) + (wentToShowdown(h) ? ', showdown' : ''),
    ];
    if (h.kind === 'allin' && h.allin) parts.push(`all-in ${h.allin.street} ${Math.round(h.allin.heroEquity * 100)}%, EV ${fmtCny(allinEv(h.allin))}`);
    const marks = h.tags.map((t) => MARK_LABELS[t] ?? t);
    if (marks.length) parts.push(marks.join(', '));
    if (h.note) parts.push(`nota: ${h.note}`);
    if (withImage.has(h.id)) parts.push(`captura: ${dayImageName(i + 1)}`);
    lines.push(parts.join(' · '));
  });
  lines.push(
    '',
    attached.length
      ? `Adjunto ${attached.length === 1 ? 'la captura de 1 mano' : `las capturas de ${attached.length} manos`}; cada archivo se llama como el número de la lista (${dayImageName(1)} es la #1).`
      : 'No adjunto capturas.',
    'Elige las 3 a 5 manos más interesantes para revisar (decisiones dudosas, botes grandes, las que marqué como mal jugadas) y dime por qué las elegiste. Analízalas calle por calle con las capturas: qué decisiones fueron correctas, cuáles no y qué habrías hecho tú (rangos, tamaños, odds). Los coolers y flips preflop solo coméntalos si hay algo que revisar. Si quieres ver una mano de la que no adjunté captura, pídemela por su número.',
    'Al final, dime qué patrones o errores repetidos ves en el día y en qué debería enfocarme.',
  );
  return lines.join('\n');
}
