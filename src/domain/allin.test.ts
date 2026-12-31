import { describe, expect, it } from 'vitest';
import { allinFromActions, allinFromResults, allinStreet, heroInvestedFromActions, inferPot, matchesResult, type HandActions } from './allin';
import { round2 } from './format';
import { allinEv } from './stats';

const OTHERS_WHEN_BTN_HERO = [191.1, -28, -4, -2, -1, 0, 0];
const OTHERS_WHEN_CO_HERO = [-156.1, -28, -4, -2, -1, 0, 0];

describe('inferPot', () => {
  it('héroe pierde heads-up (BTN de la mano de prueba)', () => {
    expect(inferPot(-156.1, OTHERS_WHEN_BTN_HERO, 2)).toEqual({ heroInvested: 156.1, potContested: 347.2, ambiguous: false });
  });
  it('héroe gana heads-up (CO de la mano de prueba)', () => {
    expect(inferPot(191.1, OTHERS_WHEN_CO_HERO, 2)).toEqual({ heroInvested: 156.1, potContested: 347.2, ambiguous: false });
  });
  it('marca ambiguo con 3+ jugadores en el all-in', () => {
    expect(inferPot(-100, [150, -50], 3).ambiguous).toBe(true);
  });
  it('marca ambiguo con bote dividido o resultado cero', () => {
    expect(inferPot(0, [0, -2], 2).ambiguous).toBe(true);
    expect(inferPot(20, [20, -40], 2).ambiguous).toBe(true);
  });
  it('marca ambiguo si el héroe pierde y no se leyó ningún ganador', () => {
    expect(inferPot(-156.1, [-28, -1, -2], 2).ambiguous).toBe(true);
  });
});

const act = (player: string, verb: 'fold' | 'check' | 'call' | 'raise', amount: number | null = null, allIn = false) =>
  ({ player, hero: player === 'RacsoSM', verb, amount, allIn });
const blind = (player: string, amount: number) => ({ player, hero: player === 'RacsoSM', amount });

// Mano #11 del 18/12/2026 (ID 1354043128291176448): AK de 慎独7 contra A9 del héroe en el turn.
// El rival compró seguro y su neto (-128.20) ya trae los 87.00 que cobró: no sirve para el EV.
const HAND_11: HandActions = {
  blinds: [blind('xHaema', 1), blind('假0', 2), blind('Lakshmi55', 4)],
  streets: [
    [act('Licvidator', 'fold'), act('jwm00', 'fold'), act('bonker', 'fold'), act('RacsoSM', 'raise', 12), act('慎独7', 'call', 12), act('xHaema', 'fold'), act('假0', 'fold'), act('Lakshmi55', 'fold')],
    [act('RacsoSM', 'raise', 24), act('慎独7', 'call', 24)],
    [act('RacsoSM', 'raise', 81), act('慎独7', 'raise', 179.2, true), act('RacsoSM', 'call', 98.2)],
    [],
  ],
  riverPot: 437.4,
};

// Mano #13 del 18/12/2026 (ID 1354042168622338048): AA contra AA, bote dividido.
const HAND_13: HandActions = {
  blinds: [blind('吴帅578', 1), blind('RacsoSM', 2), blind('BlackFish382', 4)],
  streets: [
    [
      act('罗Luo尔er', 'call', 4), act('Lakshmi55', 'fold'), act('xHaema', 'fold'), act('maclinde', 'call', 4), act('德克萨斯之狐', 'call', 4),
      act('吴帅578', 'fold'), act('RacsoSM', 'raise', 30), act('BlackFish382', 'fold'), act('罗Luo尔er', 'fold'),
      act('maclinde', 'raise', 118.75, true), act('德克萨斯之狐', 'fold'), act('RacsoSM', 'call', 88.75),
    ],
    [], [], [],
  ],
  riverPot: 250.5,
};

