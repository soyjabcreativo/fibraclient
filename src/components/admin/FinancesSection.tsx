import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Trash2, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, fmtBs, fmtUsd } from '../../lib/api.ts';
import { exportTransactionsToPdf, exportTransactionsToXls } from '../../utils/exports.ts';
import type { ExchangeRate, FinancialTransaction } from '../../types.ts';

interface FinancesSectionProps {
  rate: ExchangeRate;
  monthlySeries: Array<{ month: string; label: string; ingresos: number; egresos: number }>;
  onDataChanged: () => void;
}

export function FinancesSection({ rate, monthlySeries, onDataChanged }: FinancesSectionProps) {
  const [rows, setRows] = useState<FinancialTransaction[]>([]);
  const [filterType, setFilterType] = useState<'todos' | 'ingreso' | 'egreso'>('todos');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    type: 'egreso' as 'ingreso' | 'egreso',
    category: 'Nómina y Técnicos',
    description: '',
    amountUsd: '',
    reference: '',
    date: new Date().toISOString().slice(0, 10),
  });

  const loadTx = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = filterType === 'todos' ? '' : `?type=${filterType}`;
      const res = await apiRequest<{ transactions: FinancialTransaction[] }>(`/api/transactions${q}`);
      setRows(res.transactions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los movimientos.');
    } finally {
      setLoading(false);
    }
  }, [filterType]);

  useEffect(() => {
    void loadTx();
  }, [loadTx]);

  const totalIngresos = rows
    .filter((r) => r.type === 'ingreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);
  const totalEgresos = rows
    .filter((r) => r.type === 'egreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);
  const net = totalIngresos - totalEgresos;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          amountUsd: Number(form.amountUsd),
        }),
      });
      setShowCreate(false);
      setForm((prev) => ({ ...prev, description: '', amountUsd: '', reference: '' }));
      await loadTx();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/transactions/${id}`, { method: 'DELETE' });
      await loadTx();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Ingresos y egresos</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Libro financiero consolidado exportable a PDF y Excel (.xlsx)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportTransactionsToPdf(rows, rate)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportTransactionsToXls(rows, rate)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Exportar XLS</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo movimiento</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Total ingresos</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {fmtUsd(totalIngresos)}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500">
            {fmtBs(totalIngresos * rate.bcvUsd)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Total egresos</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-red-700">
            {fmtUsd(totalEgresos)}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500">
            {fmtBs(totalEgresos * rate.bcvUsd)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Utilidad neta</div>
          <div
            className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${
              net >= 0 ? 'text-slate-900' : 'text-red-700'
            }`}
          >
            {fmtUsd(net)}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500">
            {fmtBs(net * rate.bcvUsd)}
          </div>
        </div>
      </div>

      {/* Monthly Cashflow Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">
          Comparativo mensual: Ingresos vs. Egresos (USD)
        </h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(value) => fmtUsd(Number(value))}
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="ingresos" name="Ingresos USD" fill="#16a34a" radius={[4, 4, 0, 0]} />
              <Bar dataKey="egresos" name="Egresos USD" fill="#dc2626" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            { id: 'todos', label: 'Todos' },
            { id: 'ingreso', label: 'Solo ingresos' },
            { id: 'egreso', label: 'Solo egresos' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterType(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterType === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Fecha</th>
                <th className="text-left px-4 py-3 font-medium">Tipo</th>
                <th className="text-left px-4 py-3 font-medium">Categoría</th>
                <th className="text-left px-4 py-3 font-medium">Descripción</th>
                <th className="text-left px-4 py-3 font-medium">Ref.</th>
                <th className="text-right px-4 py-3 font-medium">USD</th>
                <th className="text-right px-4 py-3 font-medium">Bs (BCV)</th>
                <th className="text-right px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                    Cargando movimientos...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                    No hay movimientos registrados.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{r.date}</td>
                    <td
                      className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${
                        r.type === 'ingreso' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {r.type === 'ingreso' ? 'Ingreso' : 'Egreso'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                      {r.category}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{r.description}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {r.reference || '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums text-xs font-medium whitespace-nowrap ${
                        r.type === 'ingreso' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {r.type === 'ingreso' ? '+' : '-'}
                      {fmtUsd(r.amountUsd)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {fmtBs(r.amountBs)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(r.id)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Eliminar movimiento"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Transaction Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Registrar movimiento</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                  <select
                    value={form.type}
                    onChange={(e) => {
                      const t = e.target.value as 'ingreso' | 'egreso';
                      setForm({
                        ...form,
                        type: t,
                        category: t === 'ingreso' ? 'Mensualidades Internet' : 'Nómina y Técnicos',
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ingreso">Ingreso</option>
                    <option value="egreso">Egreso</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fecha</label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Categoría</label>
                <input
                  required
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descripción</label>
                <input
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Ej: Compra de bobinas drop fibra 1km"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Monto USD *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.amountUsd}
                    onChange={(e) => setForm({ ...form, amountUsd: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Referencia</label>
                  <input
                    value={form.reference}
                    onChange={(e) => setForm({ ...form, reference: e.target.value })}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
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
                  {saving ? 'Guardando...' : 'Guardar movimiento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
