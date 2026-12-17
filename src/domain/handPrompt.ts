import { formatCard } from './cards';
import { fmtCny, fmtMoney, round2 } from './format';
import { allinEv, BAD_BEAT_TAG, BAD_PLAY_TAG, COOLER_TAG, FLIP_TAG, handLuck, wentToShowdown, WELL_PLAYED_TAG } from './stats';
import type { Hand, Settings } from './types';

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
