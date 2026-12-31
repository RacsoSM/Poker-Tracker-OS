import { round2 } from './format';

export interface AllinInference { heroInvested: number; potContested: number; ambiguous: boolean }

// Respaldo para cuando no se pueden leer las acciones del héroe: bote e inversión a partir de los
// resultados netos de la columna RIVER (spec §4.2). Sale mal con seguro de all-in (el neto del
// rival ya trae lo que cobró) y con botes divididos (la mayor pérdida puede ser de alguien que se
// retiró), así que lo que devuelve queda siempre en duda.
export function inferPot(heroResult: number, others: number[], equityPlayers: number): AllinInference {
  const losses = others.filter((r) => r < 0).map((r) => -r);
  const winners = others.filter((r) => r > 0);
  let heroInvested: number;
  let potContested: number;
  if (heroResult < 0) {
    heroInvested = -heroResult;
    potContested = heroInvested + Math.max(0, ...winners);
  } else {
    heroInvested = Math.max(0, ...losses);
    potContested = heroInvested + heroResult;
  }
  const positiveCount = winners.length + (heroResult > 0 ? 1 : 0);
  const missingWinner = heroResult < 0 && winners.length === 0;
  const ambiguous = equityPlayers > 2 || Math.abs(heroResult) < 0.005 || positiveCount > 1 || heroInvested === 0 || missingWinner;
  return { heroInvested: round2(heroInvested), potContested: round2(potContested), ambiguous };
}

export type ActionVerb = 'fold' | 'check' | 'call' | 'raise';

/**
 * Una fila de acción de la captura. `player` es el nombre tal como lo leyó el OCR (puede venir mal).
 * `allIn`: la fila lleva debajo la etiqueta "All-in".
 */
export interface PlayerAction { player: string; hero: boolean; verb: ActionVerb; amount: number | null; allIn?: boolean }
export interface BlindPost { player: string; hero: boolean; amount: number }

export interface HandActions {
  /** Ciegas y straddle: lo que cada uno lleva puesto al empezar el pre-flop. */
  blinds: BlindPost[];
  /** Acciones de pre-flop, flop, turn y river, en orden. */
  streets: PlayerAction[][];
  /** Bote al empezar el river (el importe sobre la columna RIVER), si se leyó. */
  riverPot: number | null;
}

const HERO = '\u0000hero';
const EPS = 0.02;

// Dos lecturas del mismo nombre en filas distintas. Los nombres chinos salen distintos casi en
// cada fila; si se confunden dos jugadores, la suma de aportaciones no cuadra con el bote y
// el cálculo por jugador se descarta.
function sameName(a: string, b: string): boolean {
  return a.length >= 2 && a === b;
}

function keyOf(p: { player: string; hero: boolean }, i: number): string {
  if (p.hero) return HERO;
  const k = p.player.toLowerCase().replace(/[^a-z0-9]/g, '');
  return k.length >= 2 ? k : `\u0000row${i}`;
}

/**
 * Lo que mete cada jugador en cada calle. "Raise X" (y "Bet X") es lo que el jugador lleva puesto
 * en esa calle en total; "Call X" es solo lo que añade. Las ciegas cuentan como lo puesto al
 * empezar el pre-flop. Devuelve, por calle, cuánto lleva cada jugador.
 */
function streetTotals(a: HandActions): Map<string, number>[] {
  let row = 0;
  return a.streets.map((actions, s) => {
    const totals = new Map<string, number>();
    const find = (p: { player: string; hero: boolean }) => {
      const k = keyOf(p, row++);
      if (p.hero || totals.has(k)) return k;
      for (const existing of totals.keys()) if (sameName(existing, k)) return existing;
      return k;
    };
    if (s === 0) {
      for (const b of a.blinds) {
        const k = find(b);
        totals.set(k, (totals.get(k) ?? 0) + b.amount);
      }
    }
    for (const act of actions) {
      if (act.amount === null || (act.verb !== 'call' && act.verb !== 'raise')) continue;
      const k = find(act);
      const prev = totals.get(k) ?? 0;
      const level = Math.max(0, ...totals.values());
      let next: number;
      if (act.verb === 'raise') next = Math.max(prev, act.amount);
      // "Call X" con la etiqueta "All-in" es lo que el jugador lleva en la calle en total (se queda
      // sin fichas, a menudo por menos de la apuesta). Sin la etiqueta, X es lo que añade. Un call
      // nunca pasa de la apuesta más alta: si sumando se pasaría, X ya era el total.
      else if (act.allIn) next = Math.max(prev, Math.min(act.amount, level || act.amount));
      else if (level > 0 && prev + act.amount > level + EPS) next = act.amount <= level + EPS ? Math.max(prev, act.amount) : level;
      // Un call sin "All-in" iguala la apuesta más alta: si sumando no llega es que no se reconoció
      // al jugador en su fila anterior (el nombre salió distinto).
      else next = Math.max(prev + act.amount, level);
      totals.set(k, next);
    }
    return totals;
  });
}

