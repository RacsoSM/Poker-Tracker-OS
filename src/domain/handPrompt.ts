import { formatCard } from './cards';
import { fmtCny, fmtDay, fmtDuration, fmtMoney, fmtNum, fmtTime, round2 } from './format';
import { handTagsRequest } from './handTags';
import { NOTES_HEADER } from './playerNotes';
import { aggregate, allinEv, BAD_BEAT_TAG, BAD_PLAY_TAG, COOLER_TAG, ESTIMATED_TAG, FLIP_TAG, handLuck, isBadPlay, isCooler, isFlip, isStudy, REVIEW_TAG, STUDY_TAG, wentToShowdown, WELL_PLAYED_TAG } from './stats';
import type { Hand, SessionChunk, Settings } from './types';

const MARK_LABELS: Record<string, string> = {
  [COOLER_TAG]: 'cooler',
  [FLIP_TAG]: 'flip',
  [BAD_BEAT_TAG]: 'bad beat',
  [WELL_PLAYED_TAG]: 'la volvería a jugar igual',
  [BAD_PLAY_TAG]: 'mal jugada',
  [STUDY_TAG]: 'quiero estudiarla',
};

const REVIEW_WARNING = 'Ojo: la app leyó la captura automáticamente y no estaba segura de algún dato; si algo de lo que te escribo no cuadra con la captura, fíate de la captura.';

const ESTIMATED_WARNING = 'es una captura de pantalla de la mesa a media mano, no la repetición: se ven el bote, las apuestas de esa calle y a quién le tocaba, pero no la acción anterior. Supón que hice fold justo después; el resultado es una estimación de lo que llevaba puesto. Juzga sobre todo esa decisión, no inventes la acción que no se ve y dime si fold era lo correcto.';

/** Importe en ciegas grandes, con signo. */
function bbs(cny: number, s: Settings, signed = true): string {
  const bb = round2(cny / s.stakes.bb);
  return `${signed && bb > 0 ? '+' : ''}${bb} bb`;
}

/** Importe en ciegas grandes y, entre paréntesis, en CNY (y USD si el jugador ve la app en dólares). */
function money(cny: number, s: Settings): string {
  const usd = s.displayCurrency === 'USD' ? `, ${fmtMoney(cny, { currency: 'USD', cnyPerUsd: s.cnyPerUsd })}` : '';
  return `${bbs(cny, s)} (${fmtCny(cny)}${usd})`;
}

/** Cómo se quiere el análisis, igual para una mano que para las manos de un día. */
function analysisFormat(s: Settings): string[] {
  const { bb, straddle } = s.stakes;
  return [
    'Cómo quiero el análisis:',
    `- Háblame siempre en big blinds (bb): apuestas, botes, stacks y resultados. 1 bb = ¥${bb}; el straddle es de ${round2(straddle / bb)} bb. No uses yuanes ni dólares.`,
    '- Desglosa las manos una por una y, en cada una, sigue este orden:',
    '  1. Qué tenía el rival: sus cartas si se ven en la captura (no las recuerdo); si no se ven, su rango probable según cómo jugó.',
    '  2. El tablero y la acción calle por calle: empieza cada calle con sus cartas (flop: 3 cartas, turn: la 4.ª, river: la 5.ª) y luego qué hice yo y qué hizo el rival, con los tamaños en bb. Ejemplo: "Flop K♦ 7♣ 2♥ (bote 12 bb): yo bet 4 bb, él call."',
    '  3. Qué decisiones estuvieron bien y cuáles mal, y por qué (rangos, odds, tamaños). Señala la acción que causa el conflicto: la decisión clave de la mano.',
    '  4. Qué hice y qué debía haber hecho en esa decisión, como acciones (fold, check, call, bet o raise, con el tamaño en bb si lo hay); por ejemplo "hice call de 15 bb, mejor fold". No lo expreses como bb ganadas o que pude ganar.',
    '  5. Resultado en bb y la conclusión en una línea.',
    '  6. Puntuación del 1 al 10 de mis decisiones, no del resultado. Empieza en 10 y baja solo por errores concretos:',
    '     - 10: sin correcciones, o solo hay alternativas igual de válidas.',
    '     - 9: un ajuste menor, por ejemplo de tamaño.',
    '     - 7-8: un error pequeño, o una decisión discutible con una opción mejor.',
    '     - 5-6: un error claro en una decisión importante.',
    '     - 1-4: un error grave o varios errores claros.',
    '     Si la nota es menor de 10, escribe: "Descuento: [calle], hice [acción], mejor [acción], porque [motivo]", con acciones como en el punto 4 (por ejemplo "Descuento: river, hice call de 20 bb, mejor fold, porque…"), nunca bb ganadas frente a bb que pude ganar. Si no puedes completar esa frase, la nota es 10.',
    '  Reglas para puntuar:',
    '  - Júzgame con lo que yo sabía en ese momento: el rango del rival, no sus cartas reveladas. La suerte y los outs no cambian la nota.',
    '  - Separa "error" de "alternativa válida". Una alternativa no baja puntos.',
    '  - Si una mano trae mi razonamiento, evalúalo: di si mi lectura era razonable antes de puntuar. No me des la razón por sistema.',
    '  - No subas notas por amabilidad: si hay un error, dilo y descuéntalo.',
    '  - Antes de la tabla final, revisa que cada nota coincida con los puntos 3 y 4 y que errores parecidos tengan descuentos parecidos.',
  ];
}

