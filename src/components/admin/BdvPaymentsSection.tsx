import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { apiRequest, fmtBs, fmtNumber, fmtUsd } from '../../lib/api.ts';
import { formatCutoffDay } from '../../lib/cutoff.ts';
import { VENEZUELAN_BANKS, type ExchangeRate, type PaymentRecord } from '../../types.ts';

interface BdvPaymentsSectionProps {
  rate: ExchangeRate;
  onDataChanged: () => void;
}

export function BdvPaymentsSection({ rate, onDataChanged }: BdvPaymentsSectionProps) {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);

  // BDV Simulator Form
  const [cedula, setCedula] = useState('V-19452310');
  const [referencia, setReferencia] = useState('');
  const [bancoOrigen, setBancoOrigen] = useState('0102');
  const [telefonoOrigen, setTelefonoOrigen] = useState('0414-5829104');
  const [metodo, setMetodo] = useState<'pago_movil_bdv' | 'transferencia_bdv'>('pago_movil_bdv');
  const [tasaTipo, setTasaTipo] = useState<'BCV' | 'BINANCE' | 'EURO'>('BCV');
  const [montoUsdRef, setMontoUsdRef] = useState('28');
  const [fechaPago, setFechaPago] = useState(() => new Date().toISOString().slice(0, 10));
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
    payload?: Record<string, unknown>;
  } | null>(null);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ payments: PaymentRecord[] }>('/api/payments');
      setPayments(res.payments);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const activeRate =
    tasaTipo === 'BINANCE' ? rate.binanceUsdt : tasaTipo === 'EURO' ? rate.euroVes : rate.bcvUsd;
  const montoBs = Number(((Number(montoUsdRef) || 0) * activeRate).toFixed(2));

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setResult(null);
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
          cedula: cedula.trim(),
          referencia: referencia.trim(),
          bancoOrigen,
          telefonoOrigen: telefonoOrigen.trim(),
          metodo,
          tasaTipo,
          montoBs,
          fechaPago,
        }),
      });
      setResult({
        ok: true,
        message: `Confirmado automáticamente. Día de pago mensual: ${formatCutoffDay(res.cutoffDay || res.newFechaCorte)}${res.nextCutoffLabel ? ` (próximo: ${res.nextCutoffLabel})` : ''}. Ingreso registrado en Finanzas.`,
        payload: res.bdvPayload,
      });
      setReferencia('');
      await loadPayments();
      onDataChanged();
    } catch (err: unknown) {
      const custom = err as Error & { payload?: { bdvPayload?: Record<string, unknown> } };
      setResult({
        ok: false,
        message: custom.message || 'Pago rechazado por el simulador BDV.',
        payload: custom.payload?.bdvPayload,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Conciliación automática Banco de Venezuela (Demo)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Simulador de la API oficial BDV listo para conectar tus credenciales cuando te sean aprobadas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPayments()}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Interactive Demo API Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleVerify}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Probar verificación de pago BDV
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cédula del cliente
              </label>
              <input
                required
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Referencia (terminada en 000 simula rechazo)
              </label>
              <input
                required
                value={referencia}
                onChange={(e) => setReferencia(e.target.value.replace(/\D/g, ''))}
                placeholder="Ej: 74920183"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Método</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Banco origen</label>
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono origen</label>
              <input
                required
                value={telefonoOrigen}
                onChange={(e) => setTelefonoOrigen(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tasa aplicada</label>
              <select
                value={tasaTipo}
                onChange={(e) => setTasaTipo(e.target.value as 'BCV' | 'BINANCE' | 'EURO')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BCV">BCV ({fmtNumber(rate.bcvUsd)})</option>
                <option value="BINANCE">Binance ({fmtNumber(rate.binanceUsdt)})</option>
                <option value="EURO">Euro ({fmtNumber(rate.euroVes)})</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monto USD</label>
              <input
                type="number"
                step="0.01"
                required
                value={montoUsdRef}
                onChange={(e) => setMontoUsdRef(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="text-xs text-slate-600">
              Total a validar en BDV:{' '}
              <span className="font-mono font-semibold text-slate-900">{fmtBs(montoBs)}</span>
              <span className="mx-2 text-slate-300">·</span>
              <input
                type="date"
                value={fechaPago}
                onChange={(e) => setFechaPago(e.target.value)}
                className="font-mono text-xs border border-slate-200 rounded px-2 py-0.5"
              />
            </div>
            <button
              type="submit"
              disabled={verifying}
              className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg whitespace-nowrap"
            >
              {verifying ? 'Verificando en BDV...' : 'Conciliar pago BDV'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 bg-slate-900 text-slate-100 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-mono text-slate-400 mb-2">
              Respuesta API Banco de Venezuela (Demo)
            </div>
            {result ? (
              <div className="space-y-3">
                <div
                  className={`text-xs font-medium flex items-start gap-2 ${
                    result.ok ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {result.ok && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{result.message}</span>
                </div>
                <pre className="p-3 rounded bg-slate-950/70 text-[11px] font-mono overflow-x-auto leading-relaxed text-slate-200">
                  {JSON.stringify(result.payload, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="p-4 rounded bg-slate-950/50 text-xs font-mono text-slate-400 leading-relaxed">
                Esperando solicitud de verificación...
                <br />
                <br />
                • Referencia normal (ej. 74920183) → Código 00 (CONCILIADO)
                <br />
                • Referencia terminada en 000 → Código 05 (NO_ENCONTRADO)
                <br />
                • Referencia repetida → Código 94 (DUPLICADO)
              </div>
            )}
          </div>
          <div className="pt-4 mt-4 border-t border-slate-800 text-[11px] text-slate-400">
            Al recibir tu API Key real de BDV, solo se reemplaza el endpoint simulado en /api/bdv/verify.
          </div>
        </div>
      </div>

      {/* Confirmed Payments Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Pagos conciliados</h3>
          <span className="text-xs font-mono text-slate-500">{payments.length} registros</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Fecha</th>
                <th className="text-left px-4 py-3 font-medium">Referencia</th>
                <th className="text-left px-4 py-3 font-medium">Cliente</th>
                <th className="text-left px-4 py-3 font-medium">Cédula</th>
                <th className="text-left px-4 py-3 font-medium">Banco</th>
                <th className="text-left px-4 py-3 font-medium">Tasa</th>
                <th className="text-right px-4 py-3 font-medium">Bs</th>
                <th className="text-right px-4 py-3 font-medium">USD</th>
                <th className="text-left px-4 py-3 font-medium">Estado BDV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                    Cargando pagos...
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{p.paidAt}</td>
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {p.reference}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-800 whitespace-nowrap">
                      {p.clientName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {p.cedula}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{p.bankOrigin}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{p.rateType}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      {fmtBs(p.amountBs)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs font-medium text-emerald-700 whitespace-nowrap">
                      {fmtUsd(p.amountUsd)}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                      00 · Confirmado
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
