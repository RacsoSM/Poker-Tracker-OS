import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDb } from '../../db/context';
import { addPlayerNotes, deletePlayerNote, setPlayerColor, updatePlayerNote } from '../../db/repo';
import { fmtDay } from '../../domain/format';
import { findNoteHand, groupNotes, mergeNotes, parseNotes, PLAYER_COLORS, playerKey, searchPlayers, type NoteInput, type PlayerGroup } from '../../domain/playerNotes';
import { playingDay } from '../../domain/stats';
import type { Hand, PlayerNote, Settings } from '../../domain/types';
import { useSafeSave } from '../components/useSafeSave';
import { useSettings } from '../hooks';

function NoteForm({ initial, onSave, onCancel }: {
  initial: { player: string; text: string };
  onSave: (v: { player: string; text: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [player, setPlayer] = useState(initial.player);
  const [text, setText] = useState(initial.text);
  const { saving, error, run } = useSafeSave();
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run(() => onSave({ player: player.trim(), text: text.trim() })); }}>
      <label className="field">
        <span>Jugador</span>
        <input value={player} list="player-names" autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus={!initial.player} onChange={(e) => setPlayer(e.target.value)} />
      </label>
      <label className="field">
        <span>Nota</span>
        <textarea rows={3} value={text} autoFocus={!!initial.player} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && <p className="warning" role="alert">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={saving || !player.trim() || !text.trim()}>Guardar nota</button>
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

/** Pegar la respuesta de la IA: enseña qué notas trae antes de guardarlas. */
function PasteForm({ existing, hands, settings, onDone, onCancel }: {
  existing: PlayerNote[];
  hands: Hand[];
  settings: Settings;
  onDone: (saved: number, painted: number) => void;
  onCancel: () => void;
}) {
  const db = useDb();
  const [text, setText] = useState('');
  const { saving, error, run } = useSafeSave();
  const { found, notes } = parseNotes(text);
  const inputs = notes.map((n): NoteInput => {
    const hand = findNoteHand(n, hands, settings.dayCutoffHour);
    return { player: n.player, text: n.text, source: 'ia', ...(n.color ? { color: n.color } : {}), ...(n.day ? { day: n.day } : {}), ...(hand ? { handRef: hand.id } : {}) };
  });
  const { fresh, recolored, repeated } = mergeNotes(existing, inputs);
  const recoloredIds = new Set(recolored.map((r) => r.id));
  const painted = new Set(existing.filter((n) => recoloredIds.has(n.id)).map((n) => playerKey(n.player))).size;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void run(async () => onDone(await addPlayerNotes(db, inputs), painted)); }}>
      <label className="field">
        <span>Respuesta de Claude (entera o solo el bloque de notas)</span>
        <textarea rows={6} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
      </label>
      {text.trim() && !notes.length && (
        <p className="notice" role="status">
          {found ? 'Claude no propuso ninguna nota en esta tanda.' : 'No encuentro notas en este texto. Tiene que traer el bloque «NOTAS DE JUGADORES», que se pide en las tandas nuevas.'}
        </p>
      )}
      {fresh.length > 0 && (
        <div className="list" aria-label="Notas encontradas">
          {fresh.map((n, i) => <div key={i} className="list-item" data-color={n.color}><div className="grow"><strong>{n.player}</strong><div>{n.text}</div></div></div>)}
        </div>
      )}
      {repeated > 0 && <p className="muted small">{repeated === 1 ? '1 nota ya estaba guardada.' : `${repeated} notas ya estaban guardadas.`}</p>}
      {painted > 0 && <p className="muted small">{painted === 1 ? '1 jugador ya guardado cambia de color.' : `${painted} jugadores ya guardados cambian de color.`}</p>}
      {error && <p className="warning" role="alert">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={saving || (!fresh.length && !painted)}>
          {fresh.length > 1 ? `Guardar ${fresh.length} notas` : !fresh.length && painted ? 'Guardar colores' : 'Guardar nota'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

function NoteItem({ note, hasHand }: { note: PlayerNote; hasHand: boolean }) {
  const db = useDb();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <NoteForm initial={note} onCancel={() => setEditing(false)} onSave={async (v) => { await updatePlayerNote(db, note.id, v); setEditing(false); }} />;
  }
  return (
    <div className="player-note">
      <p>{note.text}</p>
      <div className="player-note-foot">
        <span className="muted small grow">
          {[note.day && fmtDay(note.day), note.source === 'ia' ? 'de Claude' : 'mía'].filter(Boolean).join(' · ')}
          {hasHand && <> · <Link to={`/manos/${note.handRef}`}>Ver mano</Link></>}
        </span>
        <button type="button" className="btn" onClick={() => setEditing(true)}>Editar</button>
        <button type="button" className="btn danger" onClick={() => { if (window.confirm('¿Borrar esta nota?')) void deletePlayerNote(db, note.id); }}>Borrar</button>
      </div>
    </div>
  );
}

function ColorField({ group }: { group: PlayerGroup }) {
  const db = useDb();
  return (
    <label className="field player-color">
      <span>Color del jugador</span>
      <select value={group.ownColor ?? ''} onChange={(e) => void setPlayerColor(db, group.name, (e.target.value || undefined) as PlayerGroup['ownColor'])}>
        <option value="">{group.ownColor ? 'El que diga Claude' : `El que diga Claude (${group.color ? `${group.color}, ${PLAYER_COLORS[group.color]}` : 'gris, sin identificar'})`}</option>
        {Object.entries(PLAYER_COLORS).map(([color, label]) => <option key={color} value={color}>{color}, {label}</option>)}
        <option value="gris">gris, sin identificar</option>
      </select>
    </label>
  );
}

export function PlayersPage() {
  const db = useDb();
  const settings = useSettings();
  const data = useLiveQuery(async () => ({ notes: await db.playerNotes.toArray(), hands: await db.hands.toArray() }), [db]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ kind: 'add'; player: string } | { kind: 'paste' } | null>(null);
  const [message, setMessage] = useState<string>();
  if (!settings || !data) return <p className="muted page">Cargando…</p>;

  const groups = groupNotes(data.notes);
  const shown = searchPlayers(groups, query);
  const handIds = new Set(data.hands.map((h) => h.id));
  const start = (next: NonNullable<typeof form>) => { setMessage(undefined); setForm(next); };

  return (
    <section className="page">
      <h1>Jugadores</h1>
      <datalist id="player-names">{groups.map((g) => <option key={g.key} value={g.name} />)}</datalist>
      {!form && (
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => start({ kind: 'add', player: '' })}>Añadir nota</button>
          <button type="button" className="btn" onClick={() => start({ kind: 'paste' })}>Pegar respuesta de Claude</button>
        </div>
      )}
      {form?.kind === 'add' && (
        <NoteForm
          initial={{ player: form.player, text: '' }}
          onCancel={() => setForm(null)}
          onSave={async (v) => {
            setQuery('');
            // El nombre se queda como ya estaba escrito: suele venir copiado de la captura.
            const player = groups.find((g) => g.key === playerKey(v.player))?.name ?? v.player;
            await addPlayerNotes(db, [{ ...v, player, day: playingDay(Date.now(), settings.dayCutoffHour), source: 'manual' }]);
            setForm(null);
            setOpen(playerKey(v.player));
          }}
        />
      )}
      {form?.kind === 'paste' && (
        <PasteForm
          existing={data.notes}
          hands={data.hands}
          settings={settings}
          onCancel={() => setForm(null)}
          onDone={(n, painted) => {
            setForm(null);
            setMessage([
              (n > 0 || !painted) && (n === 1 ? 'Guardé 1 nota.' : `Guardé ${n} notas.`),
              painted > 0 && (painted === 1 ? 'Cambié el color de 1 jugador.' : `Cambié el color de ${painted} jugadores.`),
            ].filter(Boolean).join(' '));
          }}
        />
      )}
      {message && <p className="small" role="status">{message}</p>}
      <label className="field">
        <span>Buscar jugador</span>
        <input type="search" value={query} placeholder="Escribe un nombre" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {!groups.length && <p className="muted">Aún no hay notas. Añade una a mano o pega la respuesta de Claude a una tanda.</p>}
      {groups.length > 0 && <p className="muted small">{shown.length === 1 ? '1 jugador' : `${shown.length} jugadores`}</p>}
      {groups.length > 0 && !shown.length && !form && (
        <button type="button" className="btn analyze" onClick={() => start({ kind: 'add', player: query.trim() })}>Añadir nota a «{query.trim()}»</button>
      )}
      <div className="list">
        {shown.map((g) => (
          <div key={g.key} className="player" data-color={g.color} title={g.color ? PLAYER_COLORS[g.color] : 'sin identificar'}>
            <button type="button" className="player-head" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? null : g.key)}>
              <strong>{g.name}</strong>
              {g.notes.length > 1 && <span className="muted" title={`${g.notes.length} notas`}>({g.notes.length})</span>}
            </button>
            {open === g.key && <ColorField group={g} />}
            {open === g.key && g.notes.map((n) => <NoteItem key={n.id} note={n} hasHand={!!n.handRef && handIds.has(n.handRef)} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