/** Texto para pedirle a Claude que analice la mano: los datos que guarda la app y lo que se quiere de la respuesta. */
export function handAnalysisPrompt(hand: Hand, s: Settings): string {
  const { sb, bb, straddle } = s.stakes;
  const marks = hand.tags.filter((t) => t in MARK_LABELS).map((t) => MARK_LABELS[t]);
  const otherTags = hand.tags.filter((t) => !(t in MARK_LABELS) && t !== REVIEW_TAG && t !== ESTIMATED_TAG);
  const lines = [
    'Analiza esta mano de póker que jugué. Te adjunto la captura de la repetición de la mano.',
    '',
    `Juego: No Limit Hold'em rápido, ciegas ¥${sb}/¥${bb} con straddle de ¥${straddle}. Mi nombre en la mesa es "${s.heroName}".`,
    ...(hand.num ? [`Número de la mano en mi app: #${hand.num}.`] : []),
    `Mi mano: ${hand.heroCards.map(formatCard).join(' ')} en ${hand.heroPosition}.`,
    `Tablero: ${hand.board.map(formatCard).join(' ') || 'no se vio (la mano terminó antes del flop)'}.`,
    `Resultado: ${money(hand.heroResultCny, s)}${wentToShowdown(hand) ? ', llegó a showdown' : ''}.`,
  ];
  if (hand.kind === 'allin' && hand.allin) {
    const a = hand.allin;
    lines.push(
      `All-in en ${a.street} con ${Math.round(a.heroEquity * 100)}% de equity: bote ${bbs(a.potContested, s, false)}, puse ${bbs(a.heroInvested, s, false)}, EV ${bbs(allinEv(a), s)}, suerte ${bbs(handLuck(hand), s)}.`,
    );
  }
  if (marks.length) lines.push(`Cómo la clasifiqué: ${marks.join(', ')}.`);
  if (otherTags.length) lines.push(`Etiquetas: ${otherTags.join(', ')}.`);
  if (hand.note) lines.push(`Mi razonamiento: ${hand.note}`);
  if (hand.tags.includes(ESTIMATED_TAG)) lines.push(`Ojo: ${ESTIMATED_WARNING}`);
  if (hand.tags.includes(REVIEW_TAG)) lines.push(REVIEW_WARNING);
  lines.push(
    '',
    ...analysisFormat(s),
    '',
    'Si clasifiqué mal la mano (por ejemplo, la llamé cooler y no lo es), dímelo. Si falta información en la captura, pregúntamela.',
  );
  return lines.join('\n');
}

/** Cuántas manos (con su captura) van en cada tanda del análisis de un día: las apps de chat limitan las imágenes por mensaje. */
/** Chrome en Android no comparte más de 10 archivos a la vez: 9 capturas + analisis.txt. */
export const DAY_BATCH_SIZE = 9;

/**
 * Las manos con captura, de la que más pinta tiene de merecer revisión a la que menos: botes grandes, las marcadas como
 * que quiero estudiar, las mal jugadas y las que tienen nota. Los coolers y flips preflop cuentan poco: ahí no hay decisiones que discutir.
 */
export function rankInterestingHands(hands: Hand[], s: Settings): Hand[] {
  const score = (h: Hand) => {
    const preflopLuck = h.allin?.street === 'preflop' && (isCooler(h) || isFlip(h));
    let n = Math.abs(h.heroResultCny / s.stakes.bb) * (preflopLuck ? 0.2 : 1);
    if (isBadPlay(h)) n += 100;
    if (h.note) n += 30;
    if (isStudy(h)) n += 1000;
    return n;
  };
  return hands.filter((h) => h.imageId).sort((a, b) => score(b) - score(a));
}

