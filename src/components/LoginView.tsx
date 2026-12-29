import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, ShieldCheck, Wifi } from 'lucide-react';
import { apiRequest, fmtNumber, setStoredSession } from '../lib/api.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL, signInWithGoogle } from '../lib/firebase.ts';
import { syncFirebaseSession } from '../lib/firestore-service.ts';
import { DEMO_CLIENT_USER, DEMO_TECH_USER } from '../lib/demo-session.ts';
import type { ExchangeRate, PortalRole, SessionUser } from '../types.ts';
import { PWAInstallButton } from './PWAInstallPrompt.tsx';

interface LoginViewProps {
  onLogin: (token: string, user: SessionUser) => void;
}

const DEMO_ACCESS: Record<'tecnico' | 'cliente', { id: string; pass: string; hint: string }> = {
  tecnico: {
    id: DEMO_TECH_USER.username,
    pass: DEMO_TECH_USER.password,
    hint: `Demo técnico: ${DEMO_TECH_USER.username}`,
  },
  cliente: {
    id: DEMO_CLIENT_USER.cedula,
    pass: DEMO_CLIENT_USER.defaultPassword,
    hint: `Demo cliente: ${DEMO_CLIENT_USER.cedula}`,
  },
};

export function LoginView({ onLogin }: LoginViewProps) {
  const [portal, setPortal] = useState<PortalRole>('admin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [rates, setRates] = useState<ExchangeRate | null>(null);

  useEffect(() => {
    apiRequest<{ rate: ExchangeRate }>('/api/rates')
      .then((res) => setRates(res.rate))
      .catch(() => {});
  }, []);

  const handlePortalSwitch = (next: PortalRole) => {
    setPortal(next);
    setError('');
    setIdentifier('');
    setPassword('');
    setShowPass(false);
  };

  const fillDemo = () => {
    if (portal === 'admin') return;
    const demo = DEMO_ACCESS[portal];
    setIdentifier(demo.id);
    setPassword(demo.pass);
    setError('');
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (portal === 'admin') return;
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ portal, identifier, password }),
      });
      setStoredSession(res.token, res.user);
      onLogin(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const cred = await signInWithGoogle();
      const user = await syncFirebaseSession(cred.user);
      const idToken = await cred.user.getIdToken();
      setStoredSession(idToken, user);
      onLogin(idToken, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const GoogleButton = ({ primary }: { primary?: boolean }) => (
    <button
      type="button"
      disabled={googleLoading}
      onClick={() => void handleGoogleSignIn()}
      className={
        primary
          ? 'w-full flex items-center justify-center gap-2.5 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap'
          : 'w-full flex items-center justify-center gap-2 py-2 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap'
      }
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.96 3v2.49h3.17c1.86-1.71 2.93-4.23 2.93-7.24 0-.4-.04-.79-.23-1.17Z"
        />
        <path
          fill="currentColor"
          d="M12.17 22c2.65 0 4.88-.88 6.5-2.38l-3.17-2.49c-.88.59-2 .94-3.33.94-2.56 0-4.73-1.73-5.5-4.05H3.39v2.57C5.01 19.8 8.32 22 12.17 22Z"
          opacity=".85"
        />
        <path
          fill="currentColor"
          d="M6.67 14.02a5.88 5.88 0 0 1 0-3.79V7.66H3.39a9.83 9.83 0 0 0 0 8.93l3.28-2.57Z"
          opacity=".7"
        />
        <path
          fill="currentColor"
          d="M12.17 6.18c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.24 14.82 2.25 12.17 2.25c-3.85 0-7.16 2.2-8.78 5.41l3.28 2.57c.77-2.32 2.94-4.05 5.5-4.05Z"
          opacity=".9"
        />
      </svg>
      <span>{googleLoading ? 'Conectando...' : 'Continuar con Google'}</span>
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center">
            <Wifi className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">FIBRACLIENT</h1>
          <p className="text-sm text-slate-500">Acceso al sistema</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5">
          {/* 3-Portal Selector */}
          <div
            role="tablist"
            aria-label="Seleccionar panel"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { key: 'admin', label: 'Admin' },
                { key: 'tecnico', label: 'Técnicos' },
                { key: 'cliente', label: 'Clientes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={portal === tab.key}
                onClick={() => handlePortalSwitch(tab.key)}
                className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  portal === tab.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed"
            >
              {error}
            </div>
          )}

          {portal === 'admin' ? (
            <div className="space-y-4">
              <div className="space-y-1 text-center">
                <h2 className="text-sm font-semibold text-slate-900">
                  Panel de Administración
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Conectado directamente a Firebase Firestore. Ingresa con tu cuenta de Google autorizada.
                </p>
              </div>
              <GoogleButton primary />
              <div className="pt-3 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Admin: {BOOTSTRAPPED_ADMIN_EMAIL}</span>
              </div>
            </div>
          ) : (
            <form onSubmit={handleDemoSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-slate-700"
                >
                  {portal === 'cliente' ? 'Cédula' : 'Usuario'}
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={portal === 'cliente' ? DEMO_CLIENT_USER.cedula : DEMO_TECH_USER.username}
                  className={`w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors ${
                    portal === 'cliente' ? 'font-mono' : ''
                  }`}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <span>
                  {loading
                    ? 'Ingresando...'
                    : portal === 'cliente'
                      ? 'Ingresar como cliente'
                      : 'Ingresar como técnico'}
                </span>
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-mono">{DEMO_ACCESS[portal].hint}</span>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  Usar demo
                </button>
              </div>
              <div className="text-[11px] text-slate-400 text-center font-mono">
                Clave demo: {DEMO_ACCESS[portal].pass}
              </div>

              <div className="relative pt-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="px-2 bg-white text-slate-400">o cuenta registrada</span>
                </div>
              </div>
              <GoogleButton />
            </form>
          )}
        </div>

        {rates && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-500">
            <span>BCV {fmtNumber(rates.bcvUsd)}</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>Binance {fmtNumber(rates.binanceUsdt)}</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>EUR {fmtNumber(rates.euroVes)}</span>
          </div>
        )}

        <div className="flex justify-center">
          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
}
