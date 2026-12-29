import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from './firebase.ts';
import {
  getNextCutoffDate,
  getNextCutoffLabel,
  normalizeCutoffValue,
  parseCutoffDay,
} from './cutoff.ts';
import type {
  ClientRecord,
  DashboardSummary,
  EmailLogEntry,
  ExchangeRate,
  FinancialTransaction,
  InstallationOrder,
  InternetPlan,
  PaymentRecord,
  SessionUser,
  StaffMember,
} from '../types.ts';

const DEFAULT_BCV_RATE = 950.05;
const DEFAULT_BINANCE_RATE = 1095.62;
const DEFAULT_EURO_RATE = 1013.56;
const AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
let lastLiveAttemptAt = 0;

class HttpLikeError extends Error {
  status: number;
  payload?: unknown;
  constructor(message: string, status = 400, payload?: unknown) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

function normalizeCedula(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^[VEJG]-?\d+$/.test(cleaned)) {
    const letter = cleaned[0];
    const digits = cleaned.slice(1).replace(/^-/, '').replace(/\D/g, '');
    return `${letter}-${digits}`;
  }
  const onlyDigits = cleaned.replace(/\D/g, '');
  return onlyDigits ? `V-${onlyDigits}` : cleaned;
}

function generateDynamicPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = 'FC-';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function toIsoTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function nextNumericId(): number {
  // Safe monotonically increasing positive int derived from ms + small random offset (< 2^53)
  return Date.now() * 10 + Math.floor(Math.random() * 9);
}

function numericHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) || 1;
}

function sanitizeId(raw: string): string {
  const s = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return s || 'doc';
}

function mapRate(data: DocumentData): ExchangeRate {
  return {
    id: Number(data.id ?? 1),
    bcvUsd: Number(data.bcvUsd ?? DEFAULT_BCV_RATE),
    binanceUsdt: Number(data.binanceUsdt ?? DEFAULT_BINANCE_RATE),
    euroVes: Number(data.euroVes ?? DEFAULT_EURO_RATE),
    source: String(data.source ?? 'Referencia actual'),
    updatedBy: String(data.updatedBy ?? 'sistema'),
    updatedAt: toIsoTimestamp(data.updatedAt),
  };
}

function mapPlan(data: DocumentData): InternetPlan {
  return {
    id: Number(data.id),
    name: String(data.name ?? ''),
    speedMbps: Number(data.speedMbps ?? 0),
    priceUsd: Number(data.priceUsd ?? 0),
    description: String(data.description ?? ''),
    active: Boolean(data.active ?? true),
  };
}

function mapStaff(data: DocumentData): StaffMember {
  return {
    id: Number(data.id),
    username: String(data.username ?? ''),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    phone: String(data.phone ?? ''),
    role: data.role === 'admin' ? 'admin' : 'tecnico',
    active: Boolean(data.active ?? true),
  };
}

function mapOrder(data: DocumentData): InstallationOrder {
  return {
    id: Number(data.id),
    orderCode: String(data.orderCode ?? ''),
    clientId: data.clientId === null || data.clientId === undefined ? null : Number(data.clientId),
    clientName: String(data.clientName ?? ''),
    cedula: String(data.cedula ?? ''),
    telefono: String(data.telefono ?? ''),
    direccion: String(data.direccion ?? ''),
    planName: String(data.planName ?? ''),
    scheduledDate: String(data.scheduledDate ?? ''),
    estado: (data.estado as InstallationOrder['estado']) ?? 'disponible',
    technicianId:
      data.technicianId === null || data.technicianId === undefined
        ? null
        : Number(data.technicianId),
    technicianName: data.technicianName ? String(data.technicianName) : null,
    notes: String(data.notes ?? ''),
    ontSerial: String(data.ontSerial ?? ''),
    signalDbm: String(data.signalDbm ?? ''),
    createdAt: toIsoTimestamp(data.createdAt),
    completedAt: data.completedAt ? String(data.completedAt) : null,
  };
}

function mapPayment(data: DocumentData): PaymentRecord {
  return {
    id: Number(data.id),
    clientId: Number(data.clientId),
    cedula: String(data.cedula ?? ''),
    clientName: String(data.clientName ?? ''),
    planName: String(data.planName ?? ''),
    amountUsd: Number(data.amountUsd ?? 0),
    amountBs: Number(data.amountBs ?? 0),
    exchangeRateUsed: Number(data.exchangeRateUsed ?? DEFAULT_BCV_RATE),
    rateType: (data.rateType as PaymentRecord['rateType']) ?? 'BCV',
    method: String(data.method ?? 'pago_movil_bdv'),
    reference: String(data.reference ?? ''),
    bankOrigin: String(data.bankOrigin ?? '0102'),
    phoneOrigin: String(data.phoneOrigin ?? ''),
    bdvStatus: String(data.bdvStatus ?? 'confirmado'),
    bdvResponseCode: String(data.bdvResponseCode ?? '00'),
    bdvTransactionId: String(data.bdvTransactionId ?? ''),
    paidAt: String(data.paidAt ?? ''),
    createdAt: toIsoTimestamp(data.createdAt),
  };
}

function mapTransaction(data: DocumentData): FinancialTransaction {
  return {
    id: Number(data.id),
    type: data.type === 'egreso' ? 'egreso' : 'ingreso',
    category: String(data.category ?? ''),
    description: String(data.description ?? ''),
    amountUsd: Number(data.amountUsd ?? 0),
    amountBs: Number(data.amountBs ?? 0),
    reference: String(data.reference ?? ''),
    date: String(data.date ?? ''),
    paymentId:
      data.paymentId === null || data.paymentId === undefined ? null : Number(data.paymentId),
  };
}

function mapEmail(data: DocumentData): EmailLogEntry {
  return {
    id: Number(data.id),
    clientId: data.clientId === null || data.clientId === undefined ? null : Number(data.clientId),
    toEmail: String(data.toEmail ?? ''),
    cedula: String(data.cedula ?? ''),
    subject: String(data.subject ?? ''),
    bodyPreview: String(data.bodyPreview ?? ''),
    status: String(data.status ?? 'enviado_demo'),
    sentAt: String(data.sentAt ?? toIsoTimestamp(data.createdAt)),
  };
}

function mapClient(data: DocumentData, plansById: Map<number, InternetPlan>): ClientRecord {
  const planId = data.planId === null || data.planId === undefined ? null : Number(data.planId);
  const plan = planId ? plansById.get(planId) : undefined;
  return {
    id: Number(data.id),
    nombre: String(data.nombre ?? ''),
    apellido: String(data.apellido ?? ''),
    cedula: String(data.cedula ?? ''),
    email: String(data.email ?? ''),
    direccion: String(data.direccion ?? ''),
    telefono: String(data.telefono ?? ''),
    planId,
    planName: plan?.name ?? null,
    planPriceUsd: plan?.priceUsd ?? null,
    planSpeedMbps: plan?.speedMbps ?? null,
    fechaInstalacion: String(data.fechaInstalacion ?? ''),
    fechaCorte: String(data.fechaCorte ?? ''),
    estado: (data.estado as ClientRecord['estado']) ?? 'activo',
    mustChangePassword: Boolean(data.mustChangePassword ?? false),
    tempPasswordPreview: data.tempPasswordPreview ? String(data.tempPasswordPreview) : null,
    saldoUsd: Number(data.saldoUsd ?? 0),
    ultimoPago: data.ultimoPago ? String(data.ultimoPago) : null,
  };
}

function currentSessionUser(): { uid: string; email: string; isAdmin: boolean } {
  const u = auth.currentUser;
  if (!u || !u.email) {
    throw new HttpLikeError('Inicia sesión con tu cuenta de Google para continuar.', 401);
  }
  const email = u.email.toLowerCase();
  const isAdmin = Boolean(u.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase());
  return { uid: u.uid, email, isAdmin };
}

