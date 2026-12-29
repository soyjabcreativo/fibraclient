import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, fmtBs, fmtNumber, fmtUsd } from '../../lib/api.ts';
import type { DashboardSummary, ExchangeRate, InternetPlan, SessionUser } from '../../types.ts';
import { ClientsSection } from './ClientsSection.tsx';
import { FinancesSection } from './FinancesSection.tsx';
import { BdvPaymentsSection } from './BdvPaymentsSection.tsx';
import { InstallationsSection } from './InstallationsSection.tsx';
import { TeamAndEmailsSection } from './TeamAndEmailsSection.tsx';
import { PlansSection } from './PlansSection.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { PWAInstallButton } from '../PWAInstallPrompt.tsx';

interface AdminPortalProps {
  user: SessionUser;
  onLogout: () => void;
  onSwitchPreview?: (role: 'tecnico' | 'cliente') => void;
}

type AdminSection =
  | 'resumen'
  | 'clientes'
  | 'planes'
  | 'finanzas'
  | 'bdv'
  | 'instalaciones'
  | 'equipo'
  | 'configuracion';

const NAV_ITEMS: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'planes', label: 'Planes', icon: Gauge },
  { id: 'finanzas', label: 'Finanzas', icon: BarChart3 },
  { id: 'bdv', label: 'Pagos BDV', icon: CreditCard },
  { id: 'instalaciones', label: 'Instalaciones', icon: Wrench },
  { id: 'equipo', label: 'Equipo y datos', icon: Shield },
  { id: 'configuracion', label: 'Configuración', icon: Settings },
];

