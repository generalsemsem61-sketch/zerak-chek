import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { PrefsProvider } from './contexts/PrefsContext';
import { ToastProvider } from './contexts/ToastContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import AppShell from './components/AppShell';
import ChatPage from './pages/ChatPage';
import StudioPage from './pages/StudioPage';
import GalleryPage from './pages/GalleryPage';
import SettingsPage from './pages/SettingsPage';
import StatusPage from './pages/StatusPage';
import LoginPage from './pages/LoginPage';

export default function App() {
  return (
    <PrefsProvider>
      <ToastProvider>
        <AuthProvider>
          <WorkspaceProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<AppShell />}>
                  <Route path="/" element={<ChatPage />} />
                  <Route path="/studio" element={<StudioPage />} />
                  <Route path="/gallery" element={<GalleryPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/status" element={<StatusPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </WorkspaceProvider>
        </AuthProvider>
      </ToastProvider>
    </PrefsProvider>
  );
}
