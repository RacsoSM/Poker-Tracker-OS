// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { numberHands } from '../../db/numbering';
import { addChunk, addHand } from '../../db/repo';
import { DEFAULT_SETTINGS, type Card } from '../../domain/types';
import { DayDetailPage } from './DayDetailPage';

const DAY = '2026-12-23';

async function open() {
  const db = new PtDb(`t-${crypto.randomUUID()}`);
  await addChunk(db, { startedAt: new Date(2026, 11, 23, 20).getTime(), resultCny: 120, hands: 300, durationSec: 3600, stakes: DEFAULT_SETTINGS.stakes });
  render(
    <DbProvider db={db}>
      <MemoryRouter initialEntries={[`/dias/${DAY}`]}><Routes><Route path="/dias/:day" element={<DayDetailPage />} /></Routes></MemoryRouter>
    </DbProvider>,
  );
  const input = await screen.findByLabelText('Calificación');
  await waitFor(() => expect(input).toBeEnabled());
  return { db, input };
}

describe('calificación del día', () => {
  it('va justo después de resultado, manos y tiempo', async () => {
    await open();
    const labels = [...document.querySelectorAll('.stat-card .label')].map((l) => l.textContent);
    expect(labels.slice(0, 4)).toEqual(['Resultado', 'Manos', 'Tiempo', 'Calificación']);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('se guarda al escribirla (con coma o punto) y se quita al vaciarla', async () => {
    const { db, input } = await open();
    await userEvent.type(input, '7,5');
    await waitFor(async () => expect(await db.dayRatings.get(DAY)).toEqual({ id: DAY, rating: 7.5, manual: true }));
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveValue('7.5'));
    await userEvent.clear(input);
    await waitFor(async () => expect(await db.dayRatings.count()).toBe(0));
  });

  it('avisa si no está entre 1 y 10 y no la guarda', async () => {
    const { db, input } = await open();
    await userEvent.type(input, '11');
    expect(screen.getByRole('alert')).toHaveTextContent('del 1 al 10');
    await waitFor(async () => expect(await db.dayRatings.count()).toBe(0));
  });
});

describe('calificación según las manos', () => {
  const study = (min: number, heroResultCny: number) => ({
    handId: `m${min}`, playedAt: new Date(2026, 11, 23, 21, min).getTime(), heroPosition: 'BTN' as const,
    heroCards: [{ rank: 'A' as const, suit: 's' as const }, { rank: 'K' as const, suit: 's' as const }] as [Card, Card], board: [], heroResultCny, kind: 'study' as const, tags: [],
  });

  it('pesa cada mano por su bote, dice lo que costaron las de 7 o menos y vuelve a mandar al borrar la escrita a mano', async () => {
    const { db, input } = await open();
    const small = await addHand(db, study(1, 10));
    const big = await addHand(db, study(2, -190));
    await db.hands.update(small.id, { score: 10 });
    await db.hands.update(big.id, { score: 5 });
    await waitFor(() => expect(input).toHaveValue('5.3'));
    expect(screen.getByText('1 (-95 bb)')).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, '8');
    await userEvent.tab();
    expect(await screen.findByText(/Puesta a mano\. Por tus manos: 5\.3/)).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.tab();
    await waitFor(() => expect(input).toHaveValue('5.3'));
    expect(await db.dayRatings.count()).toBe(0);
  });

  it('escribir algo que no vale no convierte la de las manos en escrita a mano', async () => {
    const { db, input } = await open();
    const h = await addHand(db, study(1, 10));
    await db.hands.update(h.id, { score: 9 });
    await waitFor(() => expect(input).toHaveValue('9'));
    await userEvent.type(input, '9');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await waitFor(async () => expect(await db.dayRatings.count()).toBe(0));
  });
});

describe('filtrar las manos por etiqueta', () => {
  const rows = () => [...document.querySelectorAll('.hand-row')].map((r) => r.getAttribute('href'));

  it('al tocar una etiqueta deja solo sus manos, y al volver a tocarla o con «Ver todas» salen todas', async () => {
    const { db } = await open();
    const add = (min: number, tags: string[]) => addHand(db, {
      handId: `f${min}`, playedAt: new Date(2026, 11, 23, 21, min).getTime(), heroPosition: 'BTN',
      heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [], heroResultCny: 10, kind: 'study', tags,
    });
    const flip1 = await add(1, ['flip']);
    const cooler = await add(2, ['cooler']);
    const flip2 = await add(3, ['bien jugada', 'flip']);
    const all = [flip1, cooler, flip2].map((h) => `/manos/${h.id}`);
    await waitFor(() => expect(rows()).toEqual(all));
    const flips = screen.getByRole('button', { name: /^Flips/ });
    await userEvent.click(flips);
    await waitFor(() => expect(rows()).toEqual([all[0], all[2]]));
    expect(flips).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Flips (2 de 3 manos)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Coolers/ }));
    await waitFor(() => expect(rows()).toEqual([all[1]]));
    await userEvent.click(screen.getByRole('button', { name: 'Ver todas' }));
    await waitFor(() => expect(rows()).toEqual(all));
    await userEvent.click(flips);
    await userEvent.click(flips);
    await waitFor(() => expect(rows()).toEqual(all));
    // Sin manos de ese tipo no hay nada que filtrar.
    const badBeats = screen.getByRole('button', { name: /^Bad beats/ });
    expect(within(badBeats).getByText('0 manos')).toBeInTheDocument();
    expect(badBeats).toBeDisabled();
  });
});

describe('pegar la respuesta de Claude', () => {
  it('pone de una vez la calificación del día, las etiquetas de la mano y las notas', async () => {
    const { db } = await open();
    const hand = await addHand(db, {
      handId: 'x', playedAt: new Date(2026, 11, 23, 21, 15).getTime(), heroPosition: 'BTN',
      heroCards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }], board: [], heroResultCny: -200, kind: 'study', tags: ['flip'],
    });
    expect(await screen.findByText('Dando número a las manos nuevas…')).toBeInTheDocument();
    await numberHands(db);
    expect(await screen.findByText('#1')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Dando número a las manos nuevas…')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Pegar respuesta de Claude' }));
    await userEvent.click(screen.getByLabelText(/Respuesta de Claude/));
    await userEvent.paste('ETIQUETAS DE MANOS 2026-12-23\n#1 21:15 | 8.5 | cooler, bien jugada\n\nNOTAS DE JUGADORES 2026-12-23\nRoca | #1 21:15 | verde | Solo sube con AA');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar calificación, etiquetas y nota' }));
    await screen.findByText('Calificación del 23/12/2026: 8.5. Actualicé 1 mano. Guardé 1 nota.');
    expect(await db.hands.get(hand.id)).toMatchObject({ tags: ['cooler', 'bien jugada'], score: 8.5 });
    // Sale de las manos: no se guarda aparte.
    expect(await db.dayRatings.count()).toBe(0);
    await waitFor(() => expect(screen.getByLabelText('Calificación')).toHaveValue('8.5'));
    expect((await db.playerNotes.toArray())[0]).toMatchObject({ player: 'Roca', handRef: hand.id });
  });
});
