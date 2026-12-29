import { useEffect, useState } from 'react';
import { apiRequest, clearStoredSession, getStoredToken, getStoredUser } from './lib/api.ts';
import { logOutFirebase } from './lib/firebase.ts';
import type { SessionUser } from './types.ts';
import { LoginView } from './components/LoginView.tsx';
import { AdminPortal } from './components/admin/AdminPortal.tsx';
import { TechnicianPortal } from './components/TechnicianPortal.tsx';
import { ClientPortal } from './components/ClientPortal.tsx';
import { PWAInstallPrompt } from './components/PWAInstallPrompt.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(() => getStoredUser<SessionUser>());
  const [verifying, setVerifying] = useState<boolean>(() => Boolean(getStoredToken()));

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setVerifying(false);
      return;
    }
    apiRequest<{ user: SessionUser }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        clearStoredSession();
        setUser(null);
      })
      .finally(() => {
        setVerifying(false);
      });
  }, []);

  const handleLogin = (_token: string, loggedUser: SessionUser) => {
    setUser(loggedUser);
  };

  const handleLogout = () => {
    clearStoredSession();
    void logOutFirebase().catch(() => {});
    setUser(null);
  };

  let view;
  if (verifying) {
    view = (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Cargando FIBRACLIENT...</div>
      </div>
    );
  } else if (!user) {
    view = <LoginView onLogin={handleLogin} />;
  } else if (user.role === 'admin') {
    view = <AdminPortal user={user} onLogout={handleLogout} />;
  } else if (user.role === 'tecnico') {
    view = <TechnicianPortal user={user} onLogout={handleLogout} />;
  } else {
    view = <ClientPortal user={user} onLogout={handleLogout} />;
  }

  return (
    <>
      {view}
      <PWAInstallPrompt />
      <OfflineIndicator />
    </>
  );
}