export function AdminPortal({ user, onLogout, onSwitchPreview }: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('resumen');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [plans, setPlans] = useState<InternetPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [rateMsg, setRateMsg] = useState('');

  // Manual rate edit modal
  const [showRateModal, setShowRateModal] = useState(false);
  const [rateForm, setRateForm] = useState({ bcvUsd: '', binanceUsdt: '', euroVes: '' });

  const loadSummary = useCallback(async () => {
    try {
      const [sumRes, planRes] = await Promise.all([
        apiRequest<DashboardSummary>('/api/dashboard/summary'),
        apiRequest<{ plans: InternetPlan[] }>('/api/plans'),
      ]);
      setSummary(sumRes);
      setPlans(planRes.plans);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleRefreshRates = async () => {
    setRefreshingRates(true);
    setRateMsg('');
    try {
      const res = await apiRequest<{ rate: ExchangeRate; message: string }>('/api/rates/refresh', {
        method: 'POST',
      });
      setRateMsg(res.message);
      setSummary((prev) => (prev ? { ...prev, rate: res.rate } : prev));
    } catch (err) {
      setRateMsg(err instanceof Error ? err.message : 'No se pudieron actualizar las tasas.');
    } finally {
      setRefreshingRates(false);
    }
  };

  const openEditRates = () => {
    if (!summary) return;
    setRateForm({
      bcvUsd: String(summary.rate.bcvUsd),
      binanceUsdt: String(summary.rate.binanceUsdt),
      euroVes: String(summary.rate.euroVes),
    });
    setShowRateModal(true);
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ rate: ExchangeRate; message: string }>('/api/rates', {
        method: 'PUT',
        body: JSON.stringify({
          bcvUsd: Number(rateForm.bcvUsd),
          binanceUsdt: Number(rateForm.binanceUsdt),
          euroVes: Number(rateForm.euroVes),
        }),
      });
      setSummary((prev) => (prev ? { ...prev, rate: res.rate } : prev));
      setRateMsg(res.message);
      setShowRateModal(false);
    } catch (err) {
      setRateMsg(err instanceof Error ? err.message : 'Error al guardar tasas.');
    }
  };

  const sectionTitle = NAV_ITEMS.find((n) => n.id === section)?.label ?? 'Resumen';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 bg-slate-900 text-slate-300 flex-col shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
            <Wifi className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-white">FIBRACLIENT</span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {onSwitchPreview && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSwitchPreview('tecnico')}
                className="px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                Vista Técnico
              </button>
              <button
                type="button"
                onClick={() => onSwitchPreview('cliente')}
                className="px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                Vista Cliente
              </button>
            </div>
          )}
          <div className="text-xs">
            <div className="font-medium text-white truncate">{user.fullName}</div>
            <div className="text-slate-400 truncate">{user.identifier}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 bg-slate-900 text-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-bold text-white">FIBRACLIENT</span>
              <button type="button" onClick={() => setMobileOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      section === item.id ? 'bg-blue-600 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-2">
              {onSwitchPreview && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onSwitchPreview('tecnico');
                    }}
                    className="py-1.5 text-[11px] font-medium bg-slate-800/80 rounded-lg"
                  >
                    Vista Técnico
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onSwitchPreview('cliente');
                    }}
                    className="py-1.5 text-[11px] font-medium bg-slate-800/80 rounded-lg"
                  >
                    Vista Cliente
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 text-xs font-medium bg-slate-800 rounded-lg"
              >
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap truncate">
              <span className="text-slate-400">Administración</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{sectionTitle}</span>
            </div>
          </div>

          {summary && (
            <div className="hidden xl:flex items-center gap-5 text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
              <span>
                BCV <strong className="text-slate-900">Bs. {fmtNumber(summary.rate.bcvUsd)}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Binance <strong className="text-slate-900">Bs. {fmtNumber(summary.rate.binanceUsdt)}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Euro <strong className="text-slate-900">Bs. {fmtNumber(summary.rate.euroVes)}</strong>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              disabled={refreshingRates}
              onClick={() => void handleRefreshRates()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualizar tasas</span>
            </button>
            <button
              type="button"
              onClick={openEditRates}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 whitespace-nowrap"
              title="Editar tasas manualmente"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {rateMsg && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between">
              <span>{rateMsg}</span>
              <button type="button" onClick={() => setRateMsg('')} className="text-blue-600">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loading || !summary ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {section === 'resumen' && (
                <div className="space-y-6">
                  {/* Daily Rates Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-500">Tasa oficial BCV (USD)</div>
                        <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                          Bs. {fmtNumber(summary.rate.bcvUsd)}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-blue-700">USD</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-500">Tasa Binance (USDT P2P)</div>
                        <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                          Bs. {fmtNumber(summary.rate.binanceUsdt)}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-amber-700">USDT</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-500">Tasa Euro Oficial (EUR)</div>
                        <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                          Bs. {fmtNumber(summary.rate.euroVes)}
                        </div>
                      </div>
                      <span className="text-xs font-medium text-slate-700">EUR</span>
                    </div>
                  </div>

                  {/* Primary KPIs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-lg p-5">
                      <div className="text-xs text-slate-500">Clientes totales</div>
                      <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900">
                        {summary.kpis.totalClients.toLocaleString('es-VE')}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {summary.kpis.activeClients} activos · {summary.kpis.moraClients} en mora
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-5">
                      <div className="text-xs text-slate-500">Ingresos acumulados</div>
                      <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-700">
                        {fmtUsd(summary.kpis.totalIngresos)}
                      </div>
                      <div className="mt-1 text-xs font-mono text-slate-500">
                        {fmtBs(summary.kpis.totalIngresos * summary.rate.bcvUsd)}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-5">
                      <div className="text-xs text-slate-500">Egresos acumulados</div>
                      <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-red-700">
                        {fmtUsd(summary.kpis.totalEgresos)}
                      </div>
                      <div className="mt-1 text-xs font-mono text-slate-500">
                        Balance: {fmtUsd(summary.kpis.netProfit)}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-5">
                      <div className="text-xs text-slate-500">Instalaciones pendientes</div>
                      <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-blue-600">
                        {summary.kpis.pendingOrders}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        Disponibles / en progreso
                      </div>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                    <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Evolución de ingresos y egresos (USD)
                        </h3>
                        <button
                          type="button"
                          onClick={() => setSection('finanzas')}
                          className="text-xs font-medium text-blue-600 hover:underline"
                        >
                          Ver reporte completo
                        </button>
                      </div>
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={summary.monthlySeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                            <Tooltip
                              formatter={(value) => fmtUsd(Number(value))}
                              contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                            />
                            <Area
                              type="monotone"
                              dataKey="ingresos"
                              name="Ingresos"
                              stroke="#16a34a"
                              fill="#16a34a"
                              fillOpacity={0.12}
                              strokeWidth={2}
                            />
                            <Area
                              type="monotone"
                              dataKey="egresos"
                              name="Egresos"
                              stroke="#dc2626"
                              fill="#dc2626"
                              fillOpacity={0.08}
                              strokeWidth={2}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-6">
                      <h3 className="text-sm font-semibold text-slate-900 mb-4">
                        Clientes por plan
                      </h3>
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={summary.planDistribution} layout="vertical" margin={{ left: 10 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                            <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={92}
                              tick={{ fill: '#334155', fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }} />
                            <Bar dataKey="clients" name="Clientes" fill="#2563eb" radius={[0, 4, 4, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Recent BDV Payments */}
                  <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Últimas confirmaciones automáticas BDV
                      </h3>
                      <button
                        type="button"
                        onClick={() => setSection('bdv')}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Abrir simulador BDV
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                          <tr>
                            <th className="text-left px-5 py-2.5 font-medium">Fecha</th>
                            <th className="text-left px-5 py-2.5 font-medium">Cliente</th>
                            <th className="text-left px-5 py-2.5 font-medium">Cédula</th>
                            <th className="text-left px-5 py-2.5 font-medium">Referencia</th>
                            <th className="text-right px-5 py-2.5 font-medium">Bs</th>
                            <th className="text-right px-5 py-2.5 font-medium">USD</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {summary.recentPayments.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-2.5 font-mono text-xs">{p.paidAt}</td>
                              <td className="px-5 py-2.5 text-xs font-medium text-slate-900">{p.clientName}</td>
                              <td className="px-5 py-2.5 font-mono text-xs text-slate-600">{p.cedula}</td>
                              <td className="px-5 py-2.5 font-mono text-xs text-slate-700">{p.reference}</td>
                              <td className="px-5 py-2.5 text-right font-mono tabular-nums text-xs">{fmtBs(p.amountBs)}</td>
                              <td className="px-5 py-2.5 text-right font-mono tabular-nums text-xs font-medium text-emerald-700">
                                {fmtUsd(p.amountUsd)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {section === 'clientes' && (
                <ClientsSection plans={plans} onDataChanged={() => void loadSummary()} />
              )}

              {section === 'planes' && (
                <PlansSection
                  plans={plans}
                  planDistribution={summary.planDistribution}
                  rate={summary.rate}
                  onDataChanged={() => void loadSummary()}
                />
              )}

              {section === 'finanzas' && (
                <FinancesSection
                  rate={summary.rate}
                  monthlySeries={summary.monthlySeries}
                  onDataChanged={() => void loadSummary()}
                />
              )}

              {section === 'bdv' && (
                <BdvPaymentsSection rate={summary.rate} onDataChanged={() => void loadSummary()} />
              )}

              {section === 'instalaciones' && (
                <InstallationsSection plans={plans} onDataChanged={() => void loadSummary()} />
              )}

              {section === 'equipo' && <TeamAndEmailsSection />}

              {section === 'configuracion' && (
                <SettingsSection onDataChanged={() => void loadSummary()} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Edit Rates Modal */}
      {showRateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-sm shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Actualizar tasas del día</h3>
              <button
                type="button"
                onClick={() => setShowRateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRates} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tasa BCV (Bs / USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={rateForm.bcvUsd}
                  onChange={(e) => setRateForm({ ...rateForm, bcvUsd: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tasa Binance P2P (Bs / USDT)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={rateForm.binanceUsdt}
                  onChange={(e) => setRateForm({ ...rateForm, binanceUsdt: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tasa Euro (Bs / EUR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={rateForm.euroVes}
                  onChange={(e) => setRateForm({ ...rateForm, euroVes: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRateModal(false)}
                  className="px-4 py-2 text-sm text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  Guardar tasas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
