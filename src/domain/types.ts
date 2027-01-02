export type Rank = 'A' | 'K' | 'Q' | 'J' | 'T' | '9' | '8' | '7' | '6' | '5' | '4' | '3' | '2';
export type Suit = 's' | 'h' | 'd' | 'c';
export interface Card { rank: Rank; suit: Suit }
export type Position = 'UTG' | 'UTG+1' | 'MP' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';
export type Street = 'preflop' | 'flop' | 'turn';
export type SizeClass = 'board' | 'hole';

export interface Stakes { sb: number; bb: number; straddle: number; gameType: 'fast' }

export type DisplayCurrency = 'CNY' | 'USD';

export interface Settings {
  heroName: string;
  stakes: Stakes;
  /** Moneda en que se guardan los importes: siempre la de la sala. */
  currency: 'CNY';
  /** Moneda en que se muestran resultados y estadísticas (los formularios siguen en CNY). */
  displayCurrency: DisplayCurrency;
  /** Yuanes por dólar para mostrar en USD. */
  cnyPerUsd: number;
  dayCutoffHour: number;
  lastBackupAt: number | null;
  /** Horas de juego que quiero hacer cada semana, de lunes a domingo. */
  weeklyGoalHours: number;
}

export interface SessionChunk {
  id: string;
  startedAt: number;
  resultCny: number;
  hands: number;
  durationSec: number;
  stakes: Stakes;
  /** Ausente en las sesiones agregadas a mano (no tienen captura). */
  imageId?: string;
  note?: string;
  createdAt: number;
}

export interface AllinData { street: Street; heroEquity: number; potContested: number; heroInvested: number }

export interface Hand {
  id: string;
  /** Número corto y único entre todas las manos (#120). Falta hasta que `numberHands` se lo da. */
  num?: number;
  handId: string;
  playedAt: number;
  heroPosition: Position;
  heroCards: [Card, Card];
  board: Card[];
  heroResultCny: number;
  kind: 'allin' | 'study';
  allin?: AllinData;
  /** Llegó a showdown. Los all-ins siempre cuentan como showdown; ausente en manos guardadas antes de existir el campo. */
  showdown?: boolean;
  tags: string[];
  /** Puntuación de mis decisiones (1 a 10) que dio la IA. De ellas sale la calificación del día (ver `dayRating.ts`). */
  score?: number;
  note?: string;
  /** Ausente en las manos agregadas a mano (no tienen captura). */
  imageId?: string;
  createdAt: number;
}

/** Qué clase de jugador es: azul, maníaco; verde, recreacional; amarillo, regular promedio; rojo, avanzado. */
export type PlayerColor = 'azul' | 'verde' | 'amarillo' | 'rojo';

/** Algo que conviene recordar de un rival. Los jugadores no se guardan aparte: existen mientras tengan alguna nota. */
export interface PlayerNote {
  id: string;
  player: string;
  text: string;
  /** Día de juego (AAAA-MM-DD). Ausente si la nota pegada no lo decía. */
  day?: string;
  /** `Hand.id` de la mano de la que sale, si se pudo reconocer. */
  handRef?: string;
  /** Color que propuso la IA al escribir esta nota; ausente si no lo tenía claro. */
  color?: PlayerColor;
  /** Color que elegí yo para el jugador (`gris`, sin identificar). Va en todas sus notas y manda sobre el de la IA. */
  ownColor?: PlayerColor | 'gris';
  source: 'ia' | 'manual';
  createdAt: number;
}

/** Calificación de un día de juego guardada, del 1 al 10. Sin ella, la del día se calcula con sus manos (`resolveRating`). */
export interface DayRating {
  /** Día de juego (AAAA-MM-DD). */
  id: string;
  rating: number;
  /** La escribí yo. Ausente en las guardadas antes de existir el campo. */
  manual?: boolean;
}

export type HandValues = Omit<Hand, 'id' | 'num' | 'score' | 'createdAt' | 'imageId'>;

export interface StoredImage { id: string; bytes: Uint8Array; mime: string; width: number; height: number }

export const DEFAULT_SETTINGS: Settings = {
  heroName: 'RacsoSM',
  stakes: { sb: 1, bb: 2, straddle: 4, gameType: 'fast' },
  currency: 'CNY',
  displayCurrency: 'CNY',
  // Cambio medio USD/CNY a mediados de octubre de 2026 (≈6.69); se puede ajustar en Ajustes.
  cnyPerUsd: 6.69,
  dayCutoffHour: 6,
  lastBackupAt: null,
  weeklyGoalHours: 28,
};

export const POSITIONS: Position[] = ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
export const STREETS: Street[] = ['preflop', 'flop', 'turn'];
