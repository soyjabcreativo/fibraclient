import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ExchangeRate, FinancialTransaction } from '../types.ts';
import { fmtBs, fmtUsd } from '../lib/api.ts';
import { formatCutoffDay, formatCutoffDayShort } from '../lib/cutoff.ts';

export interface ExportClientRow {
  nombre: string;
  apellido: string;
  cedula: string;
  email: string;
  direccion: string;
  telefono: string;
  planName: string | null;
  priceUsd: number | null;
  fechaInstalacion: string;
  fechaCorte: string;
  estado: string;
  saldoUsd: number;
  ultimoPago: string | null;
}

export function exportTransactionsToXls(
  rows: FinancialTransaction[],
  rate: ExchangeRate,
): void {
  const sheetData = rows.map((r) => ({
    Fecha: r.date,
    Tipo: r.type === 'ingreso' ? 'INGRESO' : 'EGRESO',
    Categoria: r.category,
    Descripcion: r.description,
    Referencia: r.reference || '-',
    'Monto USD': Number(r.amountUsd.toFixed(2)),
    'Monto Bs (BCV)': Number(r.amountBs.toFixed(2)),
  }));

  const ingresos = rows
    .filter((r) => r.type === 'ingreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);
  const egresos = rows
    .filter((r) => r.type === 'egreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);

  const summarySheet = [
    { Concepto: 'Total Ingresos USD', Valor: Number(ingresos.toFixed(2)) },
    { Concepto: 'Total Egresos USD', Valor: Number(egresos.toFixed(2)) },
    { Concepto: 'Utilidad Neta USD', Valor: Number((ingresos - egresos).toFixed(2)) },
    { Concepto: 'Tasa BCV', Valor: rate.bcvUsd },
    { Concepto: 'Tasa Binance USDT', Valor: rate.binanceUsdt },
    { Concepto: 'Tasa Euro', Valor: rate.euroVes },
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summarySheet);
  const wsMovs = XLSX.utils.json_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');
  XLSX.utils.book_append_sheet(wb, wsMovs, 'Movimientos');
  XLSX.writeFile(wb, `FIBRACLIENT_Finanzas_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportTransactionsToPdf(
  rows: FinancialTransaction[],
  rate: ExchangeRate,
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const ingresos = rows
    .filter((r) => r.type === 'ingreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);
  const egresos = rows
    .filter((r) => r.type === 'egreso')
    .reduce((acc, r) => acc + r.amountUsd, 0);
  const utilidad = ingresos - egresos;

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('FIBRACLIENT — Reporte de Ingresos y Egresos', 40, 44);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generado: ${new Date().toLocaleDateString('es-VE')}   ·   BCV: Bs. ${rate.bcvUsd}   ·   Binance: Bs. ${rate.binanceUsdt}   ·   Euro: Bs. ${rate.euroVes}`,
    40,
    62,
  );

  doc.setFontSize(11);
  doc.setTextColor(22, 163, 74);
  doc.text(`Ingresos: ${fmtUsd(ingresos)}`, 40, 86);
  doc.setTextColor(220, 38, 38);
  doc.text(`Egresos: ${fmtUsd(egresos)}`, 210, 86);
  doc.setTextColor(15, 23, 42);
  doc.text(`Balance Neto: ${fmtUsd(utilidad)} (${fmtBs(utilidad * rate.bcvUsd)})`, 380, 86);

  autoTable(doc, {
    startY: 102,
    head: [['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Ref.', 'Monto USD', 'Monto Bs']],
    body: rows.map((r) => [
      r.date,
      r.type === 'ingreso' ? 'Ingreso' : 'Egreso',
      r.category,
      r.description,
      r.reference || '-',
      fmtUsd(r.amountUsd),
      fmtBs(r.amountBs),
    ]),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
  });

  doc.save(`FIBRACLIENT_Finanzas_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportClientsToXls(rows: ExportClientRow[]): void {
  const sheetData = rows.map((c) => ({
    NOMBRE: c.nombre,
    APELLIDO: c.apellido,
    CEDULA: c.cedula,
    CORREO: c.email,
    DIRECCION: c.direccion,
    TELEFONO: c.telefono,
    'PLAN ADQUIRIDO': c.planName || '',
    'PRECIO USD': c.priceUsd ?? '',
    'FECHA DE INSTALACION': c.fechaInstalacion,
    'DIA DE CORTE': formatCutoffDay(c.fechaCorte),
    ESTADO: c.estado,
    'SALDO USD': c.saldoUsd,
    'ULTIMO PAGO': c.ultimoPago || '-',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Clientes');
  XLSX.writeFile(wb, `FIBRACLIENT_Clientes_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportClientsToPdf(rows: ExportClientRow[]): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`FIBRACLIENT — Padrón de Clientes (${rows.length})`, 40, 40);

  autoTable(doc, {
    startY: 56,
    head: [['Cédula', 'Cliente', 'Teléfono', 'Dirección', 'Plan', 'Instalación', 'Corte', 'Estado']],
    body: rows.map((c) => [
      c.cedula,
      `${c.nombre} ${c.apellido}`,
      c.telefono,
      c.direccion,
      c.planName || '',
      c.fechaInstalacion,
      formatCutoffDayShort(c.fechaCorte),
      c.estado.toUpperCase(),
    ]),
    styles: { fontSize: 7.5, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  doc.save(`FIBRACLIENT_Clientes_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadClientCsvTemplate(): void {
  const headers = [
    'NOMBRE',
    'APELLIDO',
    'CEDULA',
    'EMAIL',
    'DIRECCION',
    'TELEFONO',
    'PLAN ADQUIRIDO',
    'FECHA DE INSTALACION',
    'DIA DE CORTE',
  ];
  const sampleRows = [
    [
      'Juan',
      'Ramírez',
      'V-21560980',
      'juan.ramirez@correo.com',
      'Av. Bolívar Urb. Centro Casa 14',
      '0414-5559988',
      'Fibra Familia 100 Mbps',
      '2026-12-28',
      '14',
    ],
    [
      'Luisa',
      'Mendoza',
      'V-24812031',
      'luisa.mendoza@correo.com',
      'Sector La Paz Calle 8 Edif. Sol',
      '0424-6661122',
      'Fibra Pro 200 Mbps',
      '2026-12-28',
      '28',
    ],
  ];
  const csv = [headers.join(','), ...sampleRows.map((r) => r.map((v) => `"${v}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plantilla_clientes_fibraclient.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export async function parseSpreadsheetFile(file: File): Promise<Array<Record<string, unknown>>> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const worksheet = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
}
