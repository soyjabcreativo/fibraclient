import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Pencil,
} from 'lucide-react';
import { apiRequest, fmtUsd } from '../../lib/api.ts';
import {
  formatCutoffDay,
  formatCutoffDayShort,
  getNextCutoffLabel,
  normalizeCutoffValue,
} from '../../lib/cutoff.ts';
import {
  downloadClientCsvTemplate,
  exportClientsToPdf,
  exportClientsToXls,
  parseSpreadsheetFile,
  type ExportClientRow,
} from '../../utils/exports.ts';
import type { ClientRecord, InternetPlan } from '../../types.ts';
import { DeltaAmacuroAddressPicker } from './DeltaAmacuroAddressPicker.tsx';

interface ClientsSectionProps {
  plans: InternetPlan[];
  onDataChanged: () => void;
}

const ESTADO_STYLE: Record<ClientRecord['estado'], { label: string; cls: string }> = {
  activo: { label: 'Activo', cls: 'text-emerald-700' },
  mora: { label: 'En mora', cls: 'text-amber-700' },
  suspendido: { label: 'Suspendido', cls: 'text-red-700' },
  por_instalar: { label: 'Por instalar', cls: 'text-blue-700' },
};

export function ClientsSection({ plans, onDataChanged }: ClientsSectionProps) {
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('todos');
  const [planFilter, setPlanFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  // Add client modal
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    nombre: '',
    apellido: '',
    cedula: '',
    email: '',
    direccion: '',
    telefono: '',
    planId: plans[0]?.id ?? 1,
    fechaInstalacion: new Date().toISOString().slice(0, 10),
    fechaCorte: String(new Date().getDate()),
    estado: 'activo' as ClientRecord['estado'],
    crearOrdenInstalacion: true,
  });
  const [saving, setSaving] = useState(false);

  // Edit cutoff day / plan / estado modal
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [editForm, setEditForm] = useState({
    fechaCorte: '1',
    planId: plans[0]?.id ?? 1,
    estado: 'activo' as ClientRecord['estado'],
  });
  const [editSaving, setEditSaving] = useState(false);

  const [credentialResult, setCredentialResult] = useState<{
    cedula: string;
    email: string;
    password: string;
    name: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // CSV/Excel Import modal
  const [showImport, setShowImport] = useState(false);
  const [importRows, setImportRows] = useState<Array<Record<string, unknown>>>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    inserted: number;
    skipped: number;
    totalProcessed: number;
    errors: Array<{ row: number; reason: string }>;
  } | null>(null);

  useEffect(() => {
    if (plans.length > 0 && !plans.some((p) => p.id === form.planId)) {
      setForm((prev) => ({ ...prev, planId: plans[0].id }));
    }
  }, [plans, form.planId]);

  const handleAddressChange = useCallback((addr: string) => {
    setForm((prev) => (prev.direccion === addr ? prev : { ...prev, direccion: addr }));
  }, []);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '25',
      });
      if (search.trim()) params.set('search', search.trim());
      if (estadoFilter !== 'todos') params.set('estado', estadoFilter);
      if (planFilter) params.set('planId', planFilter);

      const res = await apiRequest<{
        clients: ClientRecord[];
        pagination: { page: number; total: number; totalPages: number };
      }>(`/api/clients?${params.toString()}`);

      setClients(res.clients);
      setTotal(res.pagination.total);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los clientes.');
    } finally {
      setLoading(false);
    }
  }, [page, search, estadoFilter, planFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadClients();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadClients]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest<{
        client: ClientRecord;
        generatedPassword: string;
        emailSentTo: string;
      }>('/api/clients', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          planId: Number(form.planId),
        }),
      });
      setShowCreate(false);
      setCredentialResult({
        cedula: res.client.cedula,
        email: res.emailSentTo,
        password: res.generatedPassword,
        name: `${res.client.nombre} ${res.client.apellido}`,
      });
      setForm((prev) => ({
        ...prev,
        nombre: '',
        apellido: '',
        cedula: '',
        email: '',
        direccion: '',
        telefono: '',
      }));
      setPage(1);
      await loadClients();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (client: ClientRecord) => {
    try {
      const res = await apiRequest<{ generatedPassword: string; emailSentTo: string }>(
        `/api/clients/${client.id}/reset-password`,
        { method: 'POST' },
      );
      setCredentialResult({
        cedula: client.cedula,
        email: res.emailSentTo,
        password: res.generatedPassword,
        name: `${client.nombre} ${client.apellido}`,
      });
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al generar contraseña.');
    }
  };

  const openEditClient = (client: ClientRecord) => {
    setError('');
    setEditingClient(client);
    setEditForm({
      fechaCorte: normalizeCutoffValue(client.fechaCorte) || String(new Date().getDate()),
      planId: client.planId ?? plans[0]?.id ?? 1,
      estado: client.estado,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setEditSaving(true);
    setError('');
    try {
      await apiRequest(`/api/clients/${editingClient.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          fechaCorte: editForm.fechaCorte,
          planId: Number(editForm.planId),
          estado: editForm.estado,
        }),
      });
      setEditingClient(null);
      await loadClients();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el cliente.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (client: ClientRecord) => {
    try {
      await apiRequest(`/api/clients/${client.id}`, { method: 'DELETE' });
      await loadClients();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el cliente.');
    }
  };

  const handleExport = async (kind: 'xls' | 'pdf') => {
    setExporting(true);
    try {
      const res = await apiRequest<{ clients: ExportClientRow[] }>('/api/clients/export');
      if (kind === 'xls') exportClientsToXls(res.clients);
      else exportClientsToPdf(res.clients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo exportar.');
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    setImportFileName(file.name);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setImportRows(parsed);
    } catch {
      setError('No se pudo leer el archivo. Usa formato .csv, .xls o .xlsx.');
    }
  };

  const handleRunImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    try {
      const res = await apiRequest<{
        inserted: number;
        skipped: number;
        totalProcessed: number;
        errors: Array<{ row: number; reason: string }>;
      }>('/api/clients/import', {
        method: 'POST',
        body: JSON.stringify({ rows: importRows }),
      });
      setImportResult(res);
      setImportRows([]);
      setPage(1);
      await loadClients();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error en la importación.');
    } finally {
      setImporting(false);
    }
  };

  const copyCredentials = async () => {
    if (!credentialResult) return;
    const text = `FIBRACLIENT — Credenciales de acceso\nUsuario (Cédula): ${credentialResult.cedula}\nContraseña temporal: ${credentialResult.password}\nCorreo registrado: ${credentialResult.email}`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Padrón de clientes</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {total.toLocaleString('es-VE')} suscriptores registrados · Búsqueda paginada preparada para +1.000 clientes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport('pdf')}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport('xls')}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>XLS</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImportResult(null);
              setImportRows([]);
              setImportFileName('');
              setShowImport(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar Excel / CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo cliente</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Buscar por nombre, apellido, cédula, teléfono o dirección..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
        <select
          value={estadoFilter}
          onChange={(e) => {
            setPage(1);
            setEstadoFilter(e.target.value);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="todos">Todos los estados</option>
          <option value="activo">Activos</option>
          <option value="mora">En mora</option>
          <option value="suspendido">Suspendidos</option>
          <option value="por_instalar">Por instalar</option>
        </select>
        <select
          value={planFilter}
          onChange={(e) => {
            setPage(1);
            setPlanFilter(e.target.value);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Todos los planes</option>
          {plans.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* High-Density Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Cédula</th>
                <th className="text-left px-4 py-3 font-medium">Cliente</th>
                <th className="text-left px-4 py-3 font-medium">Teléfono</th>
                <th className="text-left px-4 py-3 font-medium">Plan</th>
                <th className="text-left px-4 py-3 font-medium">Instalación</th>
                <th className="text-left px-4 py-3 font-medium">Día de corte</th>
                <th className="text-right px-4 py-3 font-medium">Saldo</th>
                <th className="text-left px-4 py-3 font-medium">Estado</th>
                <th className="text-right px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className="px-4 py-3">
                      <div className="h-5 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">
                    No se encontraron clientes con ese criterio de búsqueda.
                  </td>
                </tr>
              ) : (
                clients.map((c) => {
                  const est = ESTADO_STYLE[c.estado] ?? ESTADO_STYLE.activo;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {c.cedula}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 whitespace-nowrap">
                          {c.nombre || c.apellido ? `${c.nombre} ${c.apellido}`.trim() : <span className="text-slate-300">—</span>}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[220px]">
                          {c.direccion || <span className="text-slate-300">Sin dirección</span>}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {c.telefono || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {c.planName ? (
                          <>
                            <div className="text-xs font-medium text-slate-800">{c.planName}</div>
                            <div className="text-xs font-mono text-slate-500">
                              {fmtUsd(c.planPriceUsd ?? 0)}/mes
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {c.fechaInstalacion || <span className="text-slate-300">—</span>}
                      </td>
                      <td
                        className="px-4 py-2.5 whitespace-nowrap"
                        title={
                          formatCutoffDay(c.fechaCorte)
                            ? `${formatCutoffDay(c.fechaCorte)} · Próximo: ${getNextCutoffLabel(c.fechaCorte)}`
                            : 'Sin día asignado'
                        }
                      >
                        {formatCutoffDayShort(c.fechaCorte) ? (
                          <div>
                            <div className="font-mono text-xs font-medium text-slate-800">
                              {formatCutoffDayShort(c.fechaCorte)}
                            </div>
                            <div className="text-[11px] text-slate-400">Cada mes</div>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        <span className={c.saldoUsd > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'}>
                          {fmtUsd(c.saldoUsd)}
                        </span>
                      </td>
                      <td className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${est.cls}`}>
                        {est.label}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Editar día de corte, plan o estado"
                            onClick={() => openEditClient(c)}
                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Generar nueva clave dinámica y enviar correo"
                            onClick={() => void handleResetPassword(c)}
                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Eliminar cliente"
                            onClick={() => void handleDelete(c)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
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

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Página {page} de {totalPages} · {total.toLocaleString('es-VE')} registros
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Create Client Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Registrar nuevo cliente</h3>
                <p className="text-xs text-slate-500">
                  Se generará automáticamente su contraseña dinámica y se registrará el envío por correo.
                </p>
              </div>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre *</label>
                  <input
                    required
                    value={form.nombre}
                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Apellido *</label>
                  <input
                    required
                    value={form.apellido}
                    onChange={(e) => setForm({ ...form, apellido: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cédula (Usuario) *</label>
                  <input
                    required
                    value={form.cedula}
                    onChange={(e) => setForm({ ...form, cedula: e.target.value })}
                    placeholder="V-20123456"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono *</label>
                  <input
                    required
                    value={form.telefono}
                    onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                    placeholder="0414-0000000"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="cliente@correo.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <DeltaAmacuroAddressPicker onChange={handleAddressChange} />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Plan adquirido *</label>
                  <select
                    value={form.planId}
                    onChange={(e) => setForm({ ...form, planId: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({fmtUsd(p.priceUsd)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fecha de instalación *</label>
                  <input
                    type="date"
                    required
                    value={form.fechaInstalacion}
                    onChange={(e) => setForm({ ...form, fechaInstalacion: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Día de corte mensual *
                  </label>
                  <select
                    required
                    value={form.fechaCorte}
                    onChange={(e) => setForm({ ...form, fechaCorte: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={String(day)}>
                        Día {day} de cada mes
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Se repite cada mes · Próximo: {getNextCutoffLabel(form.fechaCorte)}
                    {Number(form.fechaCorte) >= 29 ? ' (en meses cortos se ajusta al último día).' : ''}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.crearOrdenInstalacion}
                  onChange={(e) => setForm({ ...form, crearOrdenInstalacion: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Crear orden de instalación disponible para el panel de Técnicos</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  {saving ? 'Guardando...' : 'Registrar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Client Cutoff Day / Plan / Estado Modal */}
      {editingClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Editar cliente</h3>
                <p className="text-xs text-slate-500">
                  {editingClient.nombre} {editingClient.apellido} · {editingClient.cedula}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Día de corte mensual *
                </label>
                <select
                  required
                  value={editForm.fechaCorte}
                  onChange={(e) => setEditForm({ ...editForm, fechaCorte: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                    <option key={day} value={String(day)}>
                      Día {day} de cada mes
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Se repite todos los meses · Próximo vencimiento: {getNextCutoffLabel(editForm.fechaCorte)}
                  {Number(editForm.fechaCorte) >= 29 ? ' (en meses cortos se ajusta al último día).' : ''}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Plan</label>
                <select
                  value={editForm.planId}
                  onChange={(e) => setEditForm({ ...editForm, planId: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({fmtUsd(p.priceUsd)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                <select
                  value={editForm.estado}
                  onChange={(e) =>
                    setEditForm({ ...editForm, estado: e.target.value as ClientRecord['estado'] })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="activo">Activo</option>
                  <option value="mora">En mora</option>
                  <option value="suspendido">Suspendido</option>
                  <option value="por_instalar">Por instalar</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  {editSaving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Generated Dynamic Password / Simulated Email Modal */}
      {credentialResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Credenciales generadas y enviadas (Demo)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{credentialResult.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setCredentialResult(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Usuario (Cédula)</span>
                <span className="font-mono font-semibold text-slate-900">{credentialResult.cedula}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Contraseña temporal</span>
                <span className="font-mono font-semibold text-blue-700">{credentialResult.password}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Enviado a</span>
                <span className="text-xs text-slate-700 truncate max-w-[200px]">{credentialResult.email}</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              El cliente podrá cambiar esta contraseña desde su propio portal una vez inicie sesión. El registro también quedó guardado en la pestaña Correos.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void copyCredentials()}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar datos'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCredentialResult(null)}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Excel / CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Importación masiva Excel / CSV
                </h3>
                <p className="text-xs text-slate-500">
                  Carga cientos o miles de clientes en segundos con contraseñas dinámicas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Columnas: NOMBRE, APELLIDO, CEDULA, DIRECCION, TELEFONO, PLAN ADQUIRIDO, FECHA DE INSTALACION, DIA DE CORTE (1–31)</span>
                <button
                  type="button"
                  onClick={downloadClientCsvTemplate}
                  className="text-blue-600 font-medium hover:underline whitespace-nowrap ml-3 shrink-0"
                >
                  Descargar plantilla CSV
                </button>
              </div>

              <label className="block border-2 border-dashed border-slate-300 rounded-lg p-8 text-center cursor-pointer hover:border-blue-500 transition-colors">
                <Upload className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="mt-2 text-sm font-medium text-slate-700">
                  {importFileName || 'Selecciona un archivo .CSV, .XLS o .XLSX'}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Hasta 2.500 clientes por archivo
                </div>
                <input
                  type="file"
                  accept=".csv,.xls,.xlsx"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>

              {importRows.length > 0 && (() => {
                const detectedHeaders = Object.keys(importRows[0] ?? {});
                const norm = (s: string) =>
                  s
                    .trim()
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/[_-]+/g, ' ');
                const recognizedAliases = new Set([
                  'nombre', 'nombres', 'first name', 'name', 'cliente',
                  'apellido', 'apellidos', 'last name',
                  'cedula', 'dni', 'rif', 'documento', 'ci',
                  'direccion', 'address', 'sector', 'ubicacion',
                  'telefono', 'phone', 'celular', 'tlf', 'movil', 'whatsapp',
                  'email', 'correo', 'mail', 'correo electronico',
                  'plan adquirido', 'plan', 'servicio', 'velocidad',
                  'fecha de instalacion', 'fecha instalacion', 'instalacion',
                  'dia de corte', 'dia corte', 'fecha de corte', 'fecha corte', 'corte', 'dia de pago', 'dia pago', 'vencimiento',
                  'estado', 'status', 'estatus',
                ]);
                const matched = detectedHeaders.filter((h) => recognizedAliases.has(norm(h)));
                const ignored = detectedHeaders.filter((h) => !recognizedAliases.has(norm(h)));
                return (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="text-slate-800">
                      Listo para importar <span className="font-mono font-semibold">{importRows.length}</span> fila(s) desde <span className="font-medium">{importFileName}</span>.
                    </div>
                    <div className="text-emerald-700">
                      <strong>Columnas reconocidas ({matched.length}):</strong>{' '}
                      {matched.length ? matched.join(', ') : 'Ninguna'}
                    </div>
                    {ignored.length > 0 && (
                      <div className="text-amber-700">
                        <strong>No adaptadas / se omitirán ({ignored.length}):</strong>{' '}
                        {ignored.join(', ')}
                      </div>
                    )}
                    <div className="text-slate-500">
                      Los campos faltantes o no reconocidos quedarán completamente en blanco (no se inventarán datos).
                    </div>
                  </div>
                );
              })()}

              {importResult && (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-1">
                  <div className="font-semibold">Importación completada</div>
                  <div className="text-xs font-mono">
                    Insertados: {importResult.inserted} · Duplicados omitidos: {importResult.skipped} · Errores: {importResult.errors.length}
                  </div>
                  {importResult.errors.length > 0 && (
                    <div className="text-xs text-red-700 pt-1">
                      Ej. fila {importResult.errors[0].row}: {importResult.errors[0].reason}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  disabled={importRows.length === 0 || importing}
                  onClick={() => void handleRunImport()}
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg"
                >
                  {importing ? 'Importando clientes...' : 'Procesar importación'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