/** Las manos con captura repartidas en tandas: la primera, las más interesantes; dentro de cada tanda, por hora. */
export function dayBatches(hands: Hand[], s: Settings, size = DAY_BATCH_SIZE): Hand[][] {
  const ranked = rankInterestingHands(hands, s);
  const batches: Hand[][] = [];
  for (let i = 0; i < ranked.length; i += size) batches.push(ranked.slice(i, i + size).sort((a, b) => a.playedAt - b.playedAt));
  return batches;
}

/** Qué tanda del día se manda: sus manos y cuántas tandas hay en total. */
export interface DayBatch { hands: Hand[]; index: number; total: number }

/** Nombre del archivo de la captura de la mano número `n` (sin extensión). */
export const dayImageName = (n: number) => `mano-${String(n).padStart(2, '0')}`;

/** Pide las notas de los rivales en un bloque que la app sabe leer (`parseNotes`). `example`: una mano de la tanda, para enseñar el formato. */
function playerNotesRequest(day: string, example: string): string[] {
  return [
    'Notas de jugadores: si en estas manos algún rival hizo algo que me convenga recordar cuando vuelva a jugar con él, pásamelo para guardarlo en mi app.',
    '- Sirve lo que revele cómo juega y me ayude a decidir contra él: un farol o un call muy ligero que enseñó, un tamaño raro, un limp o un 3-bet con una mano inesperada, demasiada pasividad.',
    '- Anota también a los jugadores regulares, los que juegan bien: por ejemplo, "Hace buenos tamaños de apuesta con manos por valor" o "Hace check con manos fuertes en flop y turn buscando el check-raise". Deja fuera solo a quien no enseñó nada de su forma de jugar.',
    '- Escribe la nota como una tendencia general y qué hacer contra él, en dos frases cortas. Por ejemplo: "Paga con manos débiles en el straddle y hace 3-bet de más. Resúbele por valor, no de farol" o "Apuesta flop y turn y se rinde en el river. Aguántale con una pareja y ataca el river cuando pase".',
    '- Cuando la mano concreta es lo que lo retrata, dila en la nota: por ejemplo, "Va all-in preflop con AQo", "Va all-in preflop con JJ o TT" o "Paga el river con tercera pareja". Si no aporta, quédate en la tendencia general.',
    '- No cuentes la mano entera, con su tablero, sus tamaños y su secuencia: la app ya la enlaza.',
    '- Copia el nombre exactamente como sale en la captura. Si no se lee bien, no inventes: deja fuera esa nota. No hagas notas sobre mí.',
    '- Ponle a cada jugador un color según el nivel que muestra en todas las manos que te paso:',
    '  - azul: un maníaco, una máquina de perder dinero que hace locuras.',
    '  - verde: un recreacional; suele jugar mal, pero sin las locuras del azul.',
    '  - amarillo: un regular promedio, alguien que juega bien.',
    '  - rojo: un jugador avanzado, claramente superior al promedio.',
    '  - gris: lo que vi no alcanza para saberlo. Que ganara o perdiera la mano no decide el color.',
    'Termina la respuesta con este bloque de código, una línea por nota, con el número y la hora de la mano tal como salen en la lista:',
    '```',
    `${NOTES_HEADER} ${day}`,
    `NombreDelJugador | ${example} | verde | su tendencia y qué hacer contra él`,
    '```',
    'Si nadie merece nota, deja el encabezado y escribe debajo "ninguna".',
  ];
}