describe('allinFromActions (EV = equity × bote − invertido_héroe)', () => {
  it('#11: invertido 12 + 24 + 179.20 = 215.20 y bote 437.40, aunque el rival cobrara seguro', () => {
    expect(heroInvestedFromActions(HAND_11)).toBe(215.2);
    const r = allinFromActions(HAND_11)!;
    expect(r).toEqual({ heroInvested: 215.2, potContested: 437.4, ambiguous: false });
    const ev = allinEv({ street: 'turn', heroEquity: 0.23, ...r });
    expect(ev).toBe(-114.6); // -57.30 bb
    expect(round2(222.2 - ev)).toBe(336.8); // suerte +168.40 bb
  });

  it('#13: bote dividido, invertido 118.75 (ciega incluida) y bote 250.50; no usa el neto de quien se retiró', () => {
    const r = allinFromActions(HAND_13)!;
    expect(r).toEqual({ heroInvested: 118.75, potContested: 250.5, ambiguous: false });
    const ev = allinEv({ street: 'preflop', heroEquity: 0.5, ...r });
    expect(ev).toBe(6.5); // +3.25 bb
    expect(round2(6.5 - ev)).toBe(0); // suerte 0
  });

  it('comprobación: sin seguro del héroe, invertido = cobrado del bote − neto', () => {
    expect(round2(437.4 - 222.2)).toBe(allinFromActions(HAND_11)!.heroInvested);
    expect(round2(250.5 / 2 - 6.5)).toBe(allinFromActions(HAND_13)!.heroInvested);
  });

  it('lo no igualado se le devuelve al héroe y no entra en el bote', () => {
    // El héroe sube a 168 all-in en el turn; el rival paga all-in por 113.65 en total.
    const a: HandActions = {
      blinds: [blind('sb', 1), blind('bb', 2), blind('str', 4)],
      streets: [
        [act('RacsoSM', 'raise', 12), act('str', 'call', 8)],
        [act('str', 'raise', 18), act('RacsoSM', 'call', 18)],
        [act('str', 'raise', 63), act('RacsoSM', 'raise', 168, true), act('str', 'call', 113.65, true)],
        [],
      ],
      riverPot: 344.65,
    };
    expect(allinFromActions(a)).toEqual({ heroInvested: 143.65, potContested: 290.3, ambiguous: false });
  });

  it('con bote lateral, el héroe solo cuenta lo que entra en los botes que disputa', () => {
    // El héroe va all-in por 50; A y B pagan y siguen apostando 100 más cada uno en otra calle.
    const a: HandActions = {
      blinds: [blind('Alicia', 1), blind('Beto', 2)],
      streets: [
        [act('RacsoSM', 'raise', 50, true), act('Alicia', 'call', 49), act('Beto', 'call', 48)],
        [act('Alicia', 'raise', 100), act('Beto', 'call', 100)],
        [], [],
      ],
      riverPot: 350,
    };
    expect(allinFromActions(a)).toEqual({ heroInvested: 50, potContested: 150, ambiguous: false });
    // Con los nombres mal leídos (las ciegas no se reconocen en el call) sale lo mismo, en duda.
    const misread = { ...a, blinds: [blind('A1', 1), blind('B2', 2)] };
    expect(allinFromActions(misread)).toEqual({ heroInvested: 50, potContested: 150, ambiguous: true });
  });

  it('si la suma no cuadra con el bote del river, toma ese bote y lo deja en duda', () => {
    expect(allinFromActions({ ...HAND_11, riverPot: 440 })).toEqual({ heroInvested: 215.2, potContested: 440, ambiguous: true });
  });

  it('sin filas del héroe no hay cálculo por acciones', () => {
    expect(allinFromActions({ blinds: [], streets: [[act('x', 'fold')], [], [], []], riverPot: 10 })).toBeNull();
  });
});

const res = (net: number, shown = false) => ({ net, shown });