async function checkIsAdmin(fbUser: FirebaseUser): Promise<boolean> {
  if (!fbUser.emailVerified || !fbUser.email) return false;
  if (fbUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', fbUser.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ---------- AUTH SYNC ----------

const syncInFlight = new Map<string, Promise<SessionUser>>();

export function syncFirebaseSession(fbUser: FirebaseUser): Promise<SessionUser> {
  const uid = sanitizeId(fbUser.uid);
  const existingPromise = syncInFlight.get(uid);
  if (existingPromise) return existingPromise;

  const task = performSyncFirebaseSession(fbUser, uid).finally(() => {
    syncInFlight.delete(uid);
  });
  syncInFlight.set(uid, task);
  return task;
}

async function performSyncFirebaseSession(
  fbUser: FirebaseUser,
  uid: string,
): Promise<SessionUser> {
  const email = (fbUser.email ?? '').trim().toLowerCase();
  const name = fbUser.displayName?.trim() || email || 'Usuario';

  if (!fbUser.emailVerified || !email) {
    throw new HttpLikeError('Tu cuenta de Google debe tener el correo verificado.', 403);
  }

  let role: SessionUser['role'] = 'cliente';
  let userId = numericHash(uid);
  let identifier = email;

  if (await checkIsAdmin(fbUser)) {
    role = 'admin';
    identifier = email;
    // Register admin mirror document idempotently (never overwrite createdAt).
    // Note: jaliznetwork@gmail.com is already authorized directly by verified email in firestore.rules.
    const adminRef = doc(db, 'admins', uid);
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email,
          name: name.slice(0, 120),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      if (email !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
        handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
      }
      console.warn('Admin mirror doc sync skipped (already authorized by verified email):', err);
    }
  } else {
    // Check if registered as technician
    try {
      const techQ = query(
        collection(db, 'staff_accounts'),
        where('email', '==', email),
        limit(5),
      );
      const techSnap = await getDocs(techQ);
      const activeTech = techSnap.docs
        .map((d) => mapStaff(d.data()))
        .find((m) => m.active);
      if (activeTech) {
        role = activeTech.role;
        userId = activeTech.id;
        identifier = activeTech.username || email;
      } else {
        // Check if registered as client
        const clientQ = query(
          collection(db, 'clients'),
          where('email', '==', email),
          limit(1),
        );
        const clientSnap = await getDocs(clientQ);
        if (!clientSnap.empty) {
          const client = clientSnap.docs[0].data();
          role = 'cliente';
          userId = Number(client.id);
          identifier = String(client.cedula || email);
        } else {
          throw new HttpLikeError(
            `El correo ${email} no está registrado en FIBRACLIENT. Pide al administrador que te registre o inicia sesión con ${BOOTSTRAPPED_ADMIN_EMAIL}.`,
            403,
          );
        }
      }
    } catch (err) {
      if (err instanceof HttpLikeError) throw err;
      handleFirestoreError(err, OperationType.LIST, 'staff_accounts');
    }
  }

  // Upsert synced user record
  try {
    const userRef = doc(db, 'users', uid);
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      const existingData = existing.data();
      if (role === 'admin') {
        await updateDoc(userRef, {
          email,
          name: name.slice(0, 120),
          role,
          updatedAt: serverTimestamp(),
        });
      } else if (existingData.name !== name.slice(0, 120)) {
        await updateDoc(userRef, {
          name: name.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (role === 'admin' || role === 'cliente') {
      await setDoc(userRef, {
        uid,
        email,
        name: name.slice(0, 120),
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Non-fatal if non-admin role differs from rules during profile sync
    console.warn('User profile sync note:', err);
  }

  return {
    role,
    userId,
    identifier,
    fullName: name,
    email,
    mustChangePassword: false,
    authProvider: 'firebase',
  };
}

// ---------- EXCHANGE RATES ----------

async function fetchLiveVenezuelanRates(): Promise<{
  bcvUsd?: number;
  binanceUsdt?: number;
  euroVes?: number;
  source?: string;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const [oficialRes, paraleloRes, euroRes] = await Promise.allSettled([
      fetch('https://ve.dolarapi.com/v1/dolares/oficial', { signal: controller.signal }),
      fetch('https://ve.dolarapi.com/v1/dolares/paralelo', { signal: controller.signal }),
      fetch('https://ve.dolarapi.com/v1/euros/oficial', { signal: controller.signal }),
    ]);

    const result: { bcvUsd?: number; binanceUsdt?: number; euroVes?: number; source?: string } = {};

    if (oficialRes.status === 'fulfilled' && oficialRes.value.ok) {
      const data = (await oficialRes.value.json()) as { promedio?: number };
      if (typeof data.promedio === 'number' && data.promedio > 100) {
        result.bcvUsd = Number(data.promedio.toFixed(2));
      }
    }
    if (paraleloRes.status === 'fulfilled' && paraleloRes.value.ok) {
      const data = (await paraleloRes.value.json()) as { promedio?: number };
      if (typeof data.promedio === 'number' && data.promedio > 100) {
        result.binanceUsdt = Number(data.promedio.toFixed(2));
      }
    }
    if (euroRes.status === 'fulfilled' && euroRes.value.ok) {
      const data = (await euroRes.value.json()) as { promedio?: number };
      if (typeof data.promedio === 'number' && data.promedio > 100) {
        result.euroVes = Number(data.promedio.toFixed(2));
      }
    }

    if (result.bcvUsd || result.binanceUsdt || result.euroVes) {
      result.source = 'Actualización en vivo (ve.dolarapi.com / BCV)';
      return result;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLatestRates(allowAutoRefresh = false): Promise<ExchangeRate> {
  let current: ExchangeRate = {
    id: 1,
    bcvUsd: DEFAULT_BCV_RATE,
    binanceUsdt: DEFAULT_BINANCE_RATE,
    euroVes: DEFAULT_EURO_RATE,
    source: 'BCV / Binance P2P (referencia actual)',
    updatedBy: 'sistema',
    updatedAt: new Date().toISOString(),
  };

  try {
    const q = query(collection(db, 'exchange_rates'), orderBy('id', 'desc'), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      current = mapRate(snap.docs[0].data());
    }
  } catch {
    // Keep default fallback when offline or uninitialized
  }

  if (allowAutoRefresh) {
    const isStale = Date.now() - new Date(current.updatedAt).getTime() > AUTO_REFRESH_INTERVAL_MS;
    const canAttempt = Date.now() - lastLiveAttemptAt > 60_000;
    const isAdmin =
      Boolean(auth.currentUser?.emailVerified) &&
      auth.currentUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    if (isStale && canAttempt) {
      lastLiveAttemptAt = Date.now();
      const live = await fetchLiveVenezuelanRates();
      if (live) {
        const merged: ExchangeRate = {
          id: nextNumericId(),
          bcvUsd: live.bcvUsd ?? current.bcvUsd,
          binanceUsdt: live.binanceUsdt ?? current.binanceUsdt,
          euroVes: live.euroVes ?? current.euroVes,
          source: live.source ?? 'Actualización en vivo',
          updatedBy: 'auto-bcv',
          updatedAt: new Date().toISOString(),
        };
        if (isAdmin) {
          try {
            const rateRef = doc(db, 'exchange_rates', 'current');
            const existingRate = await getDoc(rateRef);
            if (existingRate.exists()) {
              await updateDoc(rateRef, {
                bcvUsd: merged.bcvUsd,
                binanceUsdt: merged.binanceUsdt,
                euroVes: merged.euroVes,
                source: merged.source,
                updatedBy: merged.updatedBy,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(rateRef, {
                id: merged.id,
                bcvUsd: merged.bcvUsd,
                binanceUsdt: merged.binanceUsdt,
                euroVes: merged.euroVes,
                source: merged.source,
                updatedBy: merged.updatedBy,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Non-blocking
          }
        }
        return merged;
      }
    }
  }

  return current;
}

export async function refreshRates(): Promise<{
  rate: ExchangeRate;
  liveFetched: boolean;
  message: string;
}> {
  const user = currentSessionUser();
  const current = await getLatestRates(false);
  const live = await fetchLiveVenezuelanRates();
  if (!live) {
    return {
      rate: current,
      liveFetched: false,
      message: 'No se pudo conectar al proveedor externo; se mantiene la tasa vigente o edítala manualmente.',
    };
  }

  const nextId = current.id > 0 ? current.id : 1;
  const payload = {
    id: nextId,
    bcvUsd: live.bcvUsd ?? current.bcvUsd,
    binanceUsdt: live.binanceUsdt ?? current.binanceUsdt,
    euroVes: live.euroVes ?? current.euroVes,
    source: live.source ?? 'Actualización en vivo (ve.dolarapi.com / BCV)',
    updatedBy: user.email,
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'exchange_rates', 'current');
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        bcvUsd: payload.bcvUsd,
        binanceUsdt: payload.binanceUsdt,
        euroVes: payload.euroVes,
        source: payload.source,
        updatedBy: payload.updatedBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'exchange_rates/current');
  }

  return {
    rate: {
      id: nextId,
      bcvUsd: payload.bcvUsd,
      binanceUsdt: payload.binanceUsdt,
      euroVes: payload.euroVes,
      source: payload.source,
      updatedBy: payload.updatedBy,
      updatedAt: new Date().toISOString(),
    },
    liveFetched: true,
    message: 'Tasas BCV, Binance y Euro actualizadas en vivo.',
  };
}

export async function updateRatesManual(input: {
  bcvUsd: number;
  binanceUsdt: number;
  euroVes: number;
}): Promise<{ rate: ExchangeRate; message: string }> {
  const user = currentSessionUser();
  if (!(input.bcvUsd > 0 && input.binanceUsdt > 0 && input.euroVes > 0)) {
    throw new HttpLikeError('Ingresa valores numéricos válidos mayores a 0.', 400);
  }
  const ref = doc(db, 'exchange_rates', 'current');
  const existing = await getDoc(ref);
  const id = existing.exists() ? Number(existing.data().id || 1) : 1;
  const bcvUsd = Number(input.bcvUsd.toFixed(2));
  const binanceUsdt = Number(input.binanceUsdt.toFixed(2));
  const euroVes = Number(input.euroVes.toFixed(2));
  const source = 'Actualización manual del administrador';

  try {
    if (existing.exists()) {
      await updateDoc(ref, {
        bcvUsd,
        binanceUsdt,
        euroVes,
        source,
        updatedBy: user.email,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id,
        bcvUsd,
        binanceUsdt,
        euroVes,
        source,
        updatedBy: user.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'exchange_rates/current');
  }

  return {
    rate: { id, bcvUsd, binanceUsdt, euroVes, source, updatedBy: user.email, updatedAt: new Date().toISOString() },
    message: 'Tasas guardadas correctamente.',
  };
}

// ---------- PLANS ----------

export async function listPlans(): Promise<{ plans: InternetPlan[] }> {
  try {
    const snap = await getDocs(query(collection(db, 'internet_plans'), limit(100)));
    const plans = snap.docs
      .map((d) => mapPlan(d.data()))
      .sort((a, b) => a.priceUsd - b.priceUsd);
    return { plans };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'internet_plans');
  }
}

export async function createPlan(input: {
  name: string;
  speedMbps: number;
  priceUsd: number;
  description?: string;
}): Promise<{ plan: InternetPlan }> {
  const name = input.name.trim();
  if (name.length < 2 || !(input.speedMbps > 0) || !(input.priceUsd > 0)) {
    throw new HttpLikeError('Verifica los datos del plan (nombre, velocidad y precio).', 400);
  }
  const { plans } = await listPlans();
  if (plans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpLikeError('Ya existe un plan con ese nombre.', 409);
  }

  const id = nextNumericId();
  const payload = {
    id,
    name: name.slice(0, 100),
    speedMbps: Math.round(input.speedMbps),
    priceUsd: Number(input.priceUsd.toFixed(2)),
    description: (input.description?.trim() ?? '').slice(0, 400),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'internet_plans', String(id)), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `internet_plans/${id}`);
  }

  return {
    plan: {
      id,
      name: payload.name,
      speedMbps: payload.speedMbps,
      priceUsd: payload.priceUsd,
      description: payload.description,
      active: true,
    },
  };
}

export async function updatePlan(
  id: number,
  input: Partial<Pick<InternetPlan, 'name' | 'speedMbps' | 'priceUsd' | 'description' | 'active'>>,
): Promise<{ plan: InternetPlan }> {
  const ref = doc(db, 'internet_plans', String(id));
  const existingSnap = await getDoc(ref);
  if (!existingSnap.exists()) {
    throw new HttpLikeError('Plan no encontrado.', 404);
  }

  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.name !== undefined) {
    const clean = input.name.trim();
    if (clean.length < 2) throw new HttpLikeError('El nombre debe tener al menos 2 caracteres.', 400);
    updates.name = clean.slice(0, 100);
  }
  if (input.speedMbps !== undefined) {
    if (!(input.speedMbps > 0)) throw new HttpLikeError('Velocidad inválida.', 400);
    updates.speedMbps = Math.round(input.speedMbps);
  }
  if (input.priceUsd !== undefined) {
    if (!(input.priceUsd > 0)) throw new HttpLikeError('Precio inválido.', 400);
    updates.priceUsd = Number(input.priceUsd.toFixed(2));
  }
  if (input.description !== undefined) {
    updates.description = input.description.trim().slice(0, 400);
  }
  if (input.active !== undefined) {
    updates.active = Boolean(input.active);
  }

  try {
    await updateDoc(ref, updates);
    const updatedSnap = await getDoc(ref);
    return { plan: mapPlan(updatedSnap.data()!) };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `internet_plans/${id}`);
  }
}

export async function deletePlan(id: number): Promise<{ ok: true }> {
  try {
    const assigned = await getDocs(
      query(collection(db, 'clients'), where('planId', '==', id), limit(1)),
    );
    if (!assigned.empty) {
      throw new HttpLikeError(
        'No puedes eliminar este plan porque tiene clientes asignados. Desactívalo o cambia su plan primero.',
        409,
      );
    }
    await deleteDoc(doc(db, 'internet_plans', String(id)));
    return { ok: true };
  } catch (err) {
    if (err instanceof HttpLikeError) throw err;
    handleFirestoreError(err, OperationType.DELETE, `internet_plans/${id}`);
  }
}

// ---------- DASHBOARD SUMMARY ----------

export async function getDashboardSummary(): Promise<DashboardSummary> {
  try {
    const [rate, plansSnap, clientsSnap, ordersSnap, txSnap, paymentsSnap] = await Promise.all([
      getLatestRates(true),
      getDocs(query(collection(db, 'internet_plans'), limit(100))),
      getDocs(query(collection(db, 'clients'), limit(1500))),
      getDocs(query(collection(db, 'installation_orders'), limit(500))),
      getDocs(query(collection(db, 'transactions'), limit(1000))),
      getDocs(query(collection(db, 'payments'), limit(200))),
    ]);

    const plans = plansSnap.docs.map((d) => mapPlan(d.data()));
    const statusMap = new Map<string, number>();
    const planCountMap = new Map<number, number>();
    let totalClients = 0;

    for (const d of clientsSnap.docs) {
      const data = d.data();
      totalClients++;
      const est = String(data.estado ?? 'activo');
      statusMap.set(est, (statusMap.get(est) ?? 0) + 1);
      if (data.planId !== null && data.planId !== undefined) {
        const pid = Number(data.planId);
        planCountMap.set(pid, (planCountMap.get(pid) ?? 0) + 1);
      }
    }

    const planDistribution = plans.map((p) => ({
      name: p.name.replace('Fibra ', ''),
      fullName: p.name,
      clients: planCountMap.get(p.id) ?? 0,
      priceUsd: p.priceUsd,
    }));

    const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const monthlyMap = new Map<string, { month: string; label: string; ingresos: number; egresos: number }>();
    const currentMonthKey = todayIso().slice(0, 7);
    let totalIngresos = 0;
    let totalEgresos = 0;
    let mesActualIngresos = 0;
    let mesActualEgresos = 0;

    for (const d of txSnap.docs) {
      const t = mapTransaction(d.data());
      const mKey = t.date.slice(0, 7);
      const mIdx = Number(mKey.slice(5, 7)) - 1;
      const existing = monthlyMap.get(mKey) ?? {
        month: mKey,
        label: `${monthNames[mIdx] ?? mKey} ${mKey.slice(2, 4)}`,
        ingresos: 0,
        egresos: 0,
      };
      if (t.type === 'ingreso') {
        existing.ingresos = Number((existing.ingresos + t.amountUsd).toFixed(2));
        totalIngresos += t.amountUsd;
        if (mKey === currentMonthKey) mesActualIngresos += t.amountUsd;
      } else {
        existing.egresos = Number((existing.egresos + t.amountUsd).toFixed(2));
        totalEgresos += t.amountUsd;
        if (mKey === currentMonthKey) mesActualEgresos += t.amountUsd;
      }
      monthlyMap.set(mKey, existing);
    }

    const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month),
    );

    const pendingOrders = ordersSnap.docs.filter((d) => {
      const st = String(d.data().estado ?? '');
      return st === 'disponible' || st === 'asignada' || st === 'en_progreso';
    }).length;

    const recentPayments = paymentsSnap.docs
      .map((d) => mapPayment(d.data()))
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.id - a.id)
      .slice(0, 8);

    return {
      rate,
      kpis: {
        totalClients,
        activeClients: statusMap.get('activo') ?? 0,
        moraClients: statusMap.get('mora') ?? 0,
        suspendedClients: statusMap.get('suspendido') ?? 0,
        pendingInstallClients: statusMap.get('por_instalar') ?? 0,
        pendingOrders,
        totalIngresos: Number(totalIngresos.toFixed(2)),
        totalEgresos: Number(totalEgresos.toFixed(2)),
        netProfit: Number((totalIngresos - totalEgresos).toFixed(2)),
        mesActualIngresos: Number(mesActualIngresos.toFixed(2)),
        mesActualEgresos: Number(mesActualEgresos.toFixed(2)),
      },
      monthlySeries,
      planDistribution,
      statusBreakdown: [
        { name: 'Activos', value: statusMap.get('activo') ?? 0, color: '#16a34a' },
        { name: 'En Mora', value: statusMap.get('mora') ?? 0, color: '#d97706' },
        { name: 'Suspendidos', value: statusMap.get('suspendido') ?? 0, color: '#dc2626' },
        { name: 'Por Instalar', value: statusMap.get('por_instalar') ?? 0, color: '#2563eb' },
      ],
      recentPayments,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dashboard_summary');
  }
}

// ---------- CLIENTS ----------

export async function listClients(params: URLSearchParams): Promise<{
  clients: ClientRecord[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const page = Math.max(1, Number(params.get('page') ?? 1));
  const limitNum = Math.min(200, Math.max(10, Number(params.get('limit') ?? 25)));
  const search = (params.get('search') ?? '').trim().toLowerCase();
  const estado = (params.get('estado') ?? '').trim();
  const planIdParam = params.get('planId') ? Number(params.get('planId')) : undefined;

  try {
    const [plansRes, clientsSnap] = await Promise.all([
      listPlans(),
      getDocs(query(collection(db, 'clients'), limit(1500))),
    ]);
    const plansById = new Map(plansRes.plans.map((p) => [p.id, p]));
    let all = clientsSnap.docs
      .map((d) => mapClient(d.data(), plansById))
      .sort((a, b) => b.id - a.id);

    if (search) {
      all = all.filter((c) =>
        [c.nombre, c.apellido, c.cedula, c.telefono, c.direccion, c.email]
          .join(' ')
          .toLowerCase()
          .includes(search),
      );
    }
    if (estado && estado !== 'todos') {
      all = all.filter((c) => c.estado === estado);
    }
    if (planIdParam && !Number.isNaN(planIdParam)) {
      all = all.filter((c) => c.planId === planIdParam);
    }

    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const sliced = all.slice((page - 1) * limitNum, page * limitNum);

    return {
      clients: sliced,
      pagination: { page, limit: limitNum, total, totalPages },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clients');
  }
}

export async function exportClientsList() {
  try {
    const [plansRes, clientsSnap] = await Promise.all([
      listPlans(),
      getDocs(query(collection(db, 'clients'), limit(2000))),
    ]);
    const plansById = new Map(plansRes.plans.map((p) => [p.id, p]));
    const rows = clientsSnap.docs
      .map((d) => mapClient(d.data(), plansById))
      .sort((a, b) => a.id - b.id)
      .map((c) => ({
        nombre: c.nombre,
        apellido: c.apellido,
        cedula: c.cedula,
        email: c.email,
        direccion: c.direccion,
        telefono: c.telefono,
        planName: c.planName,
        priceUsd: c.planPriceUsd,
        fechaInstalacion: c.fechaInstalacion,
        fechaCorte: c.fechaCorte,
        estado: c.estado,
        saldoUsd: c.saldoUsd,
        ultimoPago: c.ultimoPago,
      }));
    return { clients: rows };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clients');
  }
}

export async function createClient(input: {
  nombre: string;
  apellido: string;
  cedula: string;
  email?: string;
  direccion: string;
  telefono: string;
  planId: number;
  fechaInstalacion: string;
  fechaCorte: string | number;
  estado?: ClientRecord['estado'];
  crearOrdenInstalacion?: boolean;
}) {
  const cedula = normalizeCedula(input.cedula);
  if (!cedula || !input.nombre.trim() || !input.apellido.trim()) {
    throw new HttpLikeError('Verifica los campos obligatorios del cliente.', 400);
  }
  if (parseCutoffDay(input.fechaCorte) === null) {
    throw new HttpLikeError('Selecciona un día de corte válido (1 al 31).', 400);
  }

  const planSnap = await getDoc(doc(db, 'internet_plans', String(input.planId)));
  if (!planSnap.exists()) {
    throw new HttpLikeError('El plan seleccionado no existe.', 400);
  }
  const plan = mapPlan(planSnap.data());

  const dup = await getDocs(query(collection(db, 'clients'), where('cedula', '==', cedula), limit(1)));
  if (!dup.empty) {
    throw new HttpLikeError('Ya existe un cliente registrado con esa cédula.', 409);
  }

  const id = nextNumericId();
  const tempPassword = generateDynamicPassword();
  const email = (
    input.email?.trim() || `${cedula.toLowerCase().replace(/[^a-z0-9]/g, '')}@cliente.fibraclient.com.ve`
  )
    .toLowerCase()
    .slice(0, 200);
  const estado = input.estado ?? (input.crearOrdenInstalacion ? 'por_instalar' : 'activo');
  const fechaCorte = normalizeCutoffValue(input.fechaCorte);
  const saldoUsd = estado === 'mora' ? plan.priceUsd : 0;

  const batch = writeBatch(db);
  batch.set(doc(db, 'clients', String(id)), {
    id,
    nombre: input.nombre.trim().slice(0, 100),
    apellido: input.apellido.trim().slice(0, 100),
    cedula,
    email,
    direccion: input.direccion.trim().slice(0, 300),
    telefono: input.telefono.trim().slice(0, 40),
    planId: plan.id,
    fechaInstalacion: input.fechaInstalacion.slice(0, 32),
    fechaCorte,
    estado,
    mustChangePassword: true,
    tempPasswordPreview: tempPassword,
    saldoUsd,
    ultimoPago: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const emailId = nextNumericId() + 1;
  batch.set(doc(db, 'email_outbox', String(emailId)), {
    id: emailId,
    clientId: id,
    toEmail: email,
    cedula,
    subject: 'Bienvenido a FIBRACLIENT — Credenciales de acceso al portal',
    bodyPreview: `Hola ${input.nombre.trim()} ${input.apellido.trim()}, tu servicio (${plan.name}) fue registrado. Usuario: ${cedula} · Clave temporal: ${tempPassword}.`,
    status: 'enviado_demo',
    sentAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let createdOrder: InstallationOrder | null = null;
  if (input.crearOrdenInstalacion) {
    const orderId = nextNumericId() + 2;
    const orderCode = `INS-${new Date().getFullYear()}-${String(1000 + (id % 8999))}`;
    batch.set(doc(db, 'installation_orders', String(orderId)), {
      id: orderId,
      orderCode,
      clientId: id,
      clientName: `${input.nombre.trim()} ${input.apellido.trim()}`.slice(0, 180),
      clientEmail: email,
      cedula,
      telefono: input.telefono.trim().slice(0, 40),
      direccion: input.direccion.trim().slice(0, 300),
      planName: plan.name.slice(0, 120),
      scheduledDate: input.fechaInstalacion.slice(0, 32),
      estado: 'disponible',
      technicianId: null,
      technicianName: null,
      technicianEmail: null,
      notes: 'Orden generada automáticamente al registrar al cliente.',
      ontSerial: '',
      signalDbm: '',
      completedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdOrder = {
      id: orderId,
      orderCode,
      clientId: id,
      clientName: `${input.nombre.trim()} ${input.apellido.trim()}`,
      cedula,
      telefono: input.telefono.trim(),
      direccion: input.direccion.trim(),
      planName: plan.name,
      scheduledDate: input.fechaInstalacion,
      estado: 'disponible',
      technicianId: null,
      technicianName: null,
      notes: 'Orden generada automáticamente al registrar al cliente.',
      ontSerial: '',
      signalDbm: '',
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `clients/${id}`);
  }

  return {
    client: {
      id,
      nombre: input.nombre.trim(),
      apellido: input.apellido.trim(),
      cedula,
      email,
      direccion: input.direccion.trim(),
      telefono: input.telefono.trim(),
      planId: plan.id,
      planName: plan.name,
      planPriceUsd: plan.priceUsd,
      fechaInstalacion: input.fechaInstalacion,
      fechaCorte,
      estado,
      mustChangePassword: true,
      tempPasswordPreview: tempPassword,
      saldoUsd,
      ultimoPago: null,
    },
    generatedPassword: tempPassword,
    emailSentTo: email,
    order: createdOrder,
  };
}

export async function updateClient(
  id: number,
  input: Partial<{
    nombre: string;
    apellido: string;
    email: string;
    direccion: string;
    telefono: string;
    planId: number | null;
    fechaInstalacion: string;
    fechaCorte: string | number;
    estado: ClientRecord['estado'];
    saldoUsd: number;
  }>,
) {
  const ref = doc(db, 'clients', String(id));
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new HttpLikeError('Cliente no encontrado.', 404);

  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.nombre !== undefined) updates.nombre = input.nombre.trim().slice(0, 100);
  if (input.apellido !== undefined) updates.apellido = input.apellido.trim().slice(0, 100);
  if (input.email !== undefined) updates.email = input.email.trim().toLowerCase().slice(0, 200);
  if (input.direccion !== undefined) updates.direccion = input.direccion.trim().slice(0, 300);
  if (input.telefono !== undefined) updates.telefono = input.telefono.trim().slice(0, 40);
  if (input.planId !== undefined) updates.planId = input.planId;
  if (input.fechaInstalacion !== undefined) updates.fechaInstalacion = input.fechaInstalacion.slice(0, 32);
  if (input.fechaCorte !== undefined) {
    if (parseCutoffDay(input.fechaCorte) === null) {
      throw new HttpLikeError('Día de corte inválido (1 al 31).', 400);
    }
    updates.fechaCorte = normalizeCutoffValue(input.fechaCorte);
  }
  if (input.estado !== undefined) updates.estado = input.estado;
  if (input.saldoUsd !== undefined) updates.saldoUsd = Math.max(0, Number(input.saldoUsd));

  try {
    await updateDoc(ref, updates);
    const updated = await getDoc(ref);
    const plansRes = await listPlans();
    return {
      client: mapClient(updated.data()!, new Map(plansRes.plans.map((p) => [p.id, p]))),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
  }
}

export async function deleteClient(id: number): Promise<{ ok: true }> {
  try {
    await deleteDoc(doc(db, 'clients', String(id)));
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clients/${id}`);
  }
}

export async function resetClientPassword(id: number) {
  const ref = doc(db, 'clients', String(id));
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new HttpLikeError('Cliente no encontrado.', 404);
  const c = snap.data();
  const newTemp = generateDynamicPassword();
  const batch = writeBatch(db);
  batch.update(ref, {
    tempPasswordPreview: newTemp,
    mustChangePassword: true,
    updatedAt: serverTimestamp(),
  });
  const emailId = nextNumericId();
  batch.set(doc(db, 'email_outbox', String(emailId)), {
    id: emailId,
    clientId: id,
    toEmail: String(c.email || 'sin-correo@fibraclient.com.ve'),
    cedula: String(c.cedula),
    subject: 'FIBRACLIENT — Nueva contraseña temporal generada',
    bodyPreview: `Hola ${String(c.nombre || '')}, se restableció tu clave temporal. Usuario: ${String(c.cedula)} · Clave: ${newTemp}.`,
    status: 'enviado_demo',
    sentAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
  }

  return { ok: true, generatedPassword: newTemp, emailSentTo: String(c.email || '') };
}

export async function importClientsBulk(rows: Array<Record<string, unknown>>) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new HttpLikeError('El archivo no contiene registros para importar.', 400);
  }
  if (rows.length > 2500) {
    throw new HttpLikeError('Máximo 2.500 registros por carga.', 400);
  }

  const [{ plans }, existingSnap] = await Promise.all([
    listPlans(),
    getDocs(query(collection(db, 'clients'), limit(2500))),
  ]);
  const existingCedulas = new Set(existingSnap.docs.map((d) => String(d.data().cedula || '')));

  let inserted = 0;
  let skipped = 0;
  let unmatchedFieldsCount = 0;
  const errors: Array<{ row: number; reason: string }> = [];

  const getVal = (r: Record<string, unknown>, keys: string[]) => {
    for (const k of keys) {
      for (const objKey of Object.keys(r)) {
        const normObj = objKey
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[_-]+/g, ' ');
        const normKey = k
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[_-]+/g, ' ');
        if (normObj === normKey) {
          return String(r[objKey] ?? '').trim();
        }
      }
    }
    return '';
  };

  let batch = writeBatch(db);
  let batchOps = 0;
  const flush = async () => {
    if (batchOps > 0) {
      await batch.commit();
      batch = writeBatch(db);
      batchOps = 0;
    }
  };

  const baseId = nextNumericId();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const nombre = getVal(r, ['nombre', 'nombres', 'first name', 'name', 'cliente']);
    const apellido = getVal(r, ['apellido', 'apellidos', 'last name']);
    const rawCedula = getVal(r, ['cedula', 'dni', 'rif', 'documento', 'ci']);
    const direccion = getVal(r, ['direccion', 'address', 'sector', 'ubicacion']);
    const telefono = getVal(r, ['telefono', 'phone', 'celular', 'tlf', 'movil', 'whatsapp']);
    const emailRaw = getVal(r, ['email', 'correo', 'mail', 'correo electronico']);
    const planText = getVal(r, ['plan adquirido', 'plan', 'servicio', 'velocidad']);
    const fechaInstalacion = getVal(r, [
      'fecha de instalacion',
      'fecha instalacion',
      'instalacion',
    ]);
    const fechaCorteRaw = getVal(r, [
      'dia de corte',
      'dia corte',
      'fecha de corte',
      'fecha corte',
      'corte',
      'dia de pago',
      'dia pago',
      'vencimiento',
    ]);
    const fechaCorte = fechaCorteRaw ? normalizeCutoffValue(fechaCorteRaw) : '';
    if (fechaCorteRaw && !fechaCorte) unmatchedFieldsCount++;
    const estadoRaw = getVal(r, ['estado', 'status', 'estatus']).toLowerCase();

    if (!rawCedula) {
      errors.push({ row: i + 2, reason: 'Falta la columna o valor de CEDULA' });
      continue;
    }

    const cedula = normalizeCedula(rawCedula);
    if (existingCedulas.has(cedula)) {
      skipped++;
      continue;
    }
    existingCedulas.add(cedula);

    const cleanEmail = emailRaw && emailRaw.includes('@') ? emailRaw.toLowerCase() : '';
    let matchedPlan: InternetPlan | null = null;
    if (planText) {
      const planDigits = planText.replace(/\D/g, '');
      matchedPlan =
        plans.find(
          (p) =>
            p.name.toLowerCase().includes(planText.toLowerCase()) ||
            (planDigits && String(p.speedMbps) === planDigits),
        ) ?? null;
      if (!matchedPlan) unmatchedFieldsCount++;
    }

    let estado: ClientRecord['estado'] = 'activo';
    if (estadoRaw.includes('mora') || estadoRaw.includes('pend')) estado = 'mora';
    else if (estadoRaw.includes('susp') || estadoRaw.includes('cort')) estado = 'suspendido';
    else if (estadoRaw.includes('instal')) estado = 'por_instalar';

    const id = baseId + i + 1;
    batch.set(doc(db, 'clients', String(id)), {
      id,
      nombre: nombre.slice(0, 100),
      apellido: apellido.slice(0, 100),
      cedula: cedula.slice(0, 24),
      email: cleanEmail.slice(0, 200),
      direccion: direccion.slice(0, 300),
      telefono: telefono.slice(0, 40),
      planId: matchedPlan ? matchedPlan.id : null,
      fechaInstalacion: fechaInstalacion.slice(0, 32),
      fechaCorte: fechaCorte.slice(0, 32),
      estado,
      mustChangePassword: true,
      tempPasswordPreview: generateDynamicPassword(),
      saldoUsd: 0,
      ultimoPago: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batchOps++;
    inserted++;

    if (batchOps >= 400) {
      try {
        await flush();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'clients');
      }
    }
  }

  try {
    await flush();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'clients');
  }

  return {
    inserted,
    skipped,
    unmatchedFieldsCount,
    errors: errors.slice(0, 20),
    totalProcessed: rows.length,
  };
}

// ---------- STAFF & EMAILS ----------

export async function listStaff(): Promise<{ staff: StaffMember[] }> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_accounts'), limit(100)));
    const staff = snap.docs
      .map((d) => mapStaff(d.data()))
      .sort((a, b) => a.role.localeCompare(b.role) || a.fullName.localeCompare(b.fullName));
    return { staff };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_accounts');
  }
}

export async function createStaff(input: {
  username: string;
  password?: string;
  fullName: string;
  email: string;
  phone?: string;
  role: 'admin' | 'tecnico';
}) {
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();
  if (username.length < 3 || input.fullName.trim().length < 2 || !email.includes('@')) {
    throw new HttpLikeError('Verifica los datos del usuario y correo.', 400);
  }
  const existing = await listStaff();
  if (existing.staff.some((m) => m.username === username)) {
    throw new HttpLikeError('El nombre de usuario ya existe.', 409);
  }

  const id = nextNumericId();
  const payload = {
    id,
    username: username.slice(0, 64),
    fullName: input.fullName.trim().slice(0, 120),
    email: email.slice(0, 200),
    phone: (input.phone?.trim() ?? '').slice(0, 40),
    role: input.role,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'staff_accounts', String(id)), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff_accounts/${id}`);
  }

  return {
    member: {
      id,
      username: payload.username,
      fullName: payload.fullName,
      email: payload.email,
      phone: payload.phone,
      role: payload.role,
      active: true,
    },
  };
}

export async function listEmails(): Promise<{ emails: EmailLogEntry[] }> {
  try {
    const snap = await getDocs(query(collection(db, 'email_outbox'), limit(100)));
    const emails = snap.docs
      .map((d) => mapEmail(d.data()))
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt) || b.id - a.id);
    return { emails };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'email_outbox');
  }
}

// ---------- INSTALLATION ORDERS ----------

export async function listOrders(roleOverride?: 'admin' | 'tecnico'): Promise<{ orders: InstallationOrder[] }> {
  const user = currentSessionUser();
  try {
    let snap;
    if (user.isAdmin || roleOverride === 'admin') {
      snap = await getDocs(query(collection(db, 'installation_orders'), limit(300)));
    } else {
      const [avail, mine] = await Promise.all([
        getDocs(
          query(collection(db, 'installation_orders'), where('estado', '==', 'disponible'), limit(100)),
        ),
        getDocs(
          query(
            collection(db, 'installation_orders'),
            where('technicianEmail', '==', user.email),
            limit(100),
          ),
        ),
      ]);
      const seen = new Set<string>();
      const orders: InstallationOrder[] = [];
      for (const d of [...avail.docs, ...mine.docs]) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        orders.push(mapOrder(d.data()));
      }
      orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { orders };
    }

    const orders = snap.docs
      .map((d) => mapOrder(d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
    return { orders };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'installation_orders');
  }
}

export async function createOrder(input: {
  clientName: string;
  cedula: string;
  telefono: string;
  direccion: string;
  planName: string;
  scheduledDate: string;
  technicianId?: number | null;
  notes?: string;
}) {
  let tech: StaffMember | undefined;
  if (input.technicianId) {
    const tSnap = await getDoc(doc(db, 'staff_accounts', String(input.technicianId)));
    if (tSnap.exists()) tech = mapStaff(tSnap.data());
  }

  const id = nextNumericId();
  const orderCode = `INS-${new Date().getFullYear()}-${String(1000 + Math.floor(Math.random() * 8999))}`;
  const payload = {
    id,
    orderCode,
    clientId: null,
    clientName: input.clientName.trim().slice(0, 180),
    clientEmail: '',
    cedula: normalizeCedula(input.cedula).slice(0, 24),
    telefono: input.telefono.trim().slice(0, 40),
    direccion: input.direccion.trim().slice(0, 300),
    planName: input.planName.trim().slice(0, 120),
    scheduledDate: input.scheduledDate.slice(0, 32),
    estado: tech ? 'asignada' : 'disponible',
    technicianId: tech ? tech.id : null,
    technicianName: tech ? tech.fullName.slice(0, 120) : null,
    technicianEmail: tech ? tech.email.toLowerCase().slice(0, 200) : null,
    notes: (input.notes?.trim() ?? '').slice(0, 1000),
    ontSerial: '',
    signalDbm: '',
    completedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'installation_orders', String(id)), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `installation_orders/${id}`);
  }

  return { order: mapOrder({ ...payload, createdAt: new Date().toISOString() }) };
}

export async function updateOrder(
  id: number,
  input: {
    action: 'claim' | 'start' | 'complete' | 'cancel' | 'update';
    notes?: string;
    ontSerial?: string;
    signalDbm?: string;
    technicianId?: number | null;
  },
) {
  const user = currentSessionUser();
  const ref = doc(db, 'installation_orders', String(id));
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new HttpLikeError('Orden no encontrada.', 404);
  const existing = snap.data();

  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.notes !== undefined) updates.notes = input.notes.slice(0, 1000);
  if (input.ontSerial !== undefined) updates.ontSerial = input.ontSerial.slice(0, 80);
  if (input.signalDbm !== undefined) updates.signalDbm = input.signalDbm.slice(0, 40);

  if (input.action === 'claim') {
    updates.estado = 'asignada';
    if (!user.isAdmin) {
      updates.technicianEmail = user.email;
      updates.technicianName = auth.currentUser?.displayName || user.email;
    }
  } else if (input.action === 'start') {
    updates.estado = 'en_progreso';
    if (!user.isAdmin) {
      updates.technicianEmail = user.email;
    }
  } else if (input.action === 'complete') {
    updates.estado = 'completada';
    updates.completedAt = new Date().toISOString();
    if (!user.isAdmin) {
      updates.technicianEmail = user.email;
    }
    if (existing.clientId && user.isAdmin) {
      const cRef = doc(db, 'clients', String(existing.clientId));
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) {
        const installDate = todayIso();
        const keepCutoff = cSnap.data().fechaCorte
          ? normalizeCutoffValue(String(cSnap.data().fechaCorte))
          : '';
        const fallbackDay = normalizeCutoffValue(installDate) || String(new Date().getDate());
        await updateDoc(cRef, {
          estado: 'activo',
          fechaInstalacion: installDate,
          fechaCorte: keepCutoff || fallbackDay,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } else if (input.action === 'cancel' && user.isAdmin) {
    updates.estado = 'cancelada';
  } else if (input.action === 'update' && user.isAdmin && input.technicianId !== undefined) {
    if (input.technicianId === null) {
      updates.technicianId = null;
      updates.technicianName = null;
      updates.technicianEmail = null;
      updates.estado = 'disponible';
    } else {
      const tSnap = await getDoc(doc(db, 'staff_accounts', String(input.technicianId)));
      if (tSnap.exists()) {
        const tech = mapStaff(tSnap.data());
        updates.technicianId = tech.id;
        updates.technicianName = tech.fullName.slice(0, 120);
        updates.technicianEmail = tech.email.toLowerCase().slice(0, 200);
        if (existing.estado === 'disponible') updates.estado = 'asignada';
      }
    }
  }

  try {
    await updateDoc(ref, updates);
    const updated = await getDoc(ref);
    return { order: mapOrder(updated.data()!) };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `installation_orders/${id}`);
  }
}

// ---------- PAYMENTS & BDV DEMO API ----------

export async function listPayments(): Promise<{ payments: PaymentRecord[] }> {
  const user = currentSessionUser();
  try {
    const q = user.isAdmin
      ? query(collection(db, 'payments'), limit(200))
      : query(collection(db, 'payments'), where('clientEmail', '==', user.email), limit(100));
    const snap = await getDocs(q);
    const payments = snap.docs
      .map((d) => mapPayment(d.data()))
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.id - a.id);
    return { payments };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }
}

export async function verifyBdvPayment(input: {
  cedula: string;
  referencia: string;
  bancoOrigen: string;
  telefonoOrigen: string;
  metodo: 'pago_movil_bdv' | 'transferencia_bdv';
  tasaTipo?: 'BCV' | 'BINANCE' | 'EURO';
  montoBs: number;
  fechaPago: string;
}) {
  const referencia = input.referencia.trim();
  if (!/^\d{6,12}$/.test(referencia)) {
    throw new HttpLikeError('La referencia BDV debe tener entre 6 y 12 dígitos.', 400);
  }
  const normalizedCed = normalizeCedula(input.cedula);

  // Check duplicate reference
  const dupSnap = await getDocs(
    query(collection(db, 'payments'), where('reference', '==', referencia), limit(1)),
  );
  if (!dupSnap.empty) {
    const dup = mapPayment(dupSnap.docs[0].data());
    throw new HttpLikeError(
      `La referencia ${referencia} ya fue conciliada anteriormente (${dup.bdvTransactionId}).`,
      409,
      {
        bdvPayload: {
          code: '94',
          status: 'DUPLICADO',
          reference: referencia,
          message: 'Operación ya procesada por Banco de Venezuela.',
        },
      },
    );
  }

  const clientSnap = await getDocs(
    query(collection(db, 'clients'), where('cedula', '==', normalizedCed), limit(1)),
  );
  if (clientSnap.empty) {
    throw new HttpLikeError(`No existe un cliente registrado con la cédula ${normalizedCed}.`, 404);
  }
  const clientDoc = clientSnap.docs[0];
  const client = clientDoc.data();

  let planName = 'Plan Internet';
  if (client.planId) {
    const pSnap = await getDoc(doc(db, 'internet_plans', String(client.planId)));
    if (pSnap.exists()) planName = String(pSnap.data().name || planName);
  }

  // Simulated BDV network check
  await new Promise((resolve) => setTimeout(resolve, 450));

  if (referencia.endsWith('000')) {
    throw new HttpLikeError(
      'Banco de Venezuela rechazó la conciliación: referencia no encontrada en el corte bancario.',
      422,
      {
        bdvPayload: {
          code: '05',
          status: 'NO_ENCONTRADO',
          reference: referencia,
          bankOrigin: input.bancoOrigen,
          amountBs: input.montoBs,
          checkedAt: new Date().toISOString(),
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
  const paymentId = nextNumericId();
  const txDocId = paymentId + 1;

  const recurringCutoffDay =
    normalizeCutoffValue(String(client.fechaCorte || '')) ||
    normalizeCutoffValue(input.fechaPago) ||
    String(new Date().getDate());
  const nextCutoffDate = getNextCutoffDate(recurringCutoffDay, input.fechaPago, true) || recurringCutoffDay;
  const nextCutoffLabel = getNextCutoffLabel(recurringCutoffDay, input.fechaPago, true);
  const newSaldo = Math.max(0, Number((Number(client.saldoUsd || 0) - amountUsd).toFixed(2)));

  const paymentPayload = {
    id: paymentId,
    clientId: Number(client.id),
    clientEmail: String(client.email || ''),
    cedula: String(client.cedula),
    clientName: `${String(client.nombre || '')} ${String(client.apellido || '')}`.trim().slice(0, 180),
    planName: planName.slice(0, 120),
    amountUsd,
    amountBs,
    exchangeRateUsed: rateUsed,
    rateType: tasaTipo,
    method: input.metodo,
    reference: referencia,
    bankOrigin: input.bancoOrigen.slice(0, 10),
    phoneOrigin: input.telefonoOrigen.slice(0, 32),
    bdvStatus: 'confirmado',
    bdvResponseCode: '00',
    bdvTransactionId: txId,
    paidAt: input.fechaPago,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'payments', String(paymentId)), paymentPayload);
  batch.set(doc(db, 'transactions', String(txDocId)), {
    id: txDocId,
    type: 'ingreso',
    category: 'Pago BDV Conciliado',
    description: `Confirmación automática BDV — ${paymentPayload.clientName} (${paymentPayload.cedula})`.slice(0, 300),
    amountUsd,
    amountBs,
    reference: referencia,
    date: input.fechaPago,
    paymentId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(clientDoc.ref, {
    estado: 'activo',
    ultimoPago: input.fechaPago,
    fechaCorte: recurringCutoffDay,
    saldoUsd: newSaldo,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
  }

  return {
    payment: mapPayment({ ...paymentPayload, createdAt: new Date().toISOString() }),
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

// ---------- TRANSACTIONS ----------

export async function listTransactions(typeFilter?: string): Promise<{ transactions: FinancialTransaction[] }> {
  try {
    const snap = await getDocs(query(collection(db, 'transactions'), limit(1000)));
    let transactions = snap.docs
      .map((d) => mapTransaction(d.data()))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    if (typeFilter === 'ingreso' || typeFilter === 'egreso') {
      transactions = transactions.filter((t) => t.type === typeFilter);
    }
    return { transactions };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transactions');
  }
}

export async function createTransaction(input: {
  type: 'ingreso' | 'egreso';
  category: string;
  description: string;
  amountUsd: number;
  reference?: string;
  date: string;
}) {
  if (!(input.amountUsd > 0) || input.category.trim().length < 2 || input.description.trim().length < 2) {
    throw new HttpLikeError('Verifica los datos del movimiento.', 400);
  }
  const rates = await getLatestRates(false);
  const id = nextNumericId();
  const payload = {
    id,
    type: input.type,
    category: input.category.trim().slice(0, 100),
    description: input.description.trim().slice(0, 300),
    amountUsd: Number(input.amountUsd.toFixed(2)),
    amountBs: Number((input.amountUsd * rates.bcvUsd).toFixed(2)),
    reference: (input.reference?.trim() ?? '').slice(0, 64),
    date: input.date.slice(0, 32),
    paymentId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'transactions', String(id)), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transactions/${id}`);
  }

  return { transaction: mapTransaction(payload) };
}

export async function deleteTransaction(id: number): Promise<{ ok: true }> {
  try {
    await deleteDoc(doc(db, 'transactions', String(id)));
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `transactions/${id}`);
  }
}

// ---------- CLIENT PROFILE ----------

export async function getClientProfile() {
  const user = currentSessionUser();
  try {
    const q = user.isAdmin
      ? query(collection(db, 'clients'), limit(1))
      : query(collection(db, 'clients'), where('email', '==', user.email), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new HttpLikeError('No se encontró un perfil de cliente asociado a esta cuenta.', 404);
    }
    const c = snap.docs[0].data();
    const clientId = Number(c.id);
    const [rate, pSnap, oSnap, planSnap] = await Promise.all([
      getLatestRates(true),
      getDocs(
        query(collection(db, 'payments'), where('clientEmail', '==', String(c.email || '')), limit(50)),
      ),
      getDocs(
        query(
          collection(db, 'installation_orders'),
          where('clientEmail', '==', String(c.email || '')),
          limit(5),
        ),
      ),
      c.planId ? getDoc(doc(db, 'internet_plans', String(c.planId))) : Promise.resolve(null),
    ]);

    const plan = planSnap && planSnap.exists() ? mapPlan(planSnap.data()) : null;
    const payments = pSnap.docs
      .map((d) => mapPayment(d.data()))
      .filter((p) => p.clientId === clientId)
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
    const installationOrder = oSnap.empty ? null : mapOrder(oSnap.docs[0].data());

    return {
      profile: {
        id: clientId,
        nombre: String(c.nombre ?? ''),
        apellido: String(c.apellido ?? ''),
        cedula: String(c.cedula ?? ''),
        email: String(c.email ?? ''),
        direccion: String(c.direccion ?? ''),
        telefono: String(c.telefono ?? ''),
        fechaInstalacion: String(c.fechaInstalacion ?? ''),
        fechaCorte: String(c.fechaCorte ?? ''),
        estado: (c.estado as ClientRecord['estado']) ?? 'activo',
        mustChangePassword: Boolean(c.mustChangePassword ?? false),
        saldoUsd: Number(c.saldoUsd ?? 0),
        ultimoPago: c.ultimoPago ? String(c.ultimoPago) : null,
        planName: plan?.name ?? null,
        planSpeedMbps: plan?.speedMbps ?? null,
        planPriceUsd: plan?.priceUsd ?? null,
        planDescription: plan?.description ?? null,
      },
      rate,
      payments,
      installationOrder,
    };
  } catch (err) {
    if (err instanceof HttpLikeError) throw err;
    handleFirestoreError(err, OperationType.GET, 'client_profile');
  }
}

// ---------- SETTINGS (STATS, DEMO SEED, PURGE, JSON BACKUP) ----------

export async function getSettingsStats() {
  try {
    const [clientsSnap, plansSnap, ordersSnap, paymentsSnap, txSnap, emailsSnap, staffSnap, flagSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'clients'), limit(2500))),
        getDocs(query(collection(db, 'internet_plans'), limit(100))),
        getDocs(query(collection(db, 'installation_orders'), limit(500))),
        getDocs(query(collection(db, 'payments'), limit(1000))),
        getDocs(query(collection(db, 'transactions'), limit(1500))),
        getDocs(query(collection(db, 'email_outbox'), limit(500))),
        getDocs(query(collection(db, 'staff_accounts'), limit(100))),
        getDoc(doc(db, 'app_settings', 'skip_auto_seed')),
      ]);

    const technicians = staffSnap.docs.filter((d) => d.data().role === 'tecnico').length;

    return {
      stats: {
        clients: clientsSnap.size,
        plans: plansSnap.size,
        orders: ordersSnap.size,
        payments: paymentsSnap.size,
        transactions: txSnap.size,
        emails: emailsSnap.size,
        technicians,
      },
      isEmpty:
        clientsSnap.empty && ordersSnap.empty && paymentsSnap.empty && txSnap.empty,
      skipAutoSeed: flagSnap.exists() && flagSnap.data().value === 'true',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'settings_stats');
  }
}

export async function loadDemoDataFirestore(): Promise<{ ok: true; message: string }> {
  const user = currentSessionUser();
  try {
    const [plansSnap, clientsSnap, staffSnap, paymentsSnap, txSnap, ordersSnap, rateSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'internet_plans'), limit(100))),
        getDocs(query(collection(db, 'clients'), limit(200))),
        getDocs(query(collection(db, 'staff_accounts'), limit(50))),
        getDocs(query(collection(db, 'payments'), limit(200))),
        getDocs(query(collection(db, 'transactions'), limit(200))),
        getDocs(query(collection(db, 'installation_orders'), limit(100))),
        getDoc(doc(db, 'exchange_rates', 'current')),
      ]);

    const batch = writeBatch(db);

    // 1. Exchange rates (preserve if already set)
    if (!rateSnap.exists()) {
      batch.set(doc(db, 'exchange_rates', 'current'), {
        id: 1,
        bcvUsd: DEFAULT_BCV_RATE,
        binanceUsdt: DEFAULT_BINANCE_RATE,
        euroVes: DEFAULT_EURO_RATE,
        source: 'BCV / Binance P2P (referencia inicial)',
        updatedBy: user.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Plans (idempotent by name)
    const demoPlans = [
      { id: 101, name: 'Fibra Hogar 100', speedMbps: 100, priceUsd: 25, description: 'Ideal para navegación, redes sociales y streaming HD.' },
      { id: 102, name: 'Fibra Familia 200', speedMbps: 200, priceUsd: 35, description: 'Alta estabilidad para varios equipos, teletrabajo y TV 4K.' },
      { id: 103, name: 'Fibra Plus 300', speedMbps: 300, priceUsd: 45, description: 'Baja latencia simétrica para gaming y videoconferencias.' },
      { id: 104, name: 'Fibra Ultra 500', speedMbps: 500, priceUsd: 65, description: 'Velocidad superior para oficinas, estudios y creadores.' },
      { id: 105, name: 'Fibra Pyme 1000', speedMbps: 1000, priceUsd: 110, description: 'Enlace simétrico prioritario para empresas y comercios.' },
    ];
    const existingPlanNames = new Set(plansSnap.docs.map((d) => String(d.data().name || '').toLowerCase()));
    const availablePlans: Array<{ id: number; name: string; priceUsd: number }> = plansSnap.docs.map(
      (d) => ({ id: Number(d.data().id), name: String(d.data().name), priceUsd: Number(d.data().priceUsd) }),
    );
    for (const p of demoPlans) {
      if (!existingPlanNames.has(p.name.toLowerCase())) {
        batch.set(doc(db, 'internet_plans', String(p.id)), {
          ...p,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        availablePlans.push({ id: p.id, name: p.name, priceUsd: p.priceUsd });
      }
    }

    // 3. Staff technicians (idempotent by username)
    const existingStaffUsernames = new Set(staffSnap.docs.map((d) => String(d.data().username || '').toLowerCase()));
    const demoStaff = [
      { id: 201, username: 'admin', fullName: 'Administrador FIBRACLIENT', email: BOOTSTRAPPED_ADMIN_EMAIL, phone: '0414-8910000', role: 'admin' as const },
      { id: 202, username: 'tecnico1', fullName: 'Carlos Martínez', email: 'tecnico1@fibraclient.com.ve', phone: '0414-8912233', role: 'tecnico' as const },
      { id: 203, username: 'tecnico2', fullName: 'Luis Rodríguez', email: 'tecnico2@fibraclient.com.ve', phone: '0424-9124455', role: 'tecnico' as const },
    ];
    for (const s of demoStaff) {
      if (!existingStaffUsernames.has(s.username)) {
        batch.set(doc(db, 'staff_accounts', String(s.id)), {
          ...s,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 4. Demo clients in Delta Amacuro with recurring cutoff days (1..28)
    const existingCedulas = new Set(clientsSnap.docs.map((d) => String(d.data().cedula || '')));
    const seededClients: Array<{
      id: number;
      nombre: string;
      apellido: string;
      cedula: string;
      email: string;
      direccion: string;
      telefono: string;
      planIdx: number;
      fechaInstalacion: string;
      fechaCorte: string;
      estado: ClientRecord['estado'];
      saldoUsd: number;
      ultimoPago: string | null;
    }> = [
      { id: 301, nombre: 'María', apellido: 'González', cedula: 'V-19452310', email: 'maria.gonzalez@gmail.com', direccion: 'Tucupita · San José · Av. Casacoima, casa 14', telefono: '0414-8911023', planIdx: 1, fechaInstalacion: '2026-04-14', fechaCorte: '14', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-14' },
      { id: 302, nombre: 'José', apellido: 'Ramírez', cedula: 'V-16234890', email: 'jramirez@hotmail.com', direccion: 'Tucupita · Leonardo Ruiz Pineda · Calle 5', telefono: '0424-9123341', planIdx: 2, fechaInstalacion: '2026-05-05', fechaCorte: '5', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-05' },
      { id: 303, nombre: 'Carmen', apellido: 'Herrera', cedula: 'V-20881234', email: 'carmen.herrera@gmail.com', direccion: 'Tucupita · José Vidal Marcano · Sector Centro', telefono: '0412-8456712', planIdx: 0, fechaInstalacion: '2026-06-20', fechaCorte: '20', estado: 'mora', saldoUsd: 25, ultimoPago: '2026-11-20' },
      { id: 304, nombre: 'Pedro', apellido: 'Salazar', cedula: 'V-14990321', email: 'pedro.salazar@gmail.com', direccion: 'Casacoima · Juan Bautista Arismendi · Sierra Imataca', telefono: '0416-7891122', planIdx: 3, fechaInstalacion: '2026-03-10', fechaCorte: '10', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-10' },
      { id: 305, nombre: 'Ana', apellido: 'Mendoza', cedula: 'V-24331098', email: 'ana.mendoza@gmail.com', direccion: 'Tucupita · Argimiro García · Urb. Delfín Mendoza', telefono: '0414-8874410', planIdx: 1, fechaInstalacion: '2026-07-18', fechaCorte: '18', estado: 'mora', saldoUsd: 35, ultimoPago: '2026-11-18' },
      { id: 306, nombre: 'Ricardo', apellido: 'Pérez', cedula: 'V-17654211', email: 'ricardo.perez@gmail.com', direccion: 'Tucupita · Monseñor Argimiro García · Calle Delta', telefono: '0426-5541209', planIdx: 4, fechaInstalacion: '2026-01-02', fechaCorte: '2', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-02' },
      { id: 307, nombre: 'Elena', apellido: 'Morales', cedula: 'V-21776543', email: 'elena.morales@gmail.com', direccion: 'Pedernales · Pedernales · Calle Principal', telefono: '0412-9012234', planIdx: 0, fechaInstalacion: '2026-08-25', fechaCorte: '25', estado: 'suspendido', saldoUsd: 50, ultimoPago: '2026-10-25' },
      { id: 308, nombre: 'Jorge', apellido: 'Castillo', cedula: 'V-23110984', email: 'jorge.castillo@gmail.com', direccion: 'Tucupita · San Rafael · Sector La Horqueta', telefono: '0424-8891020', planIdx: 2, fechaInstalacion: '2026-09-12', fechaCorte: '12', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-12' },
      { id: 309, nombre: 'Sofía', apellido: 'Rivas', cedula: 'V-25901234', email: 'sofia.rivas@gmail.com', direccion: 'Tucupita · Virgen del Valle · Av. Orinoco', telefono: '0414-7765123', planIdx: 1, fechaInstalacion: '2026-12-28', fechaCorte: '28', estado: 'por_instalar', saldoUsd: 0, ultimoPago: null },
      { id: 310, nombre: 'Miguel', apellido: 'Torres', cedula: 'V-18345678', email: 'miguel.torres@gmail.com', direccion: 'Antonio Díaz · Curiapo · Calle Bolívar', telefono: '0416-6654321', planIdx: 0, fechaInstalacion: '2026-10-08', fechaCorte: '8', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-08' },
      { id: 311, nombre: 'Valeria', apellido: 'Suárez', cedula: 'V-26123987', email: 'valeria.suarez@gmail.com', direccion: 'Tucupita · José Vidal Marcano · Carrera 3', telefono: '0424-7712345', planIdx: 3, fechaInstalacion: '2026-12-29', fechaCorte: '15', estado: 'por_instalar', saldoUsd: 0, ultimoPago: null },
      { id: 312, nombre: 'Daniel', apellido: 'Flores', cedula: 'V-15778899', email: 'daniel.flores@gmail.com', direccion: 'Casacoima · Manuel Piar · El Triunfo', telefono: '0414-9001122', planIdx: 2, fechaInstalacion: '2026-02-22', fechaCorte: '22', estado: 'activo', saldoUsd: 0, ultimoPago: '2026-12-22' },
    ];

    const clientMapByCedula = new Map<string, { id: number; name: string; email: string; planName: string; priceUsd: number }>();
    for (const d of clientsSnap.docs) {
      const c = d.data();
      clientMapByCedula.set(String(c.cedula), {
        id: Number(c.id),
        name: `${String(c.nombre)} ${String(c.apellido)}`,
        email: String(c.email),
        planName: 'Plan Fibra',
        priceUsd: 35,
      });
    }

    for (const c of seededClients) {
      const plan = availablePlans[c.planIdx % availablePlans.length];
      if (!existingCedulas.has(c.cedula)) {
        batch.set(doc(db, 'clients', String(c.id)), {
          id: c.id,
          nombre: c.nombre,
          apellido: c.apellido,
          cedula: c.cedula,
          email: c.email,
          direccion: c.direccion,
          telefono: c.telefono,
          planId: plan.id,
          fechaInstalacion: c.fechaInstalacion,
          fechaCorte: c.fechaCorte,
          estado: c.estado,
          mustChangePassword: true,
          tempPasswordPreview: 'FibraDemo26',
          saldoUsd: c.saldoUsd,
          ultimoPago: c.ultimoPago,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        clientMapByCedula.set(c.cedula, {
          id: c.id,
          name: `${c.nombre} ${c.apellido}`,
          email: c.email,
          planName: plan.name,
          priceUsd: plan.priceUsd,
        });
      }
    }

    // 5. Demo installation orders (idempotent by orderCode)
    const existingOrderCodes = new Set(ordersSnap.docs.map((d) => String(d.data().orderCode || '')));
    const demoOrders = [
      { id: 401, orderCode: 'INS-2026-1001', cedula: 'V-25901234', clientName: 'Sofía Rivas', clientEmail: 'sofia.rivas@gmail.com', telefono: '0414-7765123', direccion: 'Tucupita · Virgen del Valle · Av. Orinoco', planName: 'Fibra Familia 200', scheduledDate: '2026-12-30', estado: 'disponible', technicianId: null, technicianName: null, technicianEmail: null, notes: 'Confirmar acceso al techo para tender fibra.', ontSerial: '', signalDbm: '' },
      { id: 402, orderCode: 'INS-2026-1002', cedula: 'V-26123987', clientName: 'Valeria Suárez', clientEmail: 'valeria.suarez@gmail.com', telefono: '0424-7712345', direccion: 'Tucupita · José Vidal Marcano · Carrera 3', planName: 'Fibra Ultra 500', scheduledDate: '2026-12-31', estado: 'asignada', technicianId: 202, technicianName: 'Carlos Martínez', technicianEmail: 'tecnico1@fibraclient.com.ve', notes: 'Cliente requiere router dual band.', ontSerial: '', signalDbm: '' },
      { id: 403, orderCode: 'INS-2026-1003', cedula: 'V-19452310', clientName: 'María González', clientEmail: 'maria.gonzalez@gmail.com', telefono: '0414-8911023', direccion: 'Tucupita · San José · Av. Casacoima, casa 14', planName: 'Fibra Familia 200', scheduledDate: '2026-04-14', estado: 'completada', technicianId: 202, technicianName: 'Carlos Martínez', technicianEmail: 'tecnico1@fibraclient.com.ve', notes: 'Instalación óptima sin novedades.', ontSerial: 'HWTC4920A1', signalDbm: '-18.4 dBm' },
    ];
    for (const o of demoOrders) {
      if (!existingOrderCodes.has(o.orderCode)) {
        const refClient = clientMapByCedula.get(o.cedula);
        batch.set(doc(db, 'installation_orders', String(o.id)), {
          ...o,
          clientId: refClient?.id ?? null,
          completedAt: o.estado === 'completada' ? '2026-04-14T15:30:00Z' : null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 6. Demo BDV payments (idempotent by reference)
    const existingRefs = new Set(paymentsSnap.docs.map((d) => String(d.data().reference || '')));
    const demoPayDefs = [
      { id: 501, cedula: 'V-19452310', ref: '84920144', paidAt: '2026-12-14', bank: '0102', phone: '04148911023', amountUsd: 35 },
      { id: 502, cedula: 'V-16234890', ref: '77412098', paidAt: '2026-12-05', bank: '0134', phone: '04249123341', amountUsd: 45 },
      { id: 503, cedula: 'V-14990321', ref: '66301122', paidAt: '2026-12-10', bank: '0105', phone: '04167891122', amountUsd: 65 },
      { id: 504, cedula: 'V-17654211', ref: '55209981', paidAt: '2026-12-02', bank: '0108', phone: '04265541209', amountUsd: 110 },
      { id: 505, cedula: 'V-23110984', ref: '44981107', paidAt: '2026-12-12', bank: '0102', phone: '04248891020', amountUsd: 45 },
      { id: 506, cedula: 'V-15778899', ref: '33890123', paidAt: '2026-12-22', bank: '0172', phone: '04149001122', amountUsd: 45 },
    ];
    for (const p of demoPayDefs) {
      const refClient = clientMapByCedula.get(p.cedula);
      if (!refClient || existingRefs.has(p.ref)) continue;
      batch.set(doc(db, 'payments', String(p.id)), {
        id: p.id,
        clientId: refClient.id,
        clientEmail: refClient.email,
        cedula: p.cedula,
        clientName: refClient.name,
        planName: refClient.planName,
        amountUsd: p.amountUsd,
        amountBs: Number((p.amountUsd * DEFAULT_BCV_RATE).toFixed(2)),
        exchangeRateUsed: DEFAULT_BCV_RATE,
        rateType: 'BCV',
        method: 'pago_movil_bdv',
        reference: p.ref,
        bankOrigin: p.bank,
        phoneOrigin: p.phone,
        bdvStatus: 'confirmado',
        bdvResponseCode: '00',
        bdvTransactionId: `BDV-${p.paidAt.replace(/-/g, '')}-${p.ref}`,
        paidAt: p.paidAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 7. Financial transactions (6 months)
    if (txSnap.empty) {
      const months = [
        { date: '2026-07-28', ing: 3240, egr: 1480 },
        { date: '2026-08-28', ing: 3680, egr: 1620 },
        { date: '2026-09-28', ing: 4050, egr: 1710 },
        { date: '2026-10-28', ing: 4410, egr: 1850 },
        { date: '2026-11-28', ing: 4890, egr: 1920 },
        { date: '2026-12-22', ing: 5120, egr: 2040 },
      ];
      let txId = 601;
      for (const m of months) {
        batch.set(doc(db, 'transactions', String(txId)), {
          id: txId,
          type: 'ingreso',
          category: 'Mensualidades Fibra',
          description: `Cobranza consolidada de planes (${m.date.slice(0, 7)})`,
          amountUsd: m.ing,
          amountBs: Number((m.ing * DEFAULT_BCV_RATE).toFixed(2)),
          reference: `CIERRE-${m.date.slice(0, 7)}`,
          date: m.date,
          paymentId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        txId++;
        batch.set(doc(db, 'transactions', String(txId)), {
          id: txId,
          type: 'egreso',
          category: 'Operación / Fibra / Nómina',
          description: `Proveedor troncal, insumos FTTH y cuadrillas (${m.date.slice(0, 7)})`,
          amountUsd: m.egr,
          amountBs: Number((m.egr * DEFAULT_BCV_RATE).toFixed(2)),
          reference: `EGR-${m.date.slice(0, 7)}`,
          date: m.date,
          paymentId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        txId++;
      }
    }

    // 8. Clear skip_auto_seed flag & commit atomically (preserve createdAt if doc already exists)
    const flagRef = doc(db, 'app_settings', 'skip_auto_seed');
    const existingFlag = await getDoc(flagRef);
    if (existingFlag.exists()) {
      batch.update(flagRef, {
        value: 'false',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(flagRef, {
        key: 'skip_auto_seed',
        value: 'false',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      ok: true,
      message: 'Datos demo cargados correctamente en Firebase Firestore.',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'load_demo_data');
  }
}

async function deleteAllInCollection(name: string): Promise<void> {
  const snap = await getDocs(query(collection(db, name), limit(500)));
  if (snap.empty) return;
  let batch = writeBatch(db);
  let count = 0;
  for (const d of snap.docs) {
    batch.delete(d.ref);
    count++;
    if (count >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

export async function purgeSystemFirestore(input: {
  confirmText: string;
  scope: 'all' | 'clients' | 'finances' | 'orders';
  includePlans?: boolean;
  includeTechnicians?: boolean;
}): Promise<{ ok: true; message: string }> {
  if (input.confirmText.trim().toUpperCase() !== 'PURGAR') {
    throw new HttpLikeError('Escribe exactamente PURGAR para confirmar.', 400);
  }

  try {
    const flagRef = doc(db, 'app_settings', 'skip_auto_seed');
    const existingFlag = await getDoc(flagRef);
    if (existingFlag.exists()) {
      await updateDoc(flagRef, {
        value: 'true',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(flagRef, {
        key: 'skip_auto_seed',
        value: 'true',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (input.scope === 'clients') {
      await deleteAllInCollection('email_outbox');
      await deleteAllInCollection('payments');
      await deleteAllInCollection('clients');
      return { ok: true, message: 'Se eliminaron todos los clientes, pagos asociados y correos.' };
    }
    if (input.scope === 'finances') {
      await deleteAllInCollection('transactions');
      await deleteAllInCollection('payments');
      return { ok: true, message: 'Se eliminaron todos los movimientos financieros y pagos.' };
    }
    if (input.scope === 'orders') {
      await deleteAllInCollection('installation_orders');
      return { ok: true, message: 'Se eliminaron todas las órdenes de instalación.' };
    }

    await deleteAllInCollection('email_outbox');
    await deleteAllInCollection('transactions');
    await deleteAllInCollection('payments');
    await deleteAllInCollection('installation_orders');
    await deleteAllInCollection('clients');
    if (input.includePlans) {
      await deleteAllInCollection('internet_plans');
    }
    if (input.includeTechnicians) {
      const snap = await getDocs(query(collection(db, 'staff_accounts'), limit(200)));
      const batch = writeBatch(db);
      let any = false;
      for (const d of snap.docs) {
        if (d.data().role === 'tecnico') {
          batch.delete(d.ref);
          any = true;
        }
      }
      if (any) await batch.commit();
    }

    return { ok: true, message: 'Sistema purgado correctamente en Firebase Firestore.' };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'purge_system');
  }
}

export async function exportJsonBackup(): Promise<string> {
  try {
    const names = [
      'internet_plans',
      'staff_accounts',
      'clients',
      'installation_orders',
      'payments',
      'transactions',
      'exchange_rates',
      'email_outbox',
    ];
    const backup: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      source: 'FIBRACLIENT Firebase Firestore',
    };
    for (const n of names) {
      const snap = await getDocs(query(collection(db, n), limit(1500)));
      backup[n] = snap.docs.map((d) => ({ _docId: d.id, ...d.data() }));
    }
    return JSON.stringify(backup, null, 2);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'export_backup');
  }
}
