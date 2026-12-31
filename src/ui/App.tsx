import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useDb } from '../db/context';
import { attachSync } from '../sync/runner';
import { FolderBanner } from './components/FolderImport';
import { attachFolderImport } from './folderImport';
import { BottomNav } from './BottomNav';
import { Fab } from './Fab';
import { ChartsPage } from './pages/ChartsPage';
import { DayDetailPage } from './pages/DayDetailPage';
import { DaysPage } from './pages/DaysPage';
import { HandDetailPage } from './pages/HandDetailPage';
import { HandsPage } from './pages/HandsPage';
import { PlayersPage } from './pages/PlayersPage';
import { SettingsPage } from './pages/SettingsPage';
import { UploadPage } from './pages/UploadPage';
import { MoneyProvider } from './money';
import { VersionBadge } from './VersionBadge';
import { requestPersistence } from './storage';

export function App() {
  const db = useDb();
  useEffect(() => {
    void requestPersistence();
  }, []);
  useEffect(() => attachSync(db), [db]);
  useEffect(() => attachFolderImport(db), [db]);
  return (
    <MoneyProvider>
      <HashRouter>
        <div className="app">
          <main className="app-main">
            <FolderBanner />
            <Routes>
              <Route path="/" element={<Navigate to="/graficas" replace />} />
              <Route path="/dias" element={<DaysPage />} />
              <Route path="/dias/:day" element={<DayDetailPage />} />
              <Route path="/graficas" element={<ChartsPage />} />
              <Route path="/manos" element={<HandsPage />} />
              <Route path="/manos/:id" element={<HandDetailPage />} />
              <Route path="/jugadores" element={<PlayersPage />} />
              <Route path="/subir" element={<UploadPage />} />
              <Route path="/ajustes" element={<SettingsPage />} />
            </Routes>
          </main>
          <Fab />
          <BottomNav />
          <VersionBadge />
        </div>
      </HashRouter>
    </MoneyProvider>
  );
}
