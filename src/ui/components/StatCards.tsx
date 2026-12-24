import type { ReactNode } from 'react';
import { fmtDuration, fmtNum, round2 } from '../../domain/format';
import type { Aggregate } from '../../domain/stats';
import { signClass } from '../format';
import { useMoney } from '../money';

/** `rating`: tarjeta de la calificación del día. Con ella, tiempo, manos y resultado van primero y la calificación justo después. */
export function StatCards({ stats, rating }: { stats: Aggregate; rating?: ReactNode }) {
  const { fmt, symbol } = useMoney();
  const adjusted = round2(stats.resultCny - stats.luckCny);
  const withoutCoolers = round2(stats.resultCny - stats.coolerCny);
  const marked = stats.coolers + stats.flips;
  const withoutCoolersOrFlips = round2(stats.resultCny - stats.coolerOrFlipCny);
  const result = { label: 'Resultado', value: fmt(stats.resultCny), cls: signClass(stats.resultCny) };
  const hands = { label: 'Manos', value: String(stats.hands), cls: '' };
  const time = { label: 'Tiempo', value: fmtDuration(stats.durationSec), cls: '' };
  const first = rating ? [time, hands, result] : [];
  const cards = [
    ...(rating ? [] : [result]),
    // Lo mismo que la línea naranja: el resultado con cada all-in cambiado por su EV.
    { label: 'Si fuera justo', value: stats.allins ? fmt(adjusted) : '—', cls: signClass(stats.allins ? adjusted : null) },
    ...(rating ? [] : [hands, time]),
    { label: `${symbol}/h`, value: stats.cnyPerHour === null ? '—' : fmt(stats.cnyPerHour), cls: signClass(stats.cnyPerHour) },
    { label: 'bb/100', value: fmtNum(stats.bbPer100, 2), cls: signClass(stats.bbPer100) },
    { label: 'Real − EV', value: stats.allins ? fmt(stats.luckCny) : '—', cls: signClass(stats.allins ? stats.luckCny : null) },
    // Manos que volverías a jugar igual: lo que se fue (o se ganó) jugando bien.
    { label: stats.wellPlayed ? `Bien jugadas (${stats.wellPlayed})` : 'Bien jugadas', value: stats.wellPlayed ? fmt(stats.wellPlayedCny) : '—', cls: signClass(stats.wellPlayed ? stats.wellPlayedCny : null) },
    // Manos que reconoces que jugaste mal: lo que te costaron (o lo que ganaste de suerte con ellas).
    { label: stats.badPlays ? `Mal jugadas (${stats.badPlays})` : 'Mal jugadas', value: stats.badPlays ? fmt(stats.badPlayCny) : '—', cls: signClass(stats.badPlays ? stats.badPlayCny : null) },
    // Las manos que marcaste como cooler o flip: cuánto se fue en ellas y cómo queda el resultado sin ellas.
    { label: stats.coolers ? `Coolers (${stats.coolers})` : 'Coolers', value: stats.coolers ? fmt(stats.coolerCny) : '—', cls: signClass(stats.coolers ? stats.coolerCny : null) },
    { label: stats.flips ? `Flips (${stats.flips})` : 'Flips', value: stats.flips ? fmt(stats.flipCny) : '—', cls: signClass(stats.flips ? stats.flipCny : null) },
    // Manos que perdiste porque el rival jugó mal y la suerte lo salvó.
    { label: stats.badBeats ? `Bad beats (${stats.badBeats})` : 'Bad beats', value: stats.badBeats ? fmt(stats.badBeatCny) : '—', cls: signClass(stats.badBeats ? stats.badBeatCny : null) },
    { label: 'Sin coolers', value: stats.coolers ? fmt(withoutCoolers) : '—', cls: signClass(stats.coolers ? withoutCoolers : null) },
    { label: 'Sin coolers ni flips', value: marked ? fmt(withoutCoolersOrFlips) : '—', cls: signClass(marked ? withoutCoolersOrFlips : null) },
  ];
  const show = (c: { label: string; value: string; cls: string }) => (
    <div key={c.label} className="stat-card">
      <div className="label">{c.label}</div>
      <div className={`value ${c.cls}`}>{c.value}</div>
    </div>
  );
  return (
    <div className="stat-cards">
      {first.map(show)}
      {rating}
      {cards.map(show)}
    </div>
  );
}
