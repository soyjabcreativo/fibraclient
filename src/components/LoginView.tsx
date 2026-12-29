import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Wifi } from 'lucide-react';
import { apiRequest, fmtNumber, setStoredSession } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { ExchangeRate, PortalRole, SessionUser } from '../types.ts';
import { PWAInstallButton } from './PWAInstallPrompt.tsx';

interface LoginViewProps {
  onLogin: (token: string, user: SessionUser) => void;
}

const DEMO_ACCESS: Record<PortalRole, { id: string; pass: string; hint: string }> = {
  admin: {
    id: 'admin',
    pass: 'FibraAdmin2026!',
    hint: 'Demo admin: admin',
  },
  tecnico: {
    id: 'tecnico1',
    pass: 'Tecnico2026!',
    hint: 'Demo técnico: tecnico1',
  },
  cliente: {
    id: 'V-19452310',
    pass: 'FibraDemo26',
    hint: 'Demo cliente: V-19452310',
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
  };

  const fillDemo = () => {
    const demo = DEMO_ACCESS[portal];
    setIdentifier(demo.id);
    setPassword(demo.pass);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleGoogleAdmin = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setStoredSession(res.token, res.user);
      onLogin(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al autenticar con Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] space-y-6">
        {/* Minimal Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center">
            <Wifi className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">FIBRACLIENT</h1>
          <p className="text-sm text-slate-500">Acceso al sistema</p>
        </div>

        {/* Clean Single-Elevation Login Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5">
          {/* Portal Segmented Selector */}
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

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {error}
              </div>
            )}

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
                placeholder={
                  portal === 'cliente'
                    ? 'V-19452310'
                    : portal === 'tecnico'
                      ? 'tecnico1'
                      : 'admin'
                }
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
              <span>{loading ? 'Ingresando...' : 'Iniciar sesión'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          {portal === 'admin' && (
            <div className="space-y-3 pt-1">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="px-2.5 bg-white text-slate-400">o</span>
                </div>
              </div>

              <button
                type="button"
                disabled={googleLoading}
                onClick={handleGoogleAdmin}
                className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {googleLoading ? 'Conectando...' : 'Continuar con Google'}
                </span>
              </button>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-mono">{DEMO_ACCESS[portal].hint}</span>
            <button
              type="button"
              onClick={fillDemo}
              className="font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              Usar demo
            </button>
          </div>
        </div>

        {/* Quiet Single-Line Exchange Rates */}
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
