import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { InstallationOrder, InternetPlan, StaffMember } from '../../types.ts';
import { DeltaAmacuroAddressPicker } from './DeltaAmacuroAddressPicker.tsx';

interface InstallationsSectionProps {
  plans: InternetPlan[];
  onDataChanged: () => void;
}

const ESTADO_LABELS: Record<InstallationOrder['estado'], { label: string; cls: string }> = {
  disponible: { label: 'Disponible', cls: 'text-blue-700' },
  asignada: { label: 'Asignada', cls: 'text-amber-700' },
  en_progreso: { label: 'En progreso', cls: 'text-indigo-700' },
  completada: { label: 'Completada', cls: 'text-emerald-700' },
  cancelada: { label: 'Cancelada', cls: 'text-slate-500' },
};

export function InstallationsSection({ plans, onDataChanged }: InstallationsSectionProps) {
  const [orders, setOrders] = useState<InstallationOrder[]>([]);
  const [techs, setTechs] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    clientName: '',
    cedula: '',
    telefono: '',
    direccion: '',
    planName: plans[0]?.name ?? 'Fibra Familia 100 Mbps',
    scheduledDate: new Date().toISOString().slice(0, 10),
    technicianId: '',
    notes: '',
  });

  const handleAddressChange = useCallback((addr: string) => {
    setForm((prev) => (prev.direccion === addr ? prev : { ...prev, direccion: addr }));
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, staffRes] = await Promise.all([
        apiRequest<{ orders: InstallationOrder[] }>('/api/installations'),
        apiRequest<{ staff: StaffMember[] }>('/api/staff'),
      ]);
      setOrders(ordRes.orders);
      setTechs(staffRes.staff.filter((s) => s.role === 'tecnico'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las órdenes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/installations', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          technicianId: form.technicianId ? Number(form.technicianId) : null,
        }),
      });
      setShowCreate(false);
      setForm((prev) => ({
        ...prev,
        clientName: '',
        cedula: '',
        telefono: '',
        direccion: '',
        notes: '',
        technicianId: '',
      }));
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la orden.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignTech = async (orderId: number, techIdStr: string) => {
    try {
      await apiRequest(`/api/installations/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'update',
          technicianId: techIdStr ? Number(techIdStr) : null,
        }),
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al asignar técnico.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Órdenes de instalación</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Las órdenes sin técnico aparecen automáticamente en el panel separado de Técnicos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva instalación</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Código</th>
                <th className="text-left px-4 py-3 font-medium">Cliente</th>
                <th className="text-left px-4 py-3 font-medium">Dirección</th>
                <th className="text-left px-4 py-3 font-medium">Plan</th>
                <th className="text-left px-4 py-3 font-medium">Fecha</th>
                <th className="text-left px-4 py-3 font-medium">Técnico</th>
                <th className="text-left px-4 py-3 font-medium">ONT / dBm</th>
                <th className="text-left px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    Cargando órdenes...
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const st = ESTADO_LABELS[o.estado] ?? ESTADO_LABELS.disponible;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {o.orderCode}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-900">{o.clientName}</div>
                        <div className="text-xs font-mono text-slate-500">
                          {o.cedula} · {o.telefono}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 max-w-[220px] truncate">
                        {o.direccion}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                        {o.planName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {o.scheduledDate}
                      </td>
                      <td className="px-4 py-2.5">
                        {o.estado === 'completada' || o.estado === 'cancelada' ? (
                          <span className="text-xs text-slate-600">
                            {o.technicianName || '—'}
                          </span>
                        ) : (
                          <select
                            value={o.technicianId ? String(o.technicianId) : ''}
                            onChange={(e) => void handleAssignTech(o.id, e.target.value)}
                            className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                          >
                            <option value="">Disponible (Todos)</option>
                            {techs.map((t) => (
                              <option key={t.id} value={String(t.id)}>
                                {t.fullName}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {o.ontSerial ? `${o.ontSerial} (${o.signalDbm || '-'})` : '—'}
                      </td>
                      <td className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${st.cls}`}>
                        {st.label}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Registrar nueva orden de instalación
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nombre / Razón social *
                  </label>
                  <input
                    required
                    value={form.clientName}
                    onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cédula / RIF *</label>
                  <input
                    required
                    value={form.cedula}
                    onChange={(e) => setForm({ ...form, cedula: e.target.value })}
                    placeholder="V-20112233"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono *</label>
                  <input
                    required
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fecha programada *</label>
                  <input
                    type="date"
                    required
                    value={form.scheduledDate}
                    onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <DeltaAmacuroAddressPicker onChange={handleAddressChange} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Plan</label>
                  <select
                    value={form.planName}
                    onChange={(e) => setForm({ ...form, planName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Asignar técnico (opcional)
                  </label>
                  <select
                    value={form.technicianId}
                    onChange={(e) => setForm({ ...form, technicianId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Dejar disponible para todos</option>
                    {techs.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notas</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Indicaciones de llegada, horario, metros estimados..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  {saving ? 'Creando...' : 'Crear orden'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
