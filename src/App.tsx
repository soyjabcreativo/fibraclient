import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession,
} from './lib/api.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import { syncFirebaseSession } from './lib/firestore-service.ts';
import type { PortalRole, SessionUser } from './types.ts';
import { LoginView } from './components/LoginView.tsx';
import { AdminPortal } from './components/admin/AdminPortal.tsx';
import { TechnicianPortal } from './components/TechnicianPortal.tsx';
import { ClientPortal } from './components/ClientPortal.tsx';
import { PWAInstallPrompt } from './components/PWAInstallPrompt.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(() => {
    const token = getStoredToken();
    if (token && token.startsWith('demo-')) {
      return getStoredUser<SessionUser>();
    }
    return null;
  });
  const [previewRole, setPreviewRole] = useState<PortalRole | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(() => {
    const token = getStoredToken();
    return Boolean(token && token.startsWith('demo-'));
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        const token = getStoredToken();
        if (token && token.startsWith('demo-')) {
          const demoUser = getStoredUser<SessionUser>();
          if (demoUser) {
            setUser(demoUser);
            setAuthReady(true);
            return;
          }
        }
        clearStoredSession();
        setUser(null);
        setPreviewRole(null);
        setAuthReady(true);
        return;
      }

      try {
        const sessionUser = await syncFirebaseSession(fbUser);
        const token = await fbUser.getIdToken();
        setStoredSession(token, sessionUser);
        setUser(sessionUser);
      } catch (err) {
        console.warn('Firebase auth sync:', err);
        clearStoredSession();
        setUser(null);
        await logOutFirebase().catch(() => {});
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleLogin = (_token: string, loggedUser: SessionUser) => {
    setUser(loggedUser);
    setPreviewRole(null);
  };

  const handleLogout = () => {
    clearStoredSession();
    setPreviewRole(null);
    void logOutFirebase().catch(() => {});
    setUser(null);
  };

  const activeRole: PortalRole | null = user ? previewRole ?? user.role : null;

  let view;
  if (!authReady) {
    view = (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Cargando FIBRACLIENT...</div>
      </div>
    );
  } else if (!user) {
    view = <LoginView onLogin={handleLogin} />;
  } else if (activeRole === 'admin') {
    view = (
      <AdminPortal
        user={user}
        onLogout={handleLogout}
        onSwitchPreview={(role) => setPreviewRole(role)}
      />
    );
  } else if (activeRole === 'tecnico') {
    view = (
      <div className="relative">
        {user.role === 'admin' && previewRole && (
          <div className="bg-slate-900 text-white text-xs px-4 py-2 flex items-center justify-between">
            <span>Vista previa: Portal de Técnicos</span>
            <button
              type="button"
              onClick={() => setPreviewRole(null)}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 rounded font-medium"
            >
              Volver a Administración
            </button>
          </div>
        )}
        <TechnicianPortal user={user} onLogout={handleLogout} />
      </div>
    );
  } else {
    view = (
      <div className="relative">
        {user.role === 'admin' && previewRole && (
          <div className="bg-slate-900 text-white text-xs px-4 py-2 flex items-center justify-between">
            <span>Vista previa: Portal de Clientes</span>
            <button
              type="button"
              onClick={() => setPreviewRole(null)}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 rounded font-medium"
            >
              Volver a Administración
            </button>
          </div>
        )}
        <ClientPortal user={user} onLogout={handleLogout} />
      </div>
    );
  }

  return (
    <>
      {view}
      <PWAInstallPrompt />
      <OfflineIndicator />
    </>
  );
}
