import type {
  InstallationOrder,
  PaymentRecord,
  SessionUser,
} from '../types.ts';
import {
  getNextCutoffDate,
  getNextCutoffLabel,
  normalizeCutoffValue,
} from './cutoff.ts';
import { getLatestRates } from './firestore-service.ts';

const DEMO_STATE_KEY = 'fibraclient_demo_portal_state_v1';

export const DEMO_TECH_USER = {
  username: 'tecnico1',
  password: 'Tecnico2026!',
  userId: 202,
  fullName: 'Carlos Martínez',
  email: 'tecnico1@fibraclient.com.ve',
};

export const DEMO_CLIENT_USER = {
  cedula: 'V-19452310',
  defaultPassword: 'FibraDemo26',
  userId: 301,
  nombre: 'María',
  apellido: 'González',
  email: 'maria.gonzalez@gmail.com',
  direccion: 'Tucupita · San José · Av. Casacoima, casa 14',
  telefono: '0414-8911023',
  planName: 'Fibra Familia 200',
  planSpeedMbps: 200,
  planPriceUsd: 35,
  planDescription: 'Alta estabilidad para varios equipos, teletrabajo y TV 4K.',
  fechaInstalacion: '2026-04-14',
  fechaCorte: '14',
};

interface DemoClientProfile {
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
}

interface DemoState {
  clientPassword: string;
  profile: DemoClientProfile;
  payments: PaymentRecord[];
  orders: InstallationOrder[];
}

