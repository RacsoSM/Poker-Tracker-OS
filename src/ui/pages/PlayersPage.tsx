import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDb } from '../../db/context';
import { addPlayerNotes, deletePlayerNote, setPlayerColor, updatePlayerNote } from '../../db/repo';
import { fmtDay } from '../../domain/format';
import { groupNotes, PLAYER_COLORS, playerKey, searchPlayers, type PlayerGroup } from '../../domain/playerNotes';
import { playingDay } from '../../domain/stats';
import type { PlayerNote } from '../../domain/types';
import { PasteReplyForm } from '../components/PasteReplyForm';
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
        <PasteReplyForm
          existing={data.notes}
          hands={data.hands}
          settings={settings}
          onCancel={() => setForm(null)}
          onDone={(done) => { setForm(null); setMessage(done); }}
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