describe('allinFromResults', () => {
  // Mano #871: el lector no reconoció al héroe en su raise a 12 y al EV le faltaba esa parte.
  const HAND_871: HandActions = {
    blinds: [blind('rival', 1), blind('ciegaG', 2), blind('strad', 4)],
    streets: [
      [act('Raise', 'raise', 12), act('Kk', 'call', 12), act('rival', 'call', 11), act('ciegaG', 'fold'), act('strad', 'call', 8)],
      [act('RacsoSM', 'raise', 26), act('Kk2', 'call', 26), act('rival', 'raise', 145.53, true), act('RacsoSM', 'call', 119.53), act('Kk', 'fold')],
      [], [],
    ],
    riverPot: 367.06,
  };

  it('héroe gana: lo ganado menos el dinero muerto, confirmado por el bote del river', () => {
    const byActions = allinFromActions(HAND_871)!;
    expect(matchesResult(byActions, 209.53)).toBe(false);
    const r = allinFromResults(209.53, [res(-157.53, true), res(-38), res(-12), res(-2), res(0)], HAND_871)!;
    expect(r).toEqual({ heroInvested: 157.53, potContested: 367.06, ambiguous: false });
    expect(matchesResult(r, 209.53)).toBe(true);
    expect(allinEv({ street: 'flop', heroEquity: 0.9, ...r })).toBe(172.82); // +86.41 bb
  });

  it('el neto del rival da igual (seguro) y quien se retiró puede enseñar sus cartas', () => {
    const r = allinFromResults(209.53, [res(-60, true), res(-38, true), res(-12), res(-2)], HAND_871)!;
    expect(r).toEqual({ heroInvested: 157.53, potContested: 367.06, ambiguous: false });
  });

  it('lo que sobra del bote del river es la apuesta sin igualar (mano #807)', () => {
    const a: HandActions = {
      blinds: [blind('sb', 1), blind('rival', 200), blind('str', 4)], // "¥2.00" leído como 200
      streets: [
        [act('otro', 'raise', 11), act('RacsoSM', 'call', 11), act('rival', 'call', 9)],
        [act('otro', 'raise', 12), act('RacsoSM', 'call', 12), act('rival', 'call', 12)],
        [act('RacsoSM', 'raise', 27), act('rival', 'raise', 155), act('RacsoSM', 'raise', 342.3, true), act('rival', 'call', 171, true)],
        [],
      ],
      riverPot: 587.3,
    };
    const others = [res(-194, true), res(-23), res(-4), res(-1)];
    expect(allinFromResults(222, others, a)).toEqual({ heroInvested: 194, potContested: 416, ambiguous: false });
    // Con un sobrante que no es ninguna apuesta, queda en duda.
    expect(allinFromResults(222, others, { ...a, riverPot: 600 })!.ambiguous).toBe(true);
  });

  it('deduce la fila que no se pudo leer, si es una sola incógnita', () => {
    const lost = { net: null, shown: false };
    expect(allinFromResults(209.53, [res(-157.53, true), res(-38), lost, res(-2)], HAND_871)).toEqual({ heroInvested: 157.53, potContested: 367.06, ambiguous: false });
    expect(allinFromResults(209.53, [{ net: null, shown: true }, res(-38), lost, res(-2)], HAND_871)).toBeNull();
  });

  it('no sirve con bote dividido', () => {
    expect(allinFromResults(6.5, [res(6.5, true), res(-13)], HAND_13)).toBeNull();
  });
});

describe('allinStreet', () => {
  it('es la última calle con acciones, si alguien fue all-in en ella', () => {
    expect(allinStreet(HAND_11)).toBe('turn');
    expect(allinStreet(HAND_13)).toBe('preflop');
  });
  it('null si se siguió jugando o nadie fue all-in', () => {
    expect(allinStreet({ ...HAND_13, streets: [HAND_13.streets[0], [act('a', 'check')], [], []] })).toBeNull();
    expect(allinStreet({ ...HAND_11, streets: [...HAND_11.streets.slice(0, 3), [act('a', 'raise', 5, true)]] })).toBeNull();
  });
});
