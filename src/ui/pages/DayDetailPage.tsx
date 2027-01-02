import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useDb } from '../../db/context';
import { deleteChunk, updateChunk } from '../../db/repo';
import { fmtDay, fmtDuration, fmtTime } from '../../domain/format';
import { dayAnalysisPrompt, dayBatches, DAY_BATCH_SIZE, dayImageName } from '../../domain/handPrompt';
import { aggregate, playingDay } from '../../domain/stats';
import type { Hand, SessionChunk, Settings } from '../../domain/types';
import { signClass } from '../format';
import { DayRatingCard } from '../components/DayRatingCard';
import { HandRow } from '../components/HandRow';
import { PasteReplyForm } from '../components/PasteReplyForm';
import { ImageThumb } from '../components/ImageThumb';
import { StatStrip, TAG_LABELS, TagPanel } from '../components/StatCards';
import { PageHead } from '../components/PageHead';
import { SummaryForm } from '../components/SummaryForm';
import { useSettings, useStoredImageUrl } from '../hooks';
import { useMoney } from '../money';
import { shareForAnalysis, type NamedImage } from '../shareHand';
import { canPickFolder, saveBatchesToFolder, type FolderBatch } from '../saveToFolder';

function ChunkItem({ chunk }: { chunk: SessionChunk }) {
  const db = useDb();
  const { fmt } = useMoney();
  const [editing, setEditing] = useState(false);
  const [showImage, setShowImage] = useState(false);
  const url = useStoredImageUrl(showImage ? chunk.imageId : undefined);
  if (editing) {
    return (
      <SummaryForm
        initial={chunk}
        cancelLabel="Cancelar"
        onCancel={() => setEditing(false)}
        onSave={async (v) => { await updateChunk(db, chunk.id, v); setEditing(false); }}
      />
    );
  }
  return (
    <div className="list-item">
      {chunk.imageId && (
        <button type="button" className="btn" aria-label="Ver captura" onClick={() => setShowImage(!showImage)}><ImageThumb imageId={chunk.imageId} /></button>
      )}
      <div className="grow">
        <div>{fmtTime(chunk.startedAt)} · <span className={signClass(chunk.resultCny)}>{fmt(chunk.resultCny)}</span></div>
        <div className="muted small">{chunk.hands} manos · {fmtDuration(chunk.durationSec)}{chunk.note ? ` · ${chunk.note}` : ''}</div>
        {url && <img className="shot" src={url} alt="Captura del tramo" />}
      </div>
      <button type="button" className="btn" onClick={() => setEditing(true)}>Editar</button>
      <button type="button" className="btn danger" onClick={() => { if (window.confirm('¿Borrar este tramo?')) void deleteChunk(db, chunk.id); }}>Borrar</button>
    </div>
  );
}

