import React, { useCallback, useEffect, useState } from 'react';
import { Database, Mail, Plus, X } from 'lucide-react';
import { apiRequest, getStoredToken } from '../../lib/api.ts';
import type { EmailLogEntry, StaffMember } from '../../types.ts';

export function TeamAndEmailsSection() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [emails, setEmails] = useState<EmailLogEntry[]>([]);
  const [tab, setTab] = useState<'equipo' | 'correos'>('equipo');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    role: 'tecnico' as 'admin' | 'tecnico',
  });

  const loadAll = useCallback(async () => {
    try {
      const [sRes, eRes] = await Promise.all([
        apiRequest<{ staff: StaffMember[] }>('/api/staff'),
        apiRequest<{ emails: EmailLogEntry[] }>('/api/emails'),
      ]);
      setStaff(sRes.staff);
      setEmails(eRes.emails);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los datos.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/api/staff', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowCreate(false);
      setForm({ fullName: '', username: '', password: '', email: '', phone: '', role: 'tecnico' });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setSaving(false);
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
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Equipo, correos y SQL</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestiona accesos de administradores/técnicos, revisa claves enviadas y descarga el esquema SQL para Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadSql()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Descargar SQL Supabase</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo técnico / admin</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('equipo')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
            tab === 'equipo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Equipo ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('correos')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
            tab === 'correos' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Correos de claves ({emails.length})
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {tab === 'equipo' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Nombre</th>
                <th className="text-left px-4 py-3 font-medium">Usuario</th>
                <th className="text-left px-4 py-3 font-medium">Rol</th>
                <th className="text-left px-4 py-3 font-medium">Correo</th>
                <th className="text-left px-4 py-3 font-medium">Teléfono</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium text-slate-900">{m.fullName}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{m.username}</td>
                  <td
                    className={`px-4 py-3 text-xs font-semibold ${
                      m.role === 'admin' ? 'text-blue-700' : 'text-slate-700'
                    }`}
                  >
                    {m.role === 'admin' ? 'Administrador' : 'Técnico de campo'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{m.email}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{m.phone || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {emails.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No hay correos registrados todavía.
            </div>
          ) : (
            emails.map((em) => (
              <div key={em.id} className="p-4 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-medium text-slate-900">{em.toEmail}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{em.cedula}</span>
                  </div>
                  <span className="text-xs text-emerald-700 font-medium">Enviado (demo)</span>
                </div>
                <div className="text-sm font-medium text-slate-800">{em.subject}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{em.bodyPreview}</p>
              </div>
            ))
          )}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Crear acceso de equipo</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre completo *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Usuario *</label>
                  <input
                    required
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rol</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as 'admin' | 'tecnico' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="tecnico">Técnico</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contraseña (mín. 6) *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Correo *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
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
                  {saving ? 'Creando...' : 'Crear usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