function defaultDemoState(): DemoState {
  return {
    clientPassword: DEMO_CLIENT_USER.defaultPassword,
    profile: {
      id: DEMO_CLIENT_USER.userId,
      nombre: DEMO_CLIENT_USER.nombre,
      apellido: DEMO_CLIENT_USER.apellido,
      cedula: DEMO_CLIENT_USER.cedula,
      email: DEMO_CLIENT_USER.email,
      direccion: DEMO_CLIENT_USER.direccion,
      telefono: DEMO_CLIENT_USER.telefono,
      fechaInstalacion: DEMO_CLIENT_USER.fechaInstalacion,
      fechaCorte: DEMO_CLIENT_USER.fechaCorte,
      estado: 'mora',
      mustChangePassword: true,
      saldoUsd: 35,
      ultimoPago: '2026-11-14',
      planName: DEMO_CLIENT_USER.planName,
      planSpeedMbps: DEMO_CLIENT_USER.planSpeedMbps,
      planPriceUsd: DEMO_CLIENT_USER.planPriceUsd,
      planDescription: DEMO_CLIENT_USER.planDescription,
    },
    payments: [
      {
        id: 501,
        clientId: DEMO_CLIENT_USER.userId,
        cedula: DEMO_CLIENT_USER.cedula,
        clientName: `${DEMO_CLIENT_USER.nombre} ${DEMO_CLIENT_USER.apellido}`,
        planName: DEMO_CLIENT_USER.planName,
        amountUsd: 35,
        amountBs: 33251.75,
        exchangeRateUsed: 950.05,
        rateType: 'BCV',
        method: 'pago_movil_bdv',
        reference: '84920144',
        bankOrigin: '0102',
        phoneOrigin: '04148911023',
        bdvStatus: 'confirmado',
        bdvResponseCode: '00',
        bdvTransactionId: 'BDV-20261114-84920144',
        paidAt: '2026-11-14',
        createdAt: '2026-11-14T14:20:00.000Z',
      },
      {
        id: 500,
        clientId: DEMO_CLIENT_USER.userId,
        cedula: DEMO_CLIENT_USER.cedula,
        clientName: `${DEMO_CLIENT_USER.nombre} ${DEMO_CLIENT_USER.apellido}`,
        planName: DEMO_CLIENT_USER.planName,
        amountUsd: 35,
        amountBs: 31850.0,
        exchangeRateUsed: 910.0,
        rateType: 'BCV',
        method: 'transferencia_bdv',
        reference: '71230098',
        bankOrigin: '0134',
        phoneOrigin: '04148911023',
        bdvStatus: 'confirmado',
        bdvResponseCode: '00',
        bdvTransactionId: 'BDV-20261014-71230098',
        paidAt: '2026-10-14',
        createdAt: '2026-10-14T10:05:00.000Z',
      },
    ],
    orders: [
      {
        id: 401,
        orderCode: 'INS-2026-1001',
        clientId: 309,
        clientName: 'Sofía Rivas',
        cedula: 'V-25901234',
        telefono: '0414-7765123',
        direccion: 'Tucupita · Virgen del Valle · Av. Orinoco, casa 8',
        planName: 'Fibra Familia 200',
        scheduledDate: new Date().toISOString().slice(0, 10),
        estado: 'disponible',
        technicianId: null,
        technicianName: null,
        notes: 'Confirmar acceso al techo para tender la acometida.',
        ontSerial: '',
        signalDbm: '',
        createdAt: new Date().toISOString(),
        completedAt: null,
      },
      {
        id: 402,
        orderCode: 'INS-2026-1002',
        clientId: 311,
        clientName: 'Valeria Suárez',
        cedula: 'V-26123987',
        telefono: '0424-7712345',
        direccion: 'Tucupita · José Vidal Marcano · Carrera 3',
        planName: 'Fibra Ultra 500',
        scheduledDate: new Date().toISOString().slice(0, 10),
        estado: 'asignada',
        technicianId: DEMO_TECH_USER.userId,
        technicianName: DEMO_TECH_USER.fullName,
        notes: 'Cliente requiere router dual band en la sala principal.',
        ontSerial: '',
        signalDbm: '',
        createdAt: new Date().toISOString(),
        completedAt: null,
      },
      {
        id: 403,
        orderCode: 'INS-2026-1003',
        clientId: DEMO_CLIENT_USER.userId,
        clientName: `${DEMO_CLIENT_USER.nombre} ${DEMO_CLIENT_USER.apellido}`,
        cedula: DEMO_CLIENT_USER.cedula,
        telefono: DEMO_CLIENT_USER.telefono,
        direccion: DEMO_CLIENT_USER.direccion,
        planName: DEMO_CLIENT_USER.planName,
        scheduledDate: DEMO_CLIENT_USER.fechaInstalacion,
        estado: 'completada',
        technicianId: DEMO_TECH_USER.userId,
        technicianName: DEMO_TECH_USER.fullName,
        notes: 'Instalación óptima sin novedades.',
        ontSerial: 'HWTC4920A1',
        signalDbm: '-18.4 dBm',
        createdAt: '2026-04-14T11:00:00.000Z',
        completedAt: '2026-04-14T15:30:00.000Z',
      },
    ],
  };
}

function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STATE_KEY);
    if (raw) {
      return JSON.parse(raw) as DemoState;
    }
  } catch {
    // fallback to default
  }
  const initial = defaultDemoState();
  saveDemoState(initial);
  return initial;
}