/** Botones para mandar las manos del día a una IA: uno por tanda, porque cada mensaje admite pocas imágenes. */
function DayAnalysis({ day, chunks, hands, settings }: { day: string; chunks: SessionChunk[]; hands: Hand[]; settings: Settings }) {
  const db = useDb();
  const [sent, setSent] = useState<number[]>([]);
  const batches = dayBatches(hands, settings);
  const withImage = batches.reduce((n, b) => n + b.length, 0);
  // Las capturas se cargan antes del toque: el menú de compartir solo se abre si se pide justo al tocar el botón.
  const imageIds = batches.flat().map((h) => h.imageId!);
  const images = useLiveQuery(async () => {
    const stored = await db.images.bulkGet(imageIds);
    return new Map(stored.flatMap((img) => (img ? [[img.id, img] as const] : [])));
  }, [db, imageIds.join()]);
  const [saved, setSaved] = useState<string>();
  // Las manos recién guardadas esperan su número unos segundos, a la siguiente sincronización.
  const numbering = hands.some((h) => h.num === undefined);
  const ready = !!images && !numbering;
  const batchContent = (index: number) => {
    const batch = batches[index] ?? [];
    const named: NamedImage[] = batch.flatMap((h) => {
      const image = images?.get(h.imageId!);
      return image ? [{ image, name: dayImageName(h.num ?? 0) }] : [];
    });
    const text = dayAnalysisPrompt(day, chunks, hands, { hands: batch, index, total: Math.max(batches.length, 1) }, settings);
    return { named, text };
  };
  const saveAll = async (chooseAgain = false) => {
    const total = Math.max(batches.length, 1);
    const all: FolderBatch[] = Array.from({ length: total }, (_, i) => {
      const { named, text } = batchContent(i);
      return { folder: total > 1 ? `${day}-tanda-${i + 1}` : day, text, images: named };
    });
    try {
      const out = await saveBatchesToFolder(all, { zipName: `tandas-${day}.zip`, chooseAgain });
      if (out.kind === 'folder') setSaved(`Guardado en ${out.root}: ${out.folders.join(', ')}. Dile a Claude que lea esa carpeta.`);
      if (out.kind === 'zip') setSaved(`Descargué ${out.name}. Descomprímelo en tu carpeta de tandas.`);
    } catch (e) {
      setSaved(`No pude guardar: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const send = async (index: number) => {
    const { named, text } = batchContent(index);
    const outcome = await shareForAnalysis(text, named);
    if (outcome === 'copied') window.alert('Copié el resumen del día. Pégalo en un chat con la IA y adjunta las capturas de esta tanda.');
    if (outcome !== 'cancelled') setSent((xs) => [...new Set([...xs, index])]);
  };
  return (
    <>
      {batches.length <= 1 ? (
        <button type="button" className="btn primary analyze" disabled={!ready} onClick={() => void send(0)}>
          {sent.includes(0) ? '✓ ' : ''}Analizar el día con IA
        </button>
      ) : (
        <div className="btn-row">
          {batches.map((b, i) => (
            <button key={i} type="button" className={`btn${sent.includes(i) ? '' : ' primary'}`} disabled={!ready} onClick={() => void send(i)}>
              {sent.includes(i) ? '✓ ' : ''}Tanda {i + 1} de {batches.length} ({b.length})
            </button>
          ))}
        </div>
      )}
      <div className="btn-row">
        <button type="button" className="btn" disabled={!ready} onClick={() => void saveAll()}>
          {canPickFolder() ? 'Guardar tandas en carpeta' : 'Descargar tandas (zip)'}
        </button>
        {canPickFolder() && (
          <button type="button" className="btn" disabled={!ready} onClick={() => void saveAll(true)}>Cambiar carpeta</button>
        )}
      </div>
      {numbering && <p className="notice" role="status">Dando número a las manos nuevas…</p>}
      {saved && <p className="small" role="status">{saved}</p>}
      <p className="muted small">
        {batches.length > 1
          ? `Las ${withImage} manos con captura van en tandas de ${DAY_BATCH_SIZE}, de la más interesante a la menos; manda cada tanda a un chat nuevo. `
          : `Manda el resumen de las ${hands.length} manos${withImage ? ` y las capturas de ${withImage}` : ''}. `}
        Cada envío lleva el resumen del día como archivo analisis.txt, que también queda copiado por si la app no lo recibe.
      </p>
    </>
  );
}

/** Pegar aquí la respuesta a una tanda: pone la calificación del día y las etiquetas de sus manos, y guarda las notas de jugadores. */
function PasteReply({ hands, settings }: { hands: Hand[]; settings: Settings }) {
  const db = useDb();
  const notes = useLiveQuery(() => db.playerNotes.toArray(), [db]);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string>();
  return (
    <>
      {open && notes
        ? <PasteReplyForm existing={notes} hands={hands} settings={settings} onCancel={() => setOpen(false)} onDone={(m) => { setOpen(false); setMessage(m); }} />
        : <button type="button" className="btn analyze" onClick={() => { setMessage(undefined); setOpen(true); }}>Pegar respuesta de Claude</button>}
      {message && <p className="small" role="status">{message}</p>}
    </>
  );
}

export function DayDetailPage() {
  const { day = '' } = useParams();
  const db = useDb();
  const settings = useSettings();
  const data = useLiveQuery(async () => ({ chunks: await db.chunks.toArray(), hands: await db.hands.toArray() }), [db]);
  // La etiqueta elegida va en la dirección: al volver de una mano, la lista sigue filtrada.
  const [params, setParams] = useSearchParams();
  const param = params.get('etiqueta');
  const tag = param && Object.hasOwn(TAG_LABELS, param) ? param : undefined;
  const handsTitle = useRef<HTMLHeadingElement>(null);
  const goToHands = useRef(false);
  useEffect(() => {
    // La lista queda lejos del panel: al elegir una etiqueta se baja hasta ella, ya filtrada.
    if (goToHands.current) handsTitle.current?.scrollIntoView?.({ behavior: 'smooth' });
    goToHands.current = false;
  }, [tag]);
  const selectTag = (next: string | undefined) => {
    goToHands.current = next !== undefined;
    setParams(next ? { etiqueta: next } : {}, { replace: true });
  };
  if (!settings || !data) return <p className="muted page">Cargando…</p>;
  const cutoff = settings.dayCutoffHour;
  const chunks = data.chunks.filter((c) => playingDay(c.startedAt, cutoff) === day).sort((a, b) => a.startedAt - b.startedAt);
  const hands = data.hands.filter((h) => playingDay(h.playedAt, cutoff) === day).sort((a, b) => a.playedAt - b.playedAt);
  const shown = tag ? hands.filter((h) => h.tags.includes(tag)) : hands;
  const ids = shown.map((h) => h.id);
  const stats = aggregate(chunks, hands);
  return (
    <section className="page">
      <PageHead title={fmtDay(day)} />
      <StatStrip stats={stats} rating={<DayRatingCard key={day} day={day} hands={hands} stats={stats} stakes={settings.stakes} />} />
      <div className="dash halves">
        <TagPanel stats={stats} selected={tag} onSelect={selectTag} />
        {hands.length > 0 && (
          <section className="panel">
            <h2>Análisis con IA</h2>
            <DayAnalysis day={day} chunks={chunks} hands={hands} settings={settings} />
            <PasteReply hands={data.hands} settings={settings} />
          </section>
        )}
      </div>
      <h2>Tramos ({chunks.length})</h2>
      <div className="list">{chunks.map((c) => <ChunkItem key={c.id} chunk={c} />)}</div>
      <div className="hands-head">
        <h2 ref={handsTitle}>{tag ? `${TAG_LABELS[tag]} (${shown.length} de ${hands.length} manos)` : `Manos (${hands.length})`}</h2>
        {tag && <button type="button" className="btn" onClick={() => selectTag(undefined)}>Ver todas</button>}
      </div>
      <div className="hand-list">{shown.map((h) => <HandRow key={h.id} hand={h} list={ids} />)}</div>
    </section>
  );
}