/** Texto para pedir el análisis de una tanda de un día: el resumen, todas las manos numeradas y cuáles van en esta tanda. */
export function dayAnalysisPrompt(day: string, chunks: SessionChunk[], hands: Hand[], batch: DayBatch, s: Settings): string {
  const { sb, bb, straddle } = s.stakes;
  const a = aggregate(chunks, hands);
  const sorted = [...hands].sort((x, y) => x.playedAt - y.playedAt);
  const number = (h: Hand) => h.num ?? 0; // la página no deja enviar el día hasta que todas tienen número
  const inBatch = new Set(batch.hands.map((h) => h.id));
  const batchNumbers = batch.hands.map(number).sort((x, y) => x - y);
  const lines = [
    `Analiza mi sesión de póker del ${fmtDay(day)}. Te paso el resumen del día y la lista de las manos que guardé.`,
    '',
    `Juego: No Limit Hold'em rápido, ciegas ¥${sb}/¥${bb} con straddle de ¥${straddle}. Mi nombre en la mesa es "${s.heroName}".`,
    `Resultado del día: ${money(a.resultCny, s)} en ${a.hands} manos jugadas, ${fmtDuration(a.durationSec)} de juego, ${fmtNum(a.bbPer100, 2)} bb/100.`,
  ];
  if (a.allins) lines.push(`All-ins con equity: ${a.allins}; suerte (real − EV) ${bbs(a.luckCny, s)}.`);
  const marked = [
    a.coolers && `coolers ${a.coolers} (${bbs(a.coolerCny, s)})`,
    a.flips && `flips ${a.flips} (${bbs(a.flipCny, s)})`,
    a.badBeats && `bad beats ${a.badBeats} (${bbs(a.badBeatCny, s)})`,
    a.badPlays && `mal jugadas ${a.badPlays} (${bbs(a.badPlayCny, s)})`,
    a.wellPlayed && `bien jugadas ${a.wellPlayed} (${bbs(a.wellPlayedCny, s)})`,
  ].filter(Boolean);
  if (marked.length) lines.push(`Mis marcas: ${marked.join(', ')}.`);
  lines.push('', `Manos guardadas (${sorted.length}), en orden. El número de cada mano es único en toda mi app: úsalo siempre para referirte a ella.`);
  sorted.forEach((h) => {
    const parts = [
      `#${number(h)} ${fmtTime(h.playedAt)}`,
      h.heroPosition,
      h.heroCards.map(formatCard).join(''),
      `tablero ${h.board.map(formatCard).join(' ') || '—'}`,
      bbs(h.heroResultCny, s) + (wentToShowdown(h) ? ', showdown' : ''),
    ];
    if (h.kind === 'allin' && h.allin) parts.push(`all-in ${h.allin.street} ${Math.round(h.allin.heroEquity * 100)}%, EV ${bbs(allinEv(h.allin), s)}`);
    const marks = h.tags.map((t) => (t === REVIEW_TAG ? 'lectura dudosa' : MARK_LABELS[t] ?? t));
    if (marks.length) parts.push(marks.join(', '));
    if (h.note) parts.push(`mi razonamiento: ${h.note}`);
    if (inBatch.has(h.id)) parts.push(`captura: ${dayImageName(number(h))}`);
    lines.push(parts.join(' · '));
  });
  const what = batch.hands.length
    ? [
        `${batch.total > 1 ? `Esta es la tanda ${batch.index + 1} de ${batch.total}. ` : ''}Adjunto ${batchNumbers.length === 1 ? 'la captura de la mano' : `las capturas de ${batchNumbers.length} manos`} ${batchNumbers.map((n) => `#${n}`).join(', ')}; cada archivo se llama como el número de la lista (${dayImageName(batchNumbers[0])} es la #${batchNumbers[0]}).`,
        `${batchNumbers.length === 1 ? 'Analiza esa mano a fondo.' : 'Analiza todas esas manos, una por una y en orden, sin saltarte ninguna.'} En los coolers y flips preflop basta un análisis breve.${batch.total > 1 ? ' Las demás manos de la lista van en otras tandas: aquí úsalas solo como contexto.' : ''}`,
      ]
    : ['No adjunto capturas. Elige de la lista las manos más interesantes y analízalas con los datos que hay; si necesitas la captura de alguna, pídemela por su número.'];
  const notes: string[] = [];
  if (hands.some(isStudy)) notes.push('Las marcadas «quiero estudiarla» son las que más me interesan: analízalas con más detalle.');
  if (hands.some((h) => h.tags.includes(ESTIMATED_TAG))) notes.push(`Cada mano marcada «${ESTIMATED_TAG}» ${ESTIMATED_WARNING}`);
  if (hands.some((h) => h.tags.includes(REVIEW_TAG))) notes.push('En las de «lectura dudosa» la app no estaba segura de algún dato al leer la captura: si algo no cuadra, fíate de la captura.');
  lines.push(
    '',
    ...what,
    ...notes,
    '',
    ...analysisFormat(s),
    '',
    `Al final, haz una tabla con el número de cada mano analizada, su resultado en bb, su puntuación y una columna "Motivo del descuento" (en las manos con 10, pon "—"); no calcules la nota media, que mi app la saca dando más peso a los botes grandes. Luego dime qué patrones o errores repetidos ves en ${batch.total > 1 ? 'estas manos' : 'el día'} y en qué debería enfocarme.`,
  );
  // Los nombres de los rivales solo se ven en las capturas.
  if (batch.hands.length) {
    const first = batch.hands[0];
    lines.push('', ...handTagsRequest(day, batch.hands), '', ...playerNotesRequest(day, `#${number(first)} ${fmtTime(first.playedAt)}`));
  }
  return lines.join('\n');
}
