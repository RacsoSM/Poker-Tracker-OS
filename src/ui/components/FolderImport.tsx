import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { allowFolder, clearLast, connectFolder, disconnectFolder, dismissPending, scanFolder, useFolderImport } from '../folderImport';
import { canPickFolder } from '../saveToFolder';

const manos = (n: number) => (n === 1 ? '1 mano' : `${n} manos`);

/** Aviso arriba de cualquier página mientras entran manos de la carpeta, o si hace falta algo. */
export function FolderBanner() {
  const s = useFolderImport();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!s.folder) return null;
  return (
    <div className="folder-banner">
      {s.needsPermission && (
        <div className="notice">
          <p>El navegador pide permiso para leer la carpeta «{s.folder}».</p>
          <button type="button" className="btn primary" onClick={() => void allowFolder()}>Leer manos nuevas</button>
        </div>
      )}
      {s.progress && <p className="notice" role="status">Leyendo manos nuevas: {s.progress.done + 1} de {s.progress.total}. No cierres la app.</p>}
      {s.sessions > 0 && pathname !== '/subir' && (
        <div className="notice">
          <p>{s.sessions === 1 ? 'Hay 1 sesión de My stats' : `Hay ${s.sessions} sesiones de My stats`} por confirmar.</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={() => navigate('/subir?pendientes=sesiones')}>Revisar y guardar</button>
            <button type="button" className="btn" onClick={() => dismissPending('sessions')}>Descartar</button>
          </div>
        </div>
      )}
      {!s.progress && s.last && (
        <div className="notice" role="status">
          <p>
            {s.last.saved === 1 ? 'Entró 1 mano nueva' : `Entraron ${s.last.saved} manos nuevas`} de la carpeta.
            {s.last.estimated > 0 && ` ${s.last.estimated} de tus capturas a media mano, con el resultado estimado.`}
            {s.last.review > 0 && ` ${s.last.review} con la etiqueta "revisar".`}
          </p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => { clearLast(); navigate('/manos'); }}>Ver manos</button>
            <button type="button" className="btn" onClick={clearLast}>Cerrar</button>
          </div>
        </div>
      )}
      {!s.progress && s.pending > 0 && pathname !== '/subir' && (
        <div className="warning">
          <p>Al lector le faltó algún dato en {manos(s.pending)} de la carpeta.</p>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => navigate('/subir?pendientes=manos')}>Completar</button>
            <button type="button" className="btn" onClick={() => dismissPending('hands')}>Descartar</button>
          </div>
        </div>
      )}
      {s.error && <p className="warning" role="alert">{s.error}</p>}
    </div>
  );
}

export function FolderSection() {
  const s = useFolderImport();
  const [error, setError] = useState<string | null>(null);
  const connect = () => { setError(null); connectFolder().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))); };
  return (
    <>
      <h2>Carpeta de manos</h2>
      {!canPickFolder() ? (
        <p className="muted">Solo funciona en el ordenador, con Chrome o Edge.</p>
      ) : s.folder ? (
        <>
          <p className="muted">Conectada a «{s.folder}». Al abrir la app entran solas las manos nuevas que haya en ella, las capturas de pantalla que hiciste a media mano, y te pide confirmar las de My stats, guardadas como «stats» o en una captura de pantalla completa.</p>
          <div className="btn-row">
            <button type="button" className="btn primary" disabled={s.progress !== null} onClick={() => void (s.needsPermission ? allowFolder() : scanFolder())}>Buscar manos ahora</button>
            <button type="button" className="btn" disabled={s.progress !== null} onClick={connect}>Cambiar carpeta</button>
            <button type="button" className="btn" disabled={s.progress !== null} onClick={() => void disconnectFolder()}>Desconectar</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Elige la carpeta donde se juntan las manos que descargas de WPT (Descargas\WPT). Desde entonces, al abrir la app
            entran solas las que falten, sin elegirlas ni arrastrarlas.
          </p>
          <button type="button" className="btn primary" onClick={connect}>Elegir carpeta</button>
        </>
      )}
      {error && <p className="warning" role="alert">{error}</p>}
    </>
  );
}
