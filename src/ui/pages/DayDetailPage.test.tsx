// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { addChunk } from '../../db/repo';
import { DEFAULT_SETTINGS } from '../../domain/types';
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
  it('va justo después de tiempo, manos y resultado', async () => {
    await open();
    const labels = [...document.querySelectorAll('.stat-card .label')].map((l) => l.textContent);
    expect(labels.slice(0, 4)).toEqual(['Tiempo', 'Manos', 'Resultado', 'Calificación']);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('se guarda al escribirla (con coma o punto) y se quita al vaciarla', async () => {
    const { db, input } = await open();
    await userEvent.type(input, '7,5');
    await waitFor(async () => expect(await db.dayRatings.get(DAY)).toEqual({ id: DAY, rating: 7.5 }));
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
