import { auth } from './firebase.ts';
import {
  demoChangePassword,
  demoGetClientProfile,
  demoListOrders,
  demoUpdateOrder,
  demoVerifyBdvPayment,
  loginDemoPortal,
} from './demo-session.ts';
import {
  createClient,
  createOrder,
  createPlan,
  createStaff,
  createTransaction,
  deleteClient,
  deletePlan,
  deleteTransaction,
  exportClientsList,
  getClientProfile,
  getDashboardSummary,
  getLatestRates,
  getSettingsStats,
  importClientsBulk,
  listClients,
  listEmails,
  listOrders,
  listPayments,
  listPlans,
  listStaff,
  listTransactions,
  loadDemoDataFirestore,
  purgeSystemFirestore,
  refreshRates,
  resetClientPassword,
  syncFirebaseSession,
  updateClient,
  updateOrder,
  updatePlan,
  updateRatesManual,
  verifyBdvPayment,
} from './firestore-service.ts';

const TOKEN_KEY = 'fibraclient_session_token';
const USER_KEY = 'fibraclient_session_user';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredSession(token: string, user: unknown): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredUser<T>(): T | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function isDemoSession(): boolean {
  const token = getStoredToken();
  return Boolean(token && token.startsWith('demo-'));
}

function parseBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'https://fibraclient.local');
  const pathname = parsedUrl.pathname;
  const body = parseBody(options.body);
  const demo = isDemoSession();

  // Auth
  if (pathname === '/api/auth/me' && method === 'GET') {
    if (demo) {
      const stored = getStoredUser();
      if (stored) return { user: stored } as T;
    }
    if (!auth.currentUser) {
      throw Object.assign(new Error('No autenticado.'), { status: 401 });
    }
    const user = await syncFirebaseSession(auth.currentUser);
    return { user } as T;
  }
  if (pathname === '/api/auth/firebase' && method === 'POST') {
    if (!auth.currentUser) {
      throw Object.assign(new Error('No autenticado con Google.'), { status: 401 });
    }
    const user = await syncFirebaseSession(auth.currentUser);
    const token = await auth.currentUser.getIdToken();
    return { token, user } as T;
  }
  if (pathname === '/api/auth/login' && method === 'POST') {
    const portal = String(body.portal ?? '');
    if (portal === 'tecnico' || portal === 'cliente') {
      return loginDemoPortal(
        portal,
        String(body.identifier ?? ''),
        String(body.password ?? ''),
      ) as T;
    }
    throw Object.assign(
      new Error('El panel de administración ingresa con Google (Firebase Auth). Pulsa "Continuar con Google".'),
      { status: 400 },
    );
  }
  if (pathname === '/api/auth/change-password' && method === 'POST') {
    if (demo) {
      return demoChangePassword(
        String(body.currentPassword ?? ''),
        String(body.newPassword ?? ''),
      ) as T;
    }
    throw Object.assign(
      new Error('Tu sesión usa Google / Firebase Authentication; gestiona tu contraseña desde tu cuenta de Google.'),
      { status: 400 },
    );
  }

  // Exchange rates
  if (pathname === '/api/rates' && method === 'GET') {
    return { rate: await getLatestRates(true) } as T;
  }
  if (pathname === '/api/rates/refresh' && method === 'POST') {
    return (await refreshRates()) as T;
  }
  if (pathname === '/api/rates' && method === 'PUT') {
    return (await updateRatesManual({
      bcvUsd: Number(body.bcvUsd),
      binanceUsdt: Number(body.binanceUsdt),
      euroVes: Number(body.euroVes),
    })) as T;
  }

  // Dashboard
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    return (await getDashboardSummary()) as T;
  }

  // Plans
  if (pathname === '/api/plans' && method === 'GET') {
    return (await listPlans()) as T;
  }
  if (pathname === '/api/plans' && method === 'POST') {
    return (await createPlan({
      name: String(body.name ?? ''),
      speedMbps: Number(body.speedMbps),
      priceUsd: Number(body.priceUsd),
      description: body.description ? String(body.description) : '',
    })) as T;
  }
  const planMatch = pathname.match(/^\/api\/plans\/(\d+)$/);
  if (planMatch) {
    const id = Number(planMatch[1]);
    if (method === 'PUT') {
      return (await updatePlan(id, body)) as T;
    }
    if (method === 'DELETE') {
      return (await deletePlan(id)) as T;
    }
  }

  // Clients
  if (pathname === '/api/clients/export' && method === 'GET') {
    return (await exportClientsList()) as T;
  }
  if (pathname === '/api/clients/import' && method === 'POST') {
    return (await importClientsBulk((body.rows as Array<Record<string, unknown>>) ?? [])) as T;
  }
  if (pathname === '/api/clients' && method === 'GET') {
    return (await listClients(parsedUrl.searchParams)) as T;
  }
  if (pathname === '/api/clients' && method === 'POST') {
    return (await createClient(body as Parameters<typeof createClient>[0])) as T;
  }
  const clientResetMatch = pathname.match(/^\/api\/clients\/(\d+)\/reset-password$/);
  if (clientResetMatch && method === 'POST') {
    return (await resetClientPassword(Number(clientResetMatch[1]))) as T;
  }
  const clientMatch = pathname.match(/^\/api\/clients\/(\d+)$/);
  if (clientMatch) {
    const id = Number(clientMatch[1]);
    if (method === 'PUT') {
      return (await updateClient(id, body)) as T;
    }
    if (method === 'DELETE') {
      return (await deleteClient(id)) as T;
    }
  }

  // Staff & Emails
  if (pathname === '/api/staff' && method === 'GET') {
    return (await listStaff()) as T;
  }
  if (pathname === '/api/staff' && method === 'POST') {
    return (await createStaff(body as Parameters<typeof createStaff>[0])) as T;
  }
  if (pathname === '/api/emails' && method === 'GET') {
    return (await listEmails()) as T;
  }

  // Installations
  if (pathname === '/api/installations' && method === 'GET') {
    if (demo) return demoListOrders() as T;
    return (await listOrders()) as T;
  }
  if (pathname === '/api/installations' && method === 'POST') {
    return (await createOrder(body as Parameters<typeof createOrder>[0])) as T;
  }
  const orderMatch = pathname.match(/^\/api\/installations\/(\d+)$/);
  if (orderMatch && method === 'PATCH') {
    if (demo) {
      return demoUpdateOrder(
        Number(orderMatch[1]),
        body as Parameters<typeof demoUpdateOrder>[1],
      ) as T;
    }
    return (await updateOrder(Number(orderMatch[1]), body as Parameters<typeof updateOrder>[1])) as T;
  }

  // Payments & BDV Demo API
  if (pathname === '/api/payments' && method === 'GET') {
    return (await listPayments()) as T;
  }
  if (pathname === '/api/bdv/verify' && method === 'POST') {
    if (demo) {
      return (await demoVerifyBdvPayment(
        body as Parameters<typeof demoVerifyBdvPayment>[0],
      )) as T;
    }
    return (await verifyBdvPayment(body as Parameters<typeof verifyBdvPayment>[0])) as T;
  }

  // Transactions
  if (pathname === '/api/transactions' && method === 'GET') {
    return (await listTransactions(parsedUrl.searchParams.get('type') ?? undefined)) as T;
  }
  if (pathname === '/api/transactions' && method === 'POST') {
    return (await createTransaction(body as Parameters<typeof createTransaction>[0])) as T;
  }
  const txMatch = pathname.match(/^\/api\/transactions\/(\d+)$/);
  if (txMatch && method === 'DELETE') {
    return (await deleteTransaction(Number(txMatch[1]))) as T;
  }

  // Client profile
  if (pathname === '/api/client/profile' && method === 'GET') {
    if (demo) return (await demoGetClientProfile()) as T;
    return (await getClientProfile()) as T;
  }

  // Settings
  if (pathname === '/api/settings/stats' && method === 'GET') {
    return (await getSettingsStats()) as T;
  }
  if (pathname === '/api/settings/load-demo' && method === 'POST') {
    return (await loadDemoDataFirestore()) as T;
  }
  if (pathname === '/api/settings/purge' && method === 'POST') {
    return (await purgeSystemFirestore(body as Parameters<typeof purgeSystemFirestore>[0])) as T;
  }

  throw Object.assign(new Error(`Ruta no implementada en Firestore: ${method} ${pathname}`), {
    status: 404,
  });
}

export function fmtUsd(value: number): string {
  return `$${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtBs(value: number): string {
  return `Bs. ${Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtNumber(value: number, decimals = 2): string {
  return Number(value || 0).toLocaleString('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
