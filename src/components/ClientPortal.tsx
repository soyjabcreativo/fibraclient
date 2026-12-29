import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  KeyRound,
  LogOut,
  Receipt,
  Wifi,
} from 'lucide-react';
import { apiRequest, fmtBs, fmtNumber, fmtUsd } from '../lib/api.ts';
import {
  formatCutoffDay,
  formatCutoffDayShort,
  getNextCutoffLabel,
  isCutoffDueToday,
} from '../lib/cutoff.ts';
import {
  VENEZUELAN_BANKS,
  type ExchangeRate,
  type InstallationOrder,
  type PaymentRecord,
  type SessionUser,
} from '../types.ts';
import { PWAInstallButton } from './PWAInstallPrompt.tsx';

interface ClientPortalProps {
  user: SessionUser;
  onLogout: () => void;
}

interface ClientProfileData {
  profile: {
    id: number;
    nombre: string;
    apellido: string;
    cedula: string;
    email: string;
    direccion: string;
    telefono: string;
    fechaInstalacion: string;
    fechaCorte: string;
    estado: 'activo' | 'mora' | 'suspendido' | 'por_instalar';
    mustChangePassword: boolean;
    saldoUsd: number;
    ultimoPago: string | null;
    planName: string | null;
    planSpeedMbps: number | null;
    planPriceUsd: number | null;
    planDescription: string | null;
  };
  rate: ExchangeRate;
  payments: PaymentRecord[];
  installationOrder: InstallationOrder | null;
}