/** Lo que el héroe metió en la mano según sus propias acciones, ciegas y straddle incluidos; null si no aparece en ninguna. */
export function heroInvestedFromActions(a: HandActions): number | null {
  if (!a.blinds.some((b) => b.hero) && !a.streets.some((s) => s.some((x) => x.hero))) return null;
  return round2(streetTotals(a).reduce((x, m) => x + (m.get(HERO) ?? 0), 0));
}

// Si el que más metió en una calle no tiene quien le iguale, el exceso se le devuelve.
function capUncalled(street: Map<string, number>): Map<string, number> {
  const sorted = [...street.entries()].sort((x, y) => y[1] - x[1]);
  if (sorted.length < 2) return street;
  const out = new Map(street);
  out.set(sorted[0][0], Math.min(sorted[0][1], sorted[1][1]));
  return out;
}

const total = (c: Map<string, number>) => [...c.values()].reduce((x, y) => x + y, 0);

/**
 * Bote e inversión del héroe para el EV de un all-in a partir de las acciones de la mano:
 *   EV = equity × bote − invertido_héroe
 * `heroInvested` es todo lo que el héroe metió (ciegas incluidas) menos lo que se le devuelva por
 * no tener quien le iguale. `potContested` es la suma de los botes en los que participa el héroe:
 * en cada calle entra de cada jugador como mucho lo mismo que puso el héroe (el resto va a botes
 * laterales o se le devuelve a quien no tuvo quien le igualara). Nunca se usan los resultados
 * netos de los demás: el seguro de un rival no cambia el bote.
 *
 * Se cuenta calle a calle porque los nombres se leen mal y el mismo jugador sale con nombres
 * distintos en cada columna. El bote del river (que la sala da con lo no igualado incluido) es la
 * referencia: se le resta lo que queda fuera de los botes del héroe. Si la suma de lo apostado no
 * cuadra con ese bote (se confundió a alguien o faltó una fila), el resultado queda en duda.
 */
export function allinFromActions(a: HandActions): AllinInference | null {
  if (heroInvestedFromActions(a) === null) return null;
  const streets = streetTotals(a);
  const capped = streets.map(capUncalled);
  const heroAt = (i: number) => capped[i].get(HERO) ?? 0;
  const hero = capped.reduce((x, _, i) => x + heroAt(i), 0);
  // Lo de cada calle que entra en los botes del héroe.
  const inHeroPots = streets.map((m, i) => [...m.values()].reduce((y, v) => y + Math.min(v, heroAt(i)), 0));
  const raw = streets.map(total);
  const beforeRiver = raw.slice(0, 3).reduce((x, y) => x + y, 0);
  const cappedBeforeRiver = capped.slice(0, 3).reduce((x, m) => x + total(m), 0);
  if (a.riverPot === null) {
    return { heroInvested: round2(hero), potContested: round2(inHeroPots.reduce((x, y) => x + y, 0)), ambiguous: true };
  }
  const consistent = Math.abs(beforeRiver - a.riverPot) <= EPS || Math.abs(cappedBeforeRiver - a.riverPot) <= EPS;
  // Si la sala no incluyó lo no igualado en el bote, ya está restado.
  const pot0 = Math.abs(cappedBeforeRiver - a.riverPot) <= EPS && Math.abs(beforeRiver - a.riverPot) > EPS ? cappedBeforeRiver : beforeRiver;
  const outside = pot0 - inHeroPots.slice(0, 3).reduce((x, y) => x + y, 0);
  const pot = a.riverPot - outside + (inHeroPots[3] ?? 0);
  return { heroInvested: round2(hero), potContested: round2(pot), ambiguous: !consistent };
}

