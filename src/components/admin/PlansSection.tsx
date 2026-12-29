import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiRequest, fmtBs, fmtUsd } from '../../lib/api.ts';
import type { ExchangeRate, InternetPlan } from '../../types.ts';

interface PlansSectionProps {
  plans: InternetPlan[];
  planDistribution: Array<{ name: string; fullName: string; clients: number; priceUsd: number }>;
  rate: ExchangeRate;
  onDataChanged: () => void;
}

interface PlanFormState {
  name: string;
  speedMbps: string;
  priceUsd: string;
  description: string;
  active: boolean;
}

const EMPTY_FORM: PlanFormState = {
  name: '',
  speedMbps: '',
  priceUsd: '',
  description: '',
  active: true,
};

export function PlansSection({
  plans,
  planDistribution,
  rate,
  onDataChanged,
}: PlansSectionProps) {
  const [editingPlan, setEditingPlan] = useState<InternetPlan | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<PlanFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const getClientCount = (planName: string) =>
    planDistribution.find((d) => d.fullName === planName)?.clients ?? 0;

  const openCreate = () => {
    setEditingPlan(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowModal(true);
  };

  const openEdit = (plan: InternetPlan) => {
    setEditingPlan(plan);
    setForm({
      name: plan.name,
      speedMbps: String(plan.speedMbps),
      priceUsd: String(plan.priceUsd),
      description: plan.description || '',
      active: plan.active,
    });
    setError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');

    const payload = {
      name: form.name.trim(),
      speedMbps: Number(form.speedMbps),
      priceUsd: Number(form.priceUsd),
      description: form.description.trim(),
      active: form.active,
    };

    try {
      if (editingPlan) {
        await apiRequest(`/api/plans/${editingPlan.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Plan "${payload.name}" actualizado a ${fmtUsd(payload.priceUsd)}.`);
      } else {
        await apiRequest('/api/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`Plan "${payload.name}" creado correctamente.`);
      }
      setShowModal(false);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (plan: InternetPlan) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/plans/${plan.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !plan.active }),
      });
      setNotice(
        `Plan "${plan.name}" marcado como ${!plan.active ? 'activo' : 'inactivo'}.`,
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.');
    }
  };

  const handleDelete = async (plan: InternetPlan) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/plans/${plan.id}`, { method: 'DELETE' });
      setNotice(`Plan "${plan.name}" eliminado.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el plan.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Planes de internet</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Edita precios, velocidades o crea nuevos planes. Los montos en Bs se recalculan automáticamente según las tasas vigentes.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo plan</span>
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-red-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Plan</th>
                <th className="text-right px-4 py-3 font-medium">Velocidad</th>
                <th className="text-right px-4 py-3 font-medium">Precio USD</th>
                <th className="text-right px-4 py-3 font-medium">Bs (BCV)</th>
                <th className="text-right px-4 py-3 font-medium">Bs (Binance)</th>
                <th className="text-right px-4 py-3 font-medium">Clientes</th>
                <th className="text-left px-4 py-3 font-medium">Estado</th>
                <th className="text-right px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No hay planes registrados. Crea tu primer plan para comenzar.
                  </td>
                </tr>
              ) : (
                plans.map((p) => {
                  const assignedCount = getClientCount(p.name);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        {p.description && (
                          <div className="text-xs text-slate-500 max-w-xs truncate">
                            {p.description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {p.speedMbps} Mbps
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {fmtUsd(p.priceUsd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        {fmtBs(p.priceUsd * rate.bcvUsd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {fmtBs(p.priceUsd * rate.binanceUsdt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-700">
                        {assignedCount}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(p)}
                          className={`text-xs font-semibold hover:underline ${
                            p.active ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {p.active ? 'Activo' : 'Inactivo'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            title="Editar plan"
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            title="Eliminar plan"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Plan Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingPlan ? 'Editar plan de internet' : 'Nuevo plan de internet'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del plan *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej: Fibra Plus 300 Mbps"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Velocidad (Mbps) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={form.speedMbps}
                    onChange={(e) => setForm({ ...form, speedMbps: e.target.value })}
                    placeholder="300"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Precio mensual (USD) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={form.priceUsd}
                    onChange={(e) => setForm({ ...form, priceUsd: e.target.value })}
                    placeholder="45.00"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {Number(form.priceUsd) > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600">
                  <span>BCV: {fmtBs(Number(form.priceUsd) * rate.bcvUsd)}</span>
                  <span>Binance: {fmtBs(Number(form.priceUsd) * rate.binanceUsdt)}</span>
                  <span>EUR: {fmtBs(Number(form.priceUsd) * rate.euroVes)}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Detalle breve del plan..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {editingPlan && (
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Plan activo y disponible</span>
                </label>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg"
                >
                  {saving
                    ? 'Guardando...'
                    : editingPlan
                      ? 'Guardar cambios'
                      : 'Crear plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
