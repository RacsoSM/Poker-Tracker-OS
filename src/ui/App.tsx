import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useDb } from '../db/context';
import { attachSync } from '../sync/runner';
import { BottomNav } from './BottomNav';
import { Fab } from './Fab';
import { ChartsPage } from './pages/ChartsPage';
import { DayDetailPage } from './pages/DayDetailPage';
import { DaysPage } from './pages/DaysPage';
import { HandDetailPage } from './pages/HandDetailPage';
import { HandsPage } from './pages/HandsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StartingHandsPage } from './pages/StartingHandsPage';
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
  return (
    <MoneyProvider>
      <HashRouter>
        <div className="app">
          <VersionBadge />
          <main className="app-main">
            <Routes>
              <Route path="/" element={<Navigate to="/graficas" replace />} />
              <Route path="/dias" element={<DaysPage />} />
              <Route path="/dias/:day" element={<DayDetailPage />} />
              <Route path="/graficas" element={<ChartsPage />} />
              <Route path="/graficas/manos-iniciales" element={<StartingHandsPage />} />
              <Route path="/manos" element={<HandsPage />} />
              <Route path="/manos/:id" element={<HandDetailPage />} />
              <Route path="/subir" element={<UploadPage />} />
              <Route path="/ajustes" element={<SettingsPage />} />
            </Routes>
          </main>
          <Fab />
          <BottomNav />
        </div>
      </HashRouter>
    </MoneyProvider>
  );
}
