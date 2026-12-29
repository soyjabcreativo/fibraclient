import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  LogOut,
  MapPin,
  Phone,
  Play,
  RefreshCw,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { InstallationOrder, SessionUser } from '../types.ts';
import { PWAInstallButton } from './PWAInstallPrompt.tsx';

interface TechnicianPortalProps {
  user: SessionUser;
  onLogout: () => void;
}

const STATUS_LABELS: Record<InstallationOrder['estado'], string> = {
  disponible: 'Disponible',
  asignada: 'Asignada',
  en_progreso: 'En progreso',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

const STATUS_COLOR: Record<InstallationOrder['estado'], string> = {
  disponible: 'text-blue-700',
  asignada: 'text-amber-700',
  en_progreso: 'text-indigo-700',
  completada: 'text-emerald-700',
  cancelada: 'text-slate-500',
};

export function TechnicianPortal({ user, onLogout }: TechnicianPortalProps) {
  const [orders, setOrders] = useState<InstallationOrder[]>([]);
  const [filter, setFilter] = useState<'todas' | 'disponible' | 'mias' | 'completada'>('todas');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [completingOrder, setCompletingOrder] = useState<InstallationOrder | null>(null);
  const [ontSerial, setOntSerial] = useState('');
  const [signalDbm, setSignalDbm] = useState('-18.5 dBm');
  const [notes, setNotes] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ orders: InstallationOrder[] }>('/api/installations');
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las órdenes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleAction = async (
    order: InstallationOrder,
    action: 'claim' | 'start' | 'complete',
    extra?: { ontSerial?: string; signalDbm?: string; notes?: string },
  ) => {
    setBusyId(order.id);
    setError('');
    try {
      await apiRequest(`/api/installations/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, ...extra }),
      });
      setCompletingOrder(null);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la orden.');
    } finally {
      setBusyId(null);
    }
  };

  const openCompleteModal = (order: InstallationOrder) => {
    setCompletingOrder(order);
    setOntSerial(order.ontSerial || '');
    setSignalDbm(order.signalDbm || '-18.5 dBm');
    setNotes(order.notes || '');
  };

  const filtered = orders.filter((o) => {
    if (filter === 'disponible') return o.estado === 'disponible';
    if (filter === 'mias')
      return o.technicianId === user.userId && (o.estado === 'asignada' || o.estado === 'en_progreso');
    if (filter === 'completada') return o.estado === 'completada';
    return o.estado !== 'cancelada';
  });

  const disponiblesCount = orders.filter((o) => o.estado === 'disponible').length;
  const enCursoCount = orders.filter(
    (o) => o.technicianId === user.userId && (o.estado === 'asignada' || o.estado === 'en_progreso'),
  ).length;
  const completadasCount = orders.filter((o) => o.estado === 'completada').length;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar Contract: Brand | Nav/Context | Primary Action */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-6">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
            <Wifi className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">FIBRACLIENT</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-sm text-slate-500">Técnicos de Campo</span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-sm text-slate-600 whitespace-nowrap">
          <Wrench className="w-4 h-4 text-slate-400" />
          <span className="font-medium text-slate-900">{user.fullName}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="font-mono text-xs text-slate-500">{user.identifier}</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-red-700 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Órdenes de instalación
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Toma órdenes disponibles, registra el serial ONT y potencia óptica al finalizar.
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Órdenes disponibles</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-blue-600">
              {disponiblesCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">Listas para asignar a tu ruta</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Mis órdenes activas</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-amber-600">
              {enCursoCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">Asignadas o en progreso</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Instalaciones completadas</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-600">
              {completadasCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">Activadas en sistema</div>
          </div>
        </div>

        {/* Filter Segmented Control */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'disponible', label: 'Disponibles' },
              { id: 'mias', label: 'Mis órdenes' },
              { id: 'completada', label: 'Completadas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Orders List */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-48 bg-white border border-slate-200 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
            <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-medium text-slate-900">
              No hay órdenes en esta categoría
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Cuando administración registre nuevas instalaciones aparecerán aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((order) => (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                        <span>{order.orderCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{order.scheduledDate}</span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900">
                        {order.clientName}
                      </h3>
                    </div>
                    <span className={`text-xs font-semibold whitespace-nowrap ${STATUS_COLOR[order.estado]}`}>
                      {STATUS_LABELS[order.estado]}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono">{order.cedula}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-800">{order.planName}</span>
                  </div>

                  <div className="space-y-1.5 text-sm text-slate-600">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <span>{order.direccion}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{order.telefono}</span>
                    </div>
                  </div>

                  {order.notes && (
                    <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                      {order.notes}
                    </p>
                  )}

                  {order.estado === 'completada' && (order.ontSerial || order.signalDbm) && (
                    <div className="text-xs font-mono text-emerald-700 pt-2 border-t border-slate-100 flex flex-wrap gap-3">
                      {order.ontSerial && <span>ONT: {order.ontSerial}</span>}
                      {order.signalDbm && <span>Potencia: {order.signalDbm}</span>}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 truncate">
                    {order.technicianName ? `Técnico: ${order.technicianName}` : 'Sin asignar'}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {order.estado === 'disponible' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAction(order, 'claim')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap"
                      >
                        Tomar orden
                      </button>
                    )}
                    {order.estado === 'asignada' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAction(order, 'start')}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3 h-3" />
                        <span>Iniciar</span>
                      </button>
                    )}
                    {(order.estado === 'asignada' || order.estado === 'en_progreso') && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => openCompleteModal(order)}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Completar</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Complete Installation Modal */}
      {completingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Finalizar instalación
                </h2>
                <p className="text-xs text-slate-500 font-mono">{completingOrder.orderCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingOrder(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAction(completingOrder, 'complete', {
                  ontSerial,
                  signalDbm,
                  notes,
                });
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Serial de equipo ONT / Router
                </label>
                <input
                  type="text"
                  required
                  value={ontSerial}
                  onChange={(e) => setOntSerial(e.target.value)}
                  placeholder="Ej: ZTEG-A81F2930"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Potencia óptica (dBm)
                </label>
                <input
                  type="text"
                  required
                  value={signalDbm}
                  onChange={(e) => setSignalDbm(e.target.value)}
                  placeholder="Ej: -18.4 dBm"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observaciones técnicas
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Metros de fibra drop, caja NAP utilizada, prueba de velocidad..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCompletingOrder(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === completingOrder.id}
                  className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                >
                  {busyId === completingOrder.id ? 'Guardando...' : 'Confirmar instalación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