function saveDemoState(state: DemoState): void {
  try {
    localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function normalizeCedulaInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (/^[VEJG]-?\d+$/.test(cleaned)) {
    return `${cleaned[0]}-${cleaned.slice(1).replace(/^-/, '').replace(/\D/g, '')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  return digits ? `V-${digits}` : cleaned;
}

export function loginDemoPortal(
  portal: 'tecnico' | 'cliente',
  identifier: string,
  password: string,
): { token: string; user: SessionUser } {
  const state = loadDemoState();

  if (portal === 'tecnico') {
    if (
      identifier.trim().toLowerCase() !== DEMO_TECH_USER.username ||
      password !== DEMO_TECH_USER.password
    ) {
      throw Object.assign(
        new Error(`Credenciales demo de técnico inválidas. Usa ${DEMO_TECH_USER.username} / ${DEMO_TECH_USER.password}.`),
        { status: 401 },
      );
    }
    const user: SessionUser = {
      role: 'tecnico',
      userId: DEMO_TECH_USER.userId,
      identifier: DEMO_TECH_USER.username,
      fullName: DEMO_TECH_USER.fullName,
      email: DEMO_TECH_USER.email,
      mustChangePassword: false,
      authProvider: 'credentials',
    };
    return { token: `demo-tecnico-${Date.now()}`, user };
  }

  const normalized = normalizeCedulaInput(identifier);
  if (normalized !== DEMO_CLIENT_USER.cedula || password !== state.clientPassword) {
    throw Object.assign(
      new Error(`Credenciales demo de cliente inválidas. Usa ${DEMO_CLIENT_USER.cedula} / ${state.clientPassword}.`),
      { status: 401 },
    );
  }
  const user: SessionUser = {
    role: 'cliente',
    userId: DEMO_CLIENT_USER.userId,
    identifier: DEMO_CLIENT_USER.cedula,
    fullName: `${DEMO_CLIENT_USER.nombre} ${DEMO_CLIENT_USER.apellido}`,
    email: DEMO_CLIENT_USER.email,
    mustChangePassword: state.profile.mustChangePassword,
    authProvider: 'credentials',
  };
  return { token: `demo-cliente-${Date.now()}`, user };
}

export function demoListOrders(): { orders: InstallationOrder[] } {
  const state = loadDemoState();
  return { orders: state.orders };
}

export function demoUpdateOrder(
  id: number,
  body: {
    action: 'claim' | 'start' | 'complete' | 'cancel' | 'update';
    notes?: string;
    ontSerial?: string;
    signalDbm?: string;
  },
): { order: InstallationOrder } {
  const state = loadDemoState();
  const order = state.orders.find((o) => o.id === id);
  if (!order) {
    throw Object.assign(new Error('Orden no encontrada.'), { status: 404 });
  }
  if (body.notes !== undefined) order.notes = body.notes;
  if (body.ontSerial !== undefined) order.ontSerial = body.ontSerial;
  if (body.signalDbm !== undefined) order.signalDbm = body.signalDbm;

  if (body.action === 'claim') {
    order.estado = 'asignada';
    order.technicianId = DEMO_TECH_USER.userId;
    order.technicianName = DEMO_TECH_USER.fullName;
  } else if (body.action === 'start') {
    order.estado = 'en_progreso';
    order.technicianId = DEMO_TECH_USER.userId;
    order.technicianName = DEMO_TECH_USER.fullName;
  } else if (body.action === 'complete') {
    order.estado = 'completada';
    order.completedAt = new Date().toISOString();
    order.technicianId = DEMO_TECH_USER.userId;
    order.technicianName = DEMO_TECH_USER.fullName;
  } else if (body.action === 'cancel') {
    order.estado = 'cancelada';
  }

  saveDemoState(state);
  return { order };
}

export async function demoGetClientProfile() {
  const state = loadDemoState();
  const rate = await getLatestRates(true);
  const installationOrder =
    state.orders.find((o) => o.clientId === DEMO_CLIENT_USER.userId) ?? null;
  return {
    profile: state.profile,
    rate,
    payments: state.payments,
    installationOrder,
  };
}

export async function demoVerifyBdvPayment(input: {
  cedula: string;
  referencia: string;
  bancoOrigen: string;
  telefonoOrigen: string;
  metodo: 'pago_movil_bdv' | 'transferencia_bdv';
  tasaTipo?: 'BCV' | 'BINANCE' | 'EURO';
  montoBs: number;
  fechaPago: string;
}) {
  const state = loadDemoState();
  const referencia = input.referencia.trim();
  if (!/^\d{6,12}$/.test(referencia)) {
    throw Object.assign(new Error('La referencia BDV debe tener entre 6 y 12 dígitos.'), {
      status: 400,
    });
  }
  const dup = state.payments.find((p) => p.reference === referencia);
  if (dup) {
    throw Object.assign(
      new Error(`La referencia ${referencia} ya fue conciliada anteriormente (${dup.bdvTransactionId}).`),
      {
        status: 409,
        payload: {
          bdvPayload: {
            code: '94',
            status: 'DUPLICADO',
            reference: referencia,
            message: 'Operación ya procesada por Banco de Venezuela.',
          },
        },
      },
    );
  }

  await new Promise((resolve) => setTimeout(resolve, 450));

  if (referencia.endsWith('000')) {
    throw Object.assign(
      new Error('Banco de Venezuela rechazó la conciliación: referencia no encontrada.'),
      {
        status: 422,
        payload: {
          bdvPayload: {
            code: '05',
            status: 'NO_ENCONTRADO',
            reference: referencia,
            bankOrigin: input.bancoOrigen,
            amountBs: input.montoBs,
            checkedAt: new Date().toISOString(),
          },
        },
      },
    );
  }

  const rates = await getLatestRates(false);
  const tasaTipo = input.tasaTipo ?? 'BCV';
  const rateUsed =
    tasaTipo === 'BINANCE' ? rates.binanceUsdt : tasaTipo === 'EURO' ? rates.euroVes : rates.bcvUsd;
  const amountUsd = Number((input.montoBs / rateUsed).toFixed(2));
  const amountBs = Number(input.montoBs.toFixed(2));
  const txId = `BDV-${input.fechaPago.replace(/-/g, '')}-${referencia}`;

  const payment: PaymentRecord = {
    id: Date.now(),
    clientId: state.profile.id,
    cedula: state.profile.cedula,
    clientName: `${state.profile.nombre} ${state.profile.apellido}`,
    planName: state.profile.planName ?? 'Plan Fibra',
    amountUsd,
    amountBs,
    exchangeRateUsed: rateUsed,
    rateType: tasaTipo,
    method: input.metodo,
    reference: referencia,
    bankOrigin: input.bancoOrigen,
    phoneOrigin: input.telefonoOrigen,
    bdvStatus: 'confirmado',
    bdvResponseCode: '00',
    bdvTransactionId: txId,
    paidAt: input.fechaPago,
    createdAt: new Date().toISOString(),
  };

  state.payments.unshift(payment);
  const recurringCutoffDay = normalizeCutoffValue(state.profile.fechaCorte) || '14';
  const nextCutoffDate = getNextCutoffDate(recurringCutoffDay, input.fechaPago, true) || recurringCutoffDay;
  const nextCutoffLabel = getNextCutoffLabel(recurringCutoffDay, input.fechaPago, true);

  state.profile.estado = 'activo';
  state.profile.ultimoPago = input.fechaPago;
  state.profile.saldoUsd = Math.max(0, Number((state.profile.saldoUsd - amountUsd).toFixed(2)));
  saveDemoState(state);

  return {
    payment,
    cutoffDay: recurringCutoffDay,
    newFechaCorte: nextCutoffDate,
    nextCutoffLabel,
    bdvPayload: {
      code: '00',
      status: 'CONCILIADO',
      transactionId: txId,
      reference: referencia,
      amountBs,
      amountUsd,
      rateType: tasaTipo,
      rateUsed,
      bankOrigin: input.bancoOrigen,
      message: 'Pago confirmado automáticamente por API Banco de Venezuela (Demo).',
      checkedAt: new Date().toISOString(),
    },
  };
}

export function demoChangePassword(currentPassword: string, newPassword: string) {
  const state = loadDemoState();
  if (currentPassword !== state.clientPassword) {
    throw Object.assign(new Error('La contraseña actual es incorrecta.'), { status: 401 });
  }
  if (newPassword.length < 6) {
    throw Object.assign(new Error('La nueva contraseña debe tener al menos 6 caracteres.'), {
      status: 400,
    });
  }
  state.clientPassword = newPassword;
  state.profile.mustChangePassword = false;
  saveDemoState(state);
  return { ok: true, message: 'Contraseña demo actualizada exitosamente.' };
}