export function ClientPortal({ user, onLogout }: ClientPortalProps) {
  const [data, setData] = useState<ClientProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'resumen' | 'pagar' | 'historial' | 'clave'>('resumen');
  const [error, setError] = useState('');

  // Payment BDV Demo form
  const [referencia, setReferencia] = useState('');
  const [bancoOrigen, setBancoOrigen] = useState('0102');
  const [telefonoOrigen, setTelefonoOrigen] = useState('');
  const [metodo, setMetodo] = useState<'pago_movil_bdv' | 'transferencia_bdv'>('pago_movil_bdv');
  const [tasaTipo, setTasaTipo] = useState<'BCV' | 'BINANCE' | 'EURO'>('BCV');
  const [fechaPago, setFechaPago] = useState(() => new Date().toISOString().slice(0, 10));
  const [payLoading, setPayLoading] = useState(false);
  const [payResult, setPayResult] = useState<{
    ok: boolean;
    message: string;
    payload?: Record<string, unknown>;
  } | null>(null);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [passLoading, setPassLoading] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<ClientProfileData>('/api/client/profile');
      setData(res);
      setTelefonoOrigen((prev) => prev || res.profile.telefono);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar tu cuenta.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const activeRateValue = data
    ? tasaTipo === 'BINANCE'
      ? data.rate.binanceUsdt
      : tasaTipo === 'EURO'
        ? data.rate.euroVes
        : data.rate.bcvUsd
    : 1;

  const amountUsdToPay = data
    ? data.profile.saldoUsd > 0
      ? data.profile.saldoUsd
      : (data.profile.planPriceUsd ?? 0)
    : 0;

  const montoBsCalculado = Number((amountUsdToPay * activeRateValue).toFixed(2));

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setPayLoading(true);
    setPayResult(null);
    try {
      const res = await apiRequest<{
        payment: PaymentRecord;
        cutoffDay?: string;
        newFechaCorte: string;
        nextCutoffLabel?: string;
        bdvPayload: Record<string, unknown>;
      }>('/api/bdv/verify', {
        method: 'POST',
        body: JSON.stringify({
          cedula: data.profile.cedula,
          referencia: referencia.trim(),
          bancoOrigen,
          telefonoOrigen: telefonoOrigen.trim(),
          metodo,
          tasaTipo,
          montoBs: montoBsCalculado,
          fechaPago,
        }),
      });
      const dayLabel = formatCutoffDay(res.cutoffDay || data.profile.fechaCorte);
      setPayResult({
        ok: true,
        message: `Pago confirmado por Banco de Venezuela (${res.payment.bdvTransactionId}). Tu pago mensual se mantiene el ${dayLabel}${res.nextCutoffLabel ? ` (próximo: ${res.nextCutoffLabel})` : ''}.`,
        payload: res.bdvPayload,
      });
      setReferencia('');
      await loadProfile();
    } catch (err: unknown) {
      const custom = err as Error & { payload?: { bdvPayload?: Record<string, unknown> } };
      setPayResult({
        ok: false,
        message: custom.message || 'No se pudo confirmar el pago.',
        payload: custom.payload?.bdvPayload,
      });
    } finally {
      setPayLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (newPassword !== confirmPassword) {
      setPassMsg({ ok: false, text: 'Las contraseñas nuevas no coinciden.' });
      return;
    }
    setPassLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPassMsg({ ok: true, text: res.message });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadProfile();
    } catch (err) {
      setPassMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.',
      });
    } finally {
      setPassLoading(false);
    }
  };

  const statusText = (estado: string) => {
    switch (estado) {
      case 'activo':
        return { label: 'Servicio activo', cls: 'text-emerald-700' };
      case 'mora':
        return { label: 'Pago pendiente', cls: 'text-amber-700' };
      case 'suspendido':
        return { label: 'Servicio suspendido', cls: 'text-red-700' };
      default:
        return { label: 'Instalación pendiente', cls: 'text-blue-700' };
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-6">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
            <Wifi className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">FIBRACLIENT</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-sm text-slate-500">Portal del Cliente</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {(
            [
              { id: 'resumen', label: 'Mi plan' },
              { id: 'pagar', label: 'Reportar pago' },
              { id: 'historial', label: 'Mis pagos' },
              { id: 'clave', label: 'Seguridad' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton />
          <span className="hidden sm:inline font-mono text-xs text-slate-500">{user.identifier}</span>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-red-700 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Mobile tab selector */}
        <div className="md:hidden grid grid-cols-4 gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'resumen', label: 'Plan' },
              { id: 'pagar', label: 'Pagar' },
              { id: 'historial', label: 'Pagos' },
              { id: 'clave', label: 'Clave' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-1.5 text-xs font-medium rounded-md ${
                tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="space-y-4">
            <div className="h-32 bg-white border border-slate-200 rounded-lg animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
          </div>
        ) : (
          <>
            {data.profile.mustChangePassword && tab !== 'clave' && (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-sm text-amber-900">
                  Estás usando una contraseña temporal enviada al registrarte. Por tu seguridad, te recomendamos cambiarla.
                </div>
                <button
                  type="button"
                  onClick={() => setTab('clave')}
                  className="text-xs font-semibold text-amber-900 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Cambiar ahora
                </button>
              </div>
            )}

            {/* RESUMEN */}
            {tab === 'resumen' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{data.profile.cedula}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${statusText(data.profile.estado).cls}`}>
                        {statusText(data.profile.estado).label}
                      </span>
                    </div>
                    <h1 className="mt-1 text-2xl font-semibold text-slate-900">
                      Hola, {data.profile.nombre} {data.profile.apellido}
                    </h1>
                    <p className="mt-1 text-sm text-slate-500">{data.profile.direccion}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTab('pagar')}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Reportar pago BDV</span>
                  </button>
                </div>

                {/* Plan & Cutoff Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="text-xs text-slate-500">Plan contratado</div>
                    <div className="mt-1.5 text-base font-semibold text-slate-900">
                      {data.profile.planName || 'Sin plan asignado'}
                    </div>
                    <div className="mt-1 text-xs font-mono text-slate-500">
                      {data.profile.planSpeedMbps ? `${data.profile.planSpeedMbps} Mbps simétricos` : '—'}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="text-xs text-slate-500">Día de pago mensual</div>
                    <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
                      {formatCutoffDayShort(data.profile.fechaCorte) || 'Por definir'}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {formatCutoffDayShort(data.profile.fechaCorte)
                        ? isCutoffDueToday(data.profile.fechaCorte)
                          ? `Todos los meses · Vence hoy (${getNextCutoffLabel(data.profile.fechaCorte)})`
                          : `Todos los meses · Próximo: ${getNextCutoffLabel(data.profile.fechaCorte)}`
                        : `Instalado: ${data.profile.fechaInstalacion || '—'}`}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="text-xs text-slate-500">Saldo pendiente</div>
                    <div
                      className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
                        data.profile.saldoUsd > 0 ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {fmtUsd(data.profile.saldoUsd)}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {data.profile.saldoUsd > 0 ? 'Por conciliar' : 'Cuenta al día'}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="text-xs text-slate-500">Último pago</div>
                    <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
                      {data.profile.ultimoPago || '—'}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{data.profile.telefono}</div>
                  </div>
                </div>

                {/* Live Rate Conversion Card */}
                <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Equivalencia de mensualidad según tasa del día
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Referencia para tu plan {data.profile.planName || 'asignado'} ({fmtUsd(amountUsdToPay)})
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                    <div>
                      <div className="text-xs text-slate-500">
                        Tasa BCV (Bs. {fmtNumber(data.rate.bcvUsd)})
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                        {fmtBs(amountUsdToPay * data.rate.bcvUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">
                        Binance USDT (Bs. {fmtNumber(data.rate.binanceUsdt)})
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                        {fmtBs(amountUsdToPay * data.rate.binanceUsdt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">
                        Euro Oficial (Bs. {fmtNumber(data.rate.euroVes)})
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
                        {fmtBs(amountUsdToPay * data.rate.euroVes)}
                      </div>
                    </div>
                  </div>
                </div>

                {data.installationOrder && (
                  <div className="bg-white border border-slate-200 rounded-lg p-5 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">
                        Orden técnica {data.installationOrder.orderCode}
                      </span>
                      <span className="text-slate-300 mx-2">·</span>
                      <span className="text-slate-600">{data.installationOrder.estado}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Programada: {data.installationOrder.scheduledDate}
                      {data.installationOrder.technicianName
                        ? ` · Técnico: ${data.installationOrder.technicianName}`
                        : ''}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* REPORTAR PAGO BDV */}
            {tab === 'pagar' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Confirmación automática Banco de Venezuela (Demo)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Ingresa los datos de tu Pago Móvil o transferencia. Para simular un rechazo usa una referencia terminada en <span className="font-mono">000</span>.
                  </p>

                  <form onSubmit={handlePaySubmit} className="mt-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Método de pago
                        </label>
                        <select
                          value={metodo}
                          onChange={(e) => setMetodo(e.target.value as 'pago_movil_bdv' | 'transferencia_bdv')}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="pago_movil_bdv">Pago Móvil BDV</option>
                          <option value="transferencia_bdv">Transferencia BDV</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Banco origen
                        </label>
                        <select
                          value={bancoOrigen}
                          onChange={(e) => setBancoOrigen(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {VENEZUELAN_BANKS.map((b) => (
                            <option key={b.code} value={b.code}>
                              {b.code} — {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Número de referencia (6–12 dígitos)
                        </label>
                        <input
                          type="text"
                          required
                          value={referencia}
                          onChange={(e) => setReferencia(e.target.value.replace(/\D/g, ''))}
                          placeholder="Ej: 49281736"
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Teléfono emisor
                        </label>
                        <input
                          type="text"
                          required
                          value={telefonoOrigen}
                          onChange={(e) => setTelefonoOrigen(e.target.value)}
                          placeholder="0414-0000000"
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Tasa aplicada
                        </label>
                        <select
                          value={tasaTipo}
                          onChange={(e) => setTasaTipo(e.target.value as 'BCV' | 'BINANCE' | 'EURO')}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="BCV">BCV (Bs. {fmtNumber(data.rate.bcvUsd)})</option>
                          <option value="BINANCE">Binance USDT (Bs. {fmtNumber(data.rate.binanceUsdt)})</option>
                          <option value="EURO">Euro (Bs. {fmtNumber(data.rate.euroVes)})</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Fecha del pago
                        </label>
                        <input
                          type="date"
                          required
                          value={fechaPago}
                          onChange={(e) => setFechaPago(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-500">Monto exacto a verificar</div>
                        <div className="font-mono text-lg font-semibold tabular-nums text-slate-900">
                          {fmtBs(montoBsCalculado)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Equivalente USD</div>
                        <div className="font-mono text-base font-medium tabular-nums text-slate-700">
                          {fmtUsd(amountUsdToPay)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={payLoading}
                      className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      {payLoading ? 'Consultando API Banco de Venezuela...' : 'Confirmar pago automáticamente'}
                    </button>
                  </form>

                  {payResult && (
                    <div
                      className={`mt-5 p-4 rounded-lg border text-sm ${
                        payResult.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      <div className="font-medium flex items-center gap-2">
                        {payResult.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        <span>{payResult.message}</span>
                      </div>
                      {payResult.payload && (
                        <pre className="mt-3 p-3 rounded bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
                          {JSON.stringify(payResult.payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 h-fit space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Datos bancarios FIBRACLIENT (Demo)
                  </h3>
                  <div className="space-y-2.5 text-sm border-t border-slate-100 pt-3">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Banco</span>
                      <span className="font-medium text-slate-900">0102 — Banco de Venezuela</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">RIF</span>
                      <span className="font-mono text-slate-900">J-50129482-1</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Teléfono Pago Móvil</span>
                      <span className="font-mono text-slate-900">0412-5551000</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Cuenta corriente</span>
                      <span className="font-mono text-xs text-slate-900">0102-0123-45-0001234567</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
                    Una vez verificada la referencia por la API del Banco de Venezuela, tu servicio se reactiva al instante y conservas tu mismo día de pago mensual.
                  </p>
                </div>
              </div>
            )}

            {/* HISTORIAL */}
            {tab === 'historial' && (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-slate-400" />
                    <span>Historial de pagos confirmados</span>
                  </h2>
                  <span className="text-xs font-mono text-slate-500">
                    {data.payments.length} registros
                  </span>
                </div>
                {data.payments.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    Aún no registras pagos confirmados.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="text-left px-5 py-3 font-medium">Fecha</th>
                          <th className="text-left px-5 py-3 font-medium">Referencia</th>
                          <th className="text-left px-5 py-3 font-medium">ID BDV</th>
                          <th className="text-left px-5 py-3 font-medium">Tasa</th>
                          <th className="text-right px-5 py-3 font-medium">Monto Bs</th>
                          <th className="text-right px-5 py-3 font-medium">USD</th>
                          <th className="text-left px-5 py-3 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.payments.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3 font-mono text-xs">{p.paidAt}</td>
                            <td className="px-5 py-3 font-mono text-xs font-medium">{p.reference}</td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-500">
                              {p.bdvTransactionId}
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-600">{p.rateType}</td>
                            <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">
                              {fmtBs(p.amountBs)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono tabular-nums font-medium">
                              {fmtUsd(p.amountUsd)}
                            </td>
                            <td className="px-5 py-3 text-xs font-semibold text-emerald-700">
                              Confirmado
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* CAMBIAR CONTRASEÑA */}
            {tab === 'clave' && (
              <div className="max-w-lg bg-white border border-slate-200 rounded-lg p-6">
                <div className="flex items-center gap-2 mb-1">
                  <KeyRound className="w-4 h-4 text-slate-500" />
                  <h2 className="text-lg font-semibold text-slate-900">Cambiar contraseña</h2>
                </div>
                <p className="text-xs text-slate-500 mb-5">
                  Tu usuario siempre será tu cédula ({data.profile.cedula}). Actualiza tu contraseña temporal por una personal.
                </p>

                <form onSubmit={handleChangePassword} className="space-y-4">
                  {passMsg && (
                    <div
                      className={`p-3 rounded-lg text-sm border ${
                        passMsg.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {passMsg.text}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contraseña actual
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nueva contraseña (mínimo 6 caracteres)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirmar nueva contraseña
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={passLoading}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg"
                  >
                    {passLoading ? 'Actualizando...' : 'Guardar nueva contraseña'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
