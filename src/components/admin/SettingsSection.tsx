import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Database, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest, getStoredToken } from '../../lib/api.ts';

interface SettingsStats {
  clients: number;
  plans: number;
  orders: number;
  payments: number;
  transactions: number;
  emails: number;
  technicians: number;
}

interface SettingsSectionProps {
  onDataChanged: () => void;
}

export function SettingsSection({ onDataChanged }: SettingsSectionProps) {
  const [stats, setStats] = useState<SettingsStats | null>(null);
  const [isEmpty, setIsEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Purge confirmation state
  const [confirmText, setConfirmText] = useState('');
  const [includePlans, setIncludePlans] = useState(false);
  const [includeTechnicians, setIncludeTechnicians] = useState(false);
  const [scope, setScope] = useState<'all' | 'clients' | 'finances' | 'orders'>('all');

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        stats: SettingsStats;
        isEmpty: boolean;
      }>('/api/settings/stats');
      setStats(res.stats);
      setIsEmpty(res.isEmpty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la configuración.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleLoadDemo = async () => {
    setBusy('demo');
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ message: string }>('/api/settings/load-demo', {
        method: 'POST',
      });
      setNotice(res.message);
      await loadStats();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los datos demo.');
    } finally {
      setBusy(null);
    }
  };

  const handlePurge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('purge');
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ message: string }>('/api/settings/purge', {
        method: 'POST',
        body: JSON.stringify({
          confirmText,
          scope,
          includePlans: scope === 'all' ? includePlans : false,
          includeTechnicians: scope === 'all' ? includeTechnicians : false,
        }),
      });
      setNotice(res.message);
      setConfirmText('');
      setIncludePlans(false);
      setIncludeTechnicians(false);
      await loadStats();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo purgar el sistema.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadSql = async () => {
    try {
      const token = getStoredToken();
      const res = await fetch('/api/supabase-schema', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const sql = await res.text();
      const blob = new Blob([sql], { type: 'text/sql;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fibraclient_supabase_schema.sql';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo descargar el esquema SQL.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Configuración del sistema</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestiona datos demo, purga selectiva o total para iniciar desde cero, y respaldo del esquema SQL.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStats()}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualizar conteo</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Current Database Record Counts */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Registros actuales</h3>
          <span className="text-xs text-slate-500">
            {isEmpty ? 'Sistema limpio (en cero)' : 'Con datos registrados'}
          </span>
        </div>

        {loading || !stats ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Clientes', value: stats.clients },
              { label: 'Planes', value: stats.plans },
              { label: 'Órdenes', value: stats.orders },
              { label: 'Pagos BDV', value: stats.payments },
              { label: 'Movimientos', value: stats.transactions },
              { label: 'Correos', value: stats.emails },
              { label: 'Técnicos', value: stats.technicians },
            ].map((item) => (
              <div
                key={item.label}
                className="border border-slate-200 rounded-lg px-3.5 py-3 bg-slate-50/60"
              >
                <div className="text-[11px] text-slate-500">{item.label}</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                  {item.value.toLocaleString('es-VE')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Load Demo Data Card */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <h3 className="text-base font-semibold text-slate-900">Cargar valores demo</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Si necesitas probar el sistema antes de subir tus clientes reales, puedes cargar en un clic planes, suscriptores de ejemplo, órdenes de instalación, pagos BDV y 6 meses de movimientos financieros.
            </p>
            <p className="text-xs text-slate-500">
              No sobrescribe tu usuario administrador ni duplica registros con la misma cédula o referencia.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleLoadDemo()}
              className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg transition-colors"
            >
              {busy === 'demo' ? 'Cargando datos demo...' : 'Cargar datos demo'}
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadSql()}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg"
            >
              <Database className="w-4 h-4" />
              <span>Descargar SQL Supabase</span>
            </button>
          </div>
        </div>

        {/* Purge / Reset System Card */}
        <form
          onSubmit={handlePurge}
          className="bg-white border border-red-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Purgar sistema / Iniciar de cero
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Elimina registros de forma permanente. Al purgar, el sistema no volverá a cargar datos demo automáticamente aunque recargues la página. Tu cuenta de administrador se mantiene siempre.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alcance de limpieza
              </label>
              <select
                value={scope}
                onChange={(e) =>
                  setScope(e.target.value as 'all' | 'clients' | 'finances' | 'orders')
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Purgar todo el sistema (clientes, órdenes, pagos y finanzas)</option>
                <option value="clients">Solo clientes (y sus pagos/correos asociados)</option>
                <option value="finances">Solo ingresos, egresos y pagos BDV</option>
                <option value="orders">Solo órdenes de instalación</option>
              </select>
            </div>

            {scope === 'all' && (
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePlans}
                    onChange={(e) => setIncludePlans(e.target.checked)}
                    className="rounded border-slate-300 text-red-600"
                  />
                  <span>Eliminar también todos los planes de internet</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTechnicians}
                    onChange={(e) => setIncludeTechnicians(e.target.checked)}
                    className="rounded border-slate-300 text-red-600"
                  />
                  <span>Eliminar también las cuentas de técnicos</span>
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Escribe <span className="font-mono font-semibold text-red-700">PURGAR</span> para confirmar
              </label>
              <input
                type="text"
                required
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="PURGAR"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy !== null || confirmText.trim().toUpperCase() !== 'PURGAR'}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>{busy === 'purge' ? 'Purgando sistema...' : 'Ejecutar purga'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