/** Fila de resultado de un jugador: lo que ganó o perdió y si enseña sus cartas. */
export interface PlayerResult { net: number | null; shown: boolean }

// Al leer cifras pequeñas se pierde a veces el último céntimo ("70.3" por "70.35").
const CONFIRM_EPS = 0.1;

/**
 * Lo que se le pudo devolver a quien apostó de más, si cada jugador metió `invested` en total:
 * el exceso de alguna calle, lo que el héroe puso por encima, o una apuesta preflop más alta.
 */
function uncalledAmounts(a: HandActions, invested: number): number[] {
  const byStreet = streetTotals(a).map((m) => total(m) - total(capUncalled(m)));
  const hero = heroInvestedFromActions(a) ?? 0;
  const preflop = a.streets[0].map((x) => (x.amount ?? 0) - invested);
  return [...byStreet, hero - invested, ...preflop].filter((x) => x > EPS);
}

/**
 * Bote e inversión de un all-in entre el héroe y un solo rival, a partir de los resultados:
 *   si pierde,  invertido = lo que perdió;             si gana,  invertido = lo ganado − dinero muerto
 *   bote = 2 × invertido + dinero muerto
 * El dinero muerto es lo que perdieron los que se retiraron, que nunca llevan seguro. El neto del
 * rival no se usa (con seguro no dice lo que apostó), salvo para deducir lo de una fila que no se
 * pudo leer: entre todos suman cero.
 *
 * No depende de reconocer al héroe en cada acción, que es donde falla `allinFromActions`. A cambio
 * no sirve si el héroe cobró seguro o hubo bote dividido, así que `ambiguous` solo es false si el
 * bote del river lo confirma: coincide, o lo que le sobra es justo una apuesta sin igualar.
 */
export function allinFromResults(hero: number, others: PlayerResult[], a: HandActions): AllinInference | null {
  if (Math.abs(hero) < EPS || a.riverPot === null) return null;
  const rivals = others.filter((o) => o.shown || (hero < 0 && o.net !== null && o.net > 0)).filter((o) => hero > 0 || o.net === null || o.net > 0);
  const riverPot = a.riverPot;
  const found = rivals.flatMap((rival) => {
    const folded = others.filter((o) => o !== rival);
    if (folded.some((o) => o.net !== null && o.net > 0)) return [];
    let dead = folded.reduce((x, o) => x - (o.net ?? 0), 0);
    if (folded.some((o) => o.net === null)) {
      if (rival.net === null) return [];
      const missing = hero + rival.net - dead;
      if (missing < -EPS) return [];
      dead += missing;
    }
    const invested = hero < 0 ? -hero : hero - dead;
    const pot = 2 * invested + dead;
    // Quien se retiró no puede haber metido más que los que llegaron al final.
    if (invested <= EPS || pot > riverPot + CONFIRM_EPS || folded.some((o) => -(o.net ?? 0) > invested + EPS)) return [];
    const extra = riverPot - pot;
    const confirmed = Math.abs(extra) <= CONFIRM_EPS || uncalledAmounts(a, invested).some((u) => Math.abs(u - extra) <= CONFIRM_EPS);
    return [{ heroInvested: round2(invested), potContested: round2(pot), ambiguous: !confirmed }];
  });
  const sure = found.filter((f) => !f.ambiguous);
  return sure.length === 1 ? sure[0] : found.length === 1 ? found[0] : null;
}

/** Si el resultado del héroe es uno de los tres posibles con ese bote: perderlo, ganarlo o partirlo. */
export function matchesResult(r: AllinInference, hero: number): boolean {
  return [0, r.potContested / 2, r.potContested].some((won) => Math.abs(won - r.heroInvested - hero) <= EPS);
}

/**
 * Calle del all-in: la última con acciones, si alguien se quedó sin fichas en ella antes del river.
 * null si después se siguió apostando o pasando, o si nadie fue all-in.
 */
export function allinStreet(a: HandActions): 'preflop' | 'flop' | 'turn' | null {
  const last = a.streets.reduce((x, s, i) => (s.length ? i : x), -1);
  if (last < 0 || last > 2 || !a.streets[last].some((x) => x.allIn)) return null;
  return (['preflop', 'flop', 'turn'] as const)[last];
}
