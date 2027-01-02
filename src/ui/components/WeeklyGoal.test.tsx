// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DbProvider } from '../../db/context';
import { PtDb } from '../../db/db';
import { addChunk, getSettings } from '../../db/repo';
import { weekProgress } from '../../domain/stats';
import { DEFAULT_SETTINGS, type SessionChunk } from '../../domain/types';
import { ChartsPage } from '../pages/ChartsPage';

const chunk = (startedAt: number, hours: number, hands = 100) =>
  ({ startedAt, durationSec: hours * 3600, hands, resultCny: 0, stakes: DEFAULT_SETTINGS.stakes });

describe('weekProgress', () => {
  it('suma de lunes a domingo, con la hora de corte', () => {
    const at = (d: number, h: number) => new Date(2027, 0, d, h).getTime();
    // El lunes 4 a las 5:00 todavía es domingo 3; el lunes 11 a las 5:00, domingo 10.
    const chunks = [chunk(at(4, 5), 9), chunk(at(4, 20), 2), chunk(at(4, 23), 1), chunk(at(11, 5), 3), chunk(at(11, 7), 9)] as SessionChunk[];
    const w = weekProgress(chunks, '2027-01-06', 6);
    expect(w.days.map((d) => d.day)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
    expect(w.days.map((d) => d.durationSec / 3600)).toEqual([3, 0, 0, 0, 0, 0, 3]);
    expect(w).toMatchObject({ durationSec: 6 * 3600, hands: 300 });
  });
});

describe('WeeklyGoal', () => {
  it('se llena al guardar una sesión y deja cambiar la meta', async () => {
    const db = new PtDb(`t-${crypto.randomUUID()}`);
    render(<DbProvider db={db}><MemoryRouter><ChartsPage /></MemoryRouter></DbProvider>);
    const bar = await screen.findByRole('progressbar', { name: 'Meta de la semana' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText('de 28 h')).toBeInTheDocument();

    await addChunk(db, chunk(Date.now(), 7, 2800));
    await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '25'));
    expect(screen.getByText(/Faltan 21 h · 2,800 manos/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cambiar meta' }));
    const input = screen.getByLabelText('Horas por semana');
    await userEvent.clear(input);
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    await userEvent.type(input, '7');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/Meta cumplida/)).toBeInTheDocument();
    expect((await getSettings(db)).weeklyGoalHours).toBe(7);
  });
});
