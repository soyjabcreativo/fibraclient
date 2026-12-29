export type PortalRole = 'admin' | 'tecnico' | 'cliente';

export interface SessionUser {
  role: PortalRole;
  userId: number;
  identifier: string;
  fullName: string;
  email: string;
  mustChangePassword?: boolean;
  authProvider?: 'credentials' | 'firebase';
}

export interface ExchangeRate {
  id: number;
  bcvUsd: number;
  binanceUsdt: number;
  euroVes: number;
  source: string;
  updatedBy: string;
  updatedAt: string;
}

export interface InternetPlan {
  id: number;
  name: string;
  speedMbps: number;
  priceUsd: number;
  description: string;
  active: boolean;
}

export interface ClientRecord {
  id: number;
  nombre: string;
  apellido: string;
  cedula: string;
  email: string;
  direccion: string;
  telefono: string;
  planId: number | null;
  planName: string | null;
  planPriceUsd: number | null;
  planSpeedMbps?: number | null;
  fechaInstalacion: string;
  fechaCorte: string;
  estado: 'activo' | 'mora' | 'suspendido' | 'por_instalar';
  mustChangePassword: boolean;
  tempPasswordPreview?: string | null;
  saldoUsd: number;
  ultimoPago: string | null;
}

export interface InstallationOrder {
  id: number;
  orderCode: string;
  clientId: number | null;
  clientName: string;
  cedula: string;
  telefono: string;
  direccion: string;
  planName: string;
  scheduledDate: string;
  estado: 'disponible' | 'asignada' | 'en_progreso' | 'completada' | 'cancelada';
  technicianId: number | null;
  technicianName: string | null;
  notes: string;
  ontSerial: string;
  signalDbm: string;
  createdAt: string;
  completedAt: string | null;
}

export interface PaymentRecord {
  id: number;
  clientId: number;
  cedula: string;
  clientName: string;
  planName: string;
  amountUsd: number;
  amountBs: number;
  exchangeRateUsed: number;
  rateType: 'BCV' | 'BINANCE' | 'EURO';
  method: string;
  reference: string;
  bankOrigin: string;
  phoneOrigin: string;
  bdvStatus: string;
  bdvResponseCode: string;
  bdvTransactionId: string;
  paidAt: string;
  createdAt: string;
}

export interface FinancialTransaction {
  id: number;
  type: 'ingreso' | 'egreso';
  category: string;
  description: string;
  amountUsd: number;
  amountBs: number;
  reference: string;
  date: string;
  paymentId: number | null;
}

export interface StaffMember {
  id: number;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'admin' | 'tecnico';
  active: boolean;
}

export interface EmailLogEntry {
  id: number;
  clientId: number | null;
  toEmail: string;
  cedula: string;
  subject: string;
  bodyPreview: string;
  status: string;
  sentAt: string;
}

export interface DashboardSummary {
  rate: ExchangeRate;
  kpis: {
    totalClients: number;
    activeClients: number;
    moraClients: number;
    suspendedClients: number;
    pendingInstallClients: number;
    pendingOrders: number;
    totalIngresos: number;
    totalEgresos: number;
    netProfit: number;
    mesActualIngresos: number;
    mesActualEgresos: number;
  };
  monthlySeries: Array<{ month: string; label: string; ingresos: number; egresos: number }>;
  planDistribution: Array<{ name: string; fullName: string; clients: number; priceUsd: number }>;
  statusBreakdown: Array<{ name: string; value: number; color: string }>;
  recentPayments: PaymentRecord[];
}

export const VENEZUELAN_BANKS = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0105', name: 'Banco Mercantil' },
  { code: '0108', name: 'BBVA Provincial' },
  { code: '0134', name: 'Banesco' },
  { code: '0172', name: 'Bancamiga' },
  { code: '0191', name: 'BNC Banco Nacional de Crédito' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0115', name: 'Banco Exterior' },
];
