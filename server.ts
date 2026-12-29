import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  appSettings,
  clients,
  emailOutbox,
  exchangeRates,
  installationOrders,
  internetPlans,
  payments,
  staffAccounts,
  transactions,
  users,
} from './src/db/schema.ts';
import { ensureSeedData, loadDemoData } from './src/db/seed.ts';
import {
  createSessionToken,
  requireRole,
  verifyFirebaseToken,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  generateDynamicPassword,
  normalizeCedula,
  todayIso,
} from './src/utils/server-helpers.ts';
import {
  getNextCutoffDate,
  getNextCutoffLabel,
  normalizeCutoffValue,
  parseCutoffDay,
} from './src/lib/cutoff.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

// Lightweight health check for Vercel / Supabase diagnostics (exposes no secrets)
app.get('/api/health', async (_req, res) => {
  try {
    const result = await db.execute(sql`SELECT 1 AS ok`);
    res.json({
      ok: true,
      db: result ? 'connected' : 'unknown',
      runtime: process.env['VERCEL'] ? 'vercel' : 'node',
    });
  } catch (err) {
    console.error('Health check DB error:', err);
    res.status(503).json({
      ok: false,
      db: 'error',
      message: 'No se pudo conectar a PostgreSQL. Revisa las variables de entorno en Vercel.',
    });
  }
});

// Lazy seed middleware — runs only once on first /api/* call, never on server boot
app.use('/api', async (_req, _res, next) => {
  await ensureSeedData();
  next();
});

const DEFAULT_BCV_RATE = 950.05;
const DEFAULT_BINANCE_RATE = 1102.15;
const DEFAULT_EURO_RATE = 1013.56;
const AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
let lastLiveAttemptAt = 0;

async function fetchLiveVenezuelanRates(): Promise<{
  bcvUsd?: number;
  binanceUsdt?: number;
  euroVes?: number;
  source?: string;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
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

async function getLatestRates(allowAutoRefresh = false) {
  const rows = await db
    .select()
    .from(exchangeRates)
    .orderBy(desc(exchangeRates.id))
    .limit(1);

  const current = rows[0] ?? {
    id: 0,
    bcvUsd: DEFAULT_BCV_RATE,
    binanceUsdt: DEFAULT_BINANCE_RATE,
    euroVes: DEFAULT_EURO_RATE,
    source: 'BCV / Binance P2P (referencia actual)',
    updatedBy: 'sistema',
    updatedAt: new Date(),
  };

  if (allowAutoRefresh) {
    const updatedMs = current.updatedAt ? new Date(current.updatedAt).getTime() : 0;
    const isStale = Date.now() - updatedMs > AUTO_REFRESH_INTERVAL_MS;
    const canAttempt = Date.now() - lastLiveAttemptAt > 60_000;
    const looksOutdated = current.bcvUsd < 200;

    if ((isStale || looksOutdated) && canAttempt) {
      lastLiveAttemptAt = Date.now();
      const live = await fetchLiveVenezuelanRates();
      if (live) {
        const [inserted] = await db
          .insert(exchangeRates)
          .values({
            bcvUsd: live.bcvUsd ?? (looksOutdated ? DEFAULT_BCV_RATE : current.bcvUsd),
            binanceUsdt:
              live.binanceUsdt ?? (looksOutdated ? DEFAULT_BINANCE_RATE : current.binanceUsdt),
            euroVes: live.euroVes ?? (looksOutdated ? DEFAULT_EURO_RATE : current.euroVes),
            source: live.source ?? 'Actualización en vivo',
            updatedBy: 'auto-bcv',
          })
          .returning();
        return inserted;
      }
    }
  }

  return current;
}

// ---------- AUTHENTICATION ----------

const loginSchema = z.object({
  portal: z.enum(['admin', 'tecnico', 'cliente']),
  identifier: z.string().min(1),
  password: z.string().min(1),
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ingresa tu usuario/cédula y contraseña.' });
      return;
    }

    const { portal, identifier, password } = parsed.data;
    const trimmedId = identifier.trim();

    if (portal === 'cliente') {
      const normalized = normalizeCedula(trimmedId);
      const [client] = await db
        .select()
        .from(clients)
        .where(eq(clients.cedula, normalized))
        .limit(1);

      if (!client) {
        res.status(401).json({ error: 'Cédula no registrada en FIBRACLIENT.' });
        return;
      }

      const ok = await bcrypt.compare(password, client.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Contraseña incorrecta.' });
        return;
      }

      const token = createSessionToken({
        role: 'cliente',
        userId: client.id,
        identifier: client.cedula,
        fullName: `${client.nombre} ${client.apellido}`,
        email: client.email,
        authProvider: 'credentials',
      });

      res.json({
        token,
        user: {
          role: 'cliente',
          userId: client.id,
          identifier: client.cedula,
          fullName: `${client.nombre} ${client.apellido}`,
          email: client.email,
          mustChangePassword: client.mustChangePassword,
        },
      });
      return;
    }

    // Staff (admin / tecnico)
    const [staff] = await db
      .select()
      .from(staffAccounts)
      .where(
        and(
          eq(staffAccounts.username, trimmedId.toLowerCase()),
          eq(staffAccounts.role, portal),
          eq(staffAccounts.active, true),
        ),
      )
      .limit(1);

    if (!staff) {
      res.status(401).json({ error: 'Usuario o rol inválido.' });
      return;
    }

    const ok = await bcrypt.compare(password, staff.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Contraseña incorrecta.' });
      return;
    }

    const token = createSessionToken({
      role: portal,
      userId: staff.id,
      identifier: staff.username,
      fullName: staff.fullName,
      email: staff.email,
      authProvider: 'credentials',
    });

    res.json({
      token,
      user: {
        role: portal,
        userId: staff.id,
        identifier: staff.username,
        fullName: staff.fullName,
        email: staff.email,
        mustChangePassword: false,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Error al iniciar sesión. Intenta nuevamente.' });
  }
});

// Firebase Auth Google Sign-In for Admin Portal
app.post('/api/auth/firebase', async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    if (!idToken) {
      res.status(400).json({ error: 'Token de Google requerido.' });
      return;
    }

    const decoded = await verifyFirebaseToken(idToken);
    const email = decoded.email ?? '';
    const name = decoded.name ?? email;

    const [syncedUser] = await db
      .insert(users)
      .values({ uid: decoded.uid, email, name, role: 'admin' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, name },
      })
      .returning();

    const token = createSessionToken({
      role: 'admin',
      userId: syncedUser.id,
      identifier: email,
      fullName: name,
      email,
      authProvider: 'firebase',
    });

    res.json({
      token,
      user: {
        role: 'admin',
        userId: syncedUser.id,
        identifier: email,
        fullName: name,
        email,
        mustChangePassword: false,
      },
    });
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'No se pudo validar la sesión de Google.' });
  }
});

app.get('/api/auth/me', requireRole('admin', 'tecnico', 'cliente'), (req: AuthRequest, res) => {
  res.json({ user: req.session });
});

app.post(
  '/api/auth/change-password',
  requireRole('admin', 'tecnico', 'cliente'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });
        return;
      }

      const session = req.session!;
      if (session.authProvider === 'firebase') {
        res.status(400).json({
          error: 'Tu cuenta usa inicio de sesión de Google; gestiona la clave desde Google.',
        });
        return;
      }

      const { currentPassword, newPassword } = parsed.data;
      const newHash = await bcrypt.hash(newPassword, 10);

      if (session.role === 'cliente') {
        const [client] = await db
          .select()
          .from(clients)
          .where(eq(clients.id, session.userId))
          .limit(1);
        if (!client) {
          res.status(404).json({ error: 'Cliente no encontrado.' });
          return;
        }
        const ok = await bcrypt.compare(currentPassword, client.passwordHash);
        if (!ok) {
          res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
          return;
        }
        await db
          .update(clients)
          .set({
            passwordHash: newHash,
            mustChangePassword: false,
            tempPasswordPreview: null,
          })
          .where(eq(clients.id, client.id));
        res.json({ ok: true, message: 'Contraseña actualizada exitosamente.' });
        return;
      }

      const [staff] = await db
        .select()
        .from(staffAccounts)
        .where(eq(staffAccounts.id, session.userId))
        .limit(1);
      if (!staff) {
        res.status(404).json({ error: 'Cuenta no encontrada.' });
        return;
      }
      const ok = await bcrypt.compare(currentPassword, staff.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
        return;
      }
      await db
        .update(staffAccounts)
        .set({ passwordHash: newHash })
        .where(eq(staffAccounts.id, staff.id));
      res.json({ ok: true, message: 'Contraseña actualizada exitosamente.' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'No se pudo actualizar la contraseña.' });
    }
  },
);

// ---------- EXCHANGE RATES (BCV / BINANCE / EURO) ----------

app.get('/api/rates', async (_req, res) => {
  try {
    const rate = await getLatestRates(true);
    res.json({ rate });
  } catch (err) {
    console.error('Get rates error:', err);
    res.status(500).json({ error: 'No se pudieron consultar las tasas de cambio.' });
  }
});

app.post('/api/rates/refresh', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const current = await getLatestRates(false);
    const live = await fetchLiveVenezuelanRates();

    if (!live) {
      res.status(200).json({
        rate: current,
        liveFetched: false,
        message: 'No se pudo conectar al proveedor externo; se mantiene la tasa vigente o edítala manualmente.',
      });
      return;
    }

    const [inserted] = await db
      .insert(exchangeRates)
      .values({
        bcvUsd: live.bcvUsd ?? current.bcvUsd,
        binanceUsdt: live.binanceUsdt ?? current.binanceUsdt,
        euroVes: live.euroVes ?? current.euroVes,
        source: live.source ?? 'Actualización en vivo (ve.dolarapi.com / BCV)',
        updatedBy: req.session?.identifier ?? 'admin',
      })
      .returning();

    res.json({
      rate: inserted,
      liveFetched: true,
      message: 'Tasas BCV, Binance y Euro actualizadas en vivo.',
    });
  } catch (err) {
    console.error('Refresh rates error:', err);
    res.status(500).json({ error: 'Error al actualizar las tasas.' });
  }
});

app.put('/api/rates', requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      bcvUsd: z.number().positive(),
      binanceUsdt: z.number().positive(),
      euroVes: z.number().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ingresa valores numéricos válidos mayores a 0.' });
      return;
    }

    const [inserted] = await db
      .insert(exchangeRates)
      .values({
        bcvUsd: Number(parsed.data.bcvUsd.toFixed(2)),
        binanceUsdt: Number(parsed.data.binanceUsdt.toFixed(2)),
        euroVes: Number(parsed.data.euroVes.toFixed(2)),
        source: 'Actualización manual del administrador',
        updatedBy: req.session?.identifier ?? 'admin',
      })
      .returning();

    res.json({ rate: inserted, message: 'Tasas guardadas correctamente.' });
  } catch (err) {
    console.error('Update rates error:', err);
    res.status(500).json({ error: 'No se pudieron guardar las tasas.' });
  }
});

// ---------- PLANS ----------

app.get('/api/plans', async (_req, res) => {
  try {
    const rows = await db.select().from(internetPlans).orderBy(internetPlans.priceUsd);
    res.json({ plans: rows });
  } catch (err) {
    console.error('Get plans error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los planes.' });
  }
});

app.post('/api/plans', requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      speedMbps: z.number().int().positive(),
      priceUsd: z.number().positive(),
      description: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica los datos del plan.' });
      return;
    }
    const [created] = await db
      .insert(internetPlans)
      .values({
        name: parsed.data.name.trim(),
        speedMbps: parsed.data.speedMbps,
        priceUsd: parsed.data.priceUsd,
        description: parsed.data.description?.trim() ?? '',
      })
      .returning();
    res.status(201).json({ plan: created });
  } catch (err) {
    console.error('Create plan error:', err);
    res.status(500).json({ error: 'No se pudo crear el plan (verifica que el nombre no exista).' });
  }
});

app.put('/api/plans/:id', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id || Number.isNaN(id)) {
      res.status(400).json({ error: 'ID de plan inválido.' });
      return;
    }

    const schema = z.object({
      name: z.string().min(2).optional(),
      speedMbps: z.number().int().positive().optional(),
      priceUsd: z.number().positive().optional(),
      description: z.string().optional(),
      active: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica los datos del plan (velocidad y precio mayores a 0).' });
      return;
    }

    const updates: Partial<typeof internetPlans.$inferInsert> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name.trim();
    if (parsed.data.speedMbps !== undefined) updates.speedMbps = parsed.data.speedMbps;
    if (parsed.data.priceUsd !== undefined) updates.priceUsd = Number(parsed.data.priceUsd.toFixed(2));
    if (parsed.data.description !== undefined) updates.description = parsed.data.description.trim();
    if (parsed.data.active !== undefined) updates.active = parsed.data.active;

    const [updated] = await db
      .update(internetPlans)
      .set(updates)
      .where(eq(internetPlans.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Plan no encontrado.' });
      return;
    }
    res.json({ plan: updated });
  } catch (err: unknown) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'Ya existe otro plan con ese nombre.' });
      return;
    }
    console.error('Update plan error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el plan.' });
  }
});

app.delete('/api/plans/:id', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id || Number.isNaN(id)) {
      res.status(400).json({ error: 'ID de plan inválido.' });
      return;
    }

    const [{ totalAssigned }] = await db
      .select({ totalAssigned: count() })
      .from(clients)
      .where(eq(clients.planId, id));

    if (Number(totalAssigned) > 0) {
      res.status(409).json({
        error: `No puedes eliminar este plan porque tiene ${totalAssigned} cliente(s) asignado(s). Puedes desactivarlo o cambiarles el plan primero.`,
      });
      return;
    }

    const [deleted] = await db
      .delete(internetPlans)
      .where(eq(internetPlans.id, id))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: 'Plan no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete plan error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el plan.' });
  }
});

// ---------- DASHBOARD SUMMARY ----------

app.get('/api/dashboard/summary', requireRole('admin'), async (_req, res) => {
  try {
    const [rate, allPlans, statusCounts, orderCounts, allTx, recentPayments] = await Promise.all([
      getLatestRates(true),
      db.select().from(internetPlans),
      db
        .select({ estado: clients.estado, total: count() })
        .from(clients)
        .groupBy(clients.estado),
      db
        .select({ estado: installationOrders.estado, total: count() })
        .from(installationOrders)
        .groupBy(installationOrders.estado),
      db.select().from(transactions).orderBy(transactions.date),
      db.select().from(payments).orderBy(desc(payments.createdAt)).limit(8),
    ]);

    const statusMap = new Map<string, number>();
    let totalClients = 0;
    for (const s of statusCounts) {
      statusMap.set(s.estado, Number(s.total));
      totalClients += Number(s.total);
    }

    const planCounts = await db
      .select({ planId: clients.planId, total: count() })
      .from(clients)
      .groupBy(clients.planId);

    const planDistribution = allPlans.map((p) => {
      const found = planCounts.find((pc) => pc.planId === p.id);
      return {
        name: p.name.replace('Fibra ', ''),
        fullName: p.name,
        clients: found ? Number(found.total) : 0,
        priceUsd: p.priceUsd,
      };
    });

    const monthlyMap = new Map<string, { month: string; label: string; ingresos: number; egresos: number }>();
    const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    let totalIngresos = 0;
    let totalEgresos = 0;
    let mesActualIngresos = 0;
    let mesActualEgresos = 0;
    const currentMonthKey = '2026-12';

    for (const t of allTx) {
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

    const pendingOrders = orderCounts
      .filter((o) => o.estado === 'disponible' || o.estado === 'asignada' || o.estado === 'en_progreso')
      .reduce((acc, o) => acc + Number(o.total), 0);

    res.json({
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
    });
  } catch (err) {
    console.error('Dashboard summary error:', err);
    res.status(500).json({ error: 'No se pudo cargar el resumen financiero.' });
  }
});

// ---------- CLIENTS CRUD + BULK IMPORT/EXPORT ----------

app.get('/api/clients', requireRole('admin'), async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 25)));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const estado = typeof req.query.estado === 'string' ? req.query.estado.trim() : '';
    const planId = req.query.planId ? Number(req.query.planId) : undefined;

    const conditions = [];
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(clients.nombre, pattern),
          ilike(clients.apellido, pattern),
          ilike(clients.cedula, pattern),
          ilike(clients.telefono, pattern),
          ilike(clients.direccion, pattern),
          ilike(clients.email, pattern),
        ),
      );
    }
    if (estado && estado !== 'todos') {
      conditions.push(eq(clients.estado, estado));
    }
    if (planId && !Number.isNaN(planId)) {
      conditions.push(eq(clients.planId, planId));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: count() })
      .from(clients)
      .where(whereClause);

    const rows = await db
      .select({
        id: clients.id,
        nombre: clients.nombre,
        apellido: clients.apellido,
        cedula: clients.cedula,
        email: clients.email,
        direccion: clients.direccion,
        telefono: clients.telefono,
        planId: clients.planId,
        planName: internetPlans.name,
        planPriceUsd: internetPlans.priceUsd,
        planSpeedMbps: internetPlans.speedMbps,
        fechaInstalacion: clients.fechaInstalacion,
        fechaCorte: clients.fechaCorte,
        estado: clients.estado,
        mustChangePassword: clients.mustChangePassword,
        tempPasswordPreview: clients.tempPasswordPreview,
        saldoUsd: clients.saldoUsd,
        ultimoPago: clients.ultimoPago,
        createdAt: clients.createdAt,
      })
      .from(clients)
      .leftJoin(internetPlans, eq(clients.planId, internetPlans.id))
      .where(whereClause)
      .orderBy(desc(clients.id))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      clients: rows,
      pagination: {
        page,
        limit,
        total: Number(total),
        totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
      },
    });
  } catch (err) {
    console.error('List clients error:', err);
    res.status(500).json({ error: 'Error al consultar la lista de clientes.' });
  }
});

app.get('/api/clients/export', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        nombre: clients.nombre,
        apellido: clients.apellido,
        cedula: clients.cedula,
        email: clients.email,
        direccion: clients.direccion,
        telefono: clients.telefono,
        planName: internetPlans.name,
        priceUsd: internetPlans.priceUsd,
        fechaInstalacion: clients.fechaInstalacion,
        fechaCorte: clients.fechaCorte,
        estado: clients.estado,
        saldoUsd: clients.saldoUsd,
        ultimoPago: clients.ultimoPago,
      })
      .from(clients)
      .leftJoin(internetPlans, eq(clients.planId, internetPlans.id))
      .orderBy(clients.id);
    res.json({ clients: rows });
  } catch (err) {
    console.error('Export clients error:', err);
    res.status(500).json({ error: 'No se pudo exportar la lista de clientes.' });
  }
});

const createClientSchema = z.object({
  nombre: z.string().min(1),
  apellido: z.string().min(1),
  cedula: z.string().min(4),
  email: z.string().email().optional().or(z.literal('')),
  direccion: z.string().min(2),
  telefono: z.string().min(5),
  planId: z.number().int().positive(),
  fechaInstalacion: z.string().min(8),
  fechaCorte: z
    .union([z.string(), z.number()])
    .refine(
      (val) => parseCutoffDay(val) !== null,
      'Selecciona un día de corte válido (1 al 31).',
    ),
  estado: z.enum(['activo', 'mora', 'suspendido', 'por_instalar']).optional(),
  crearOrdenInstalacion: z.boolean().optional(),
});

app.post('/api/clients', requireRole('admin'), async (req, res) => {
  try {
    const parsed = createClientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica que todos los campos obligatorios sean válidos.' });
      return;
    }

    const d = parsed.data;
    const cedula = normalizeCedula(d.cedula);
    const [plan] = await db
      .select()
      .from(internetPlans)
      .where(eq(internetPlans.id, d.planId))
      .limit(1);

    if (!plan) {
      res.status(400).json({ error: 'El plan seleccionado no existe.' });
      return;
    }

    const tempPassword = generateDynamicPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 8);
    const email = d.email?.trim() || `${cedula.toLowerCase().replace(/[^a-z0-9]/g, '')}@cliente.fibraclient.com.ve`;
    const estado = d.estado ?? (d.crearOrdenInstalacion ? 'por_instalar' : 'activo');

    const [created] = await db
      .insert(clients)
      .values({
        nombre: d.nombre.trim(),
        apellido: d.apellido.trim(),
        cedula,
        email,
        direccion: d.direccion.trim(),
        telefono: d.telefono.trim(),
        planId: plan.id,
        fechaInstalacion: d.fechaInstalacion,
        fechaCorte: normalizeCutoffValue(d.fechaCorte),
        estado,
        passwordHash,
        tempPasswordPreview: tempPassword,
        mustChangePassword: true,
        saldoUsd: estado === 'mora' ? plan.priceUsd : 0,
      })
      .returning();

    // Log simulated email dispatch with dynamic credentials
    await db.insert(emailOutbox).values({
      clientId: created.id,
      toEmail: email,
      cedula,
      subject: 'Bienvenido a FIBRACLIENT — Credenciales de acceso al portal',
      bodyPreview: `Hola ${created.nombre} ${created.apellido}, tu servicio (${plan.name}) fue registrado. Usuario: ${cedula} · Contraseña temporal: ${tempPassword}. Ingresa al portal de clientes para cambiarla cuando desees.`,
      status: 'enviado_demo',
    });

    let createdOrder = null;
    if (d.crearOrdenInstalacion) {
      const orderCode = `INS-${new Date().getFullYear()}-${String(1000 + created.id)}`;
      const [order] = await db
        .insert(installationOrders)
        .values({
          orderCode,
          clientId: created.id,
          clientName: `${created.nombre} ${created.apellido}`,
          cedula,
          telefono: created.telefono,
          direccion: created.direccion,
          planName: plan.name,
          scheduledDate: d.fechaInstalacion,
          estado: 'disponible',
          notes: 'Orden generada automáticamente al registrar al cliente.',
        })
        .returning();
      createdOrder = order;
    }

    res.status(201).json({
      client: { ...created, planName: plan.name, planPriceUsd: plan.priceUsd },
      generatedPassword: tempPassword,
      emailSentTo: email,
      order: createdOrder,
    });
  } catch (err: unknown) {
    const pgCode = (err as { code?: string; cause?: { code?: string } })?.code
      ?? (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'Ya existe un cliente registrado con esa cédula.' });
      return;
    }
    console.error('Create client error:', err);
    res.status(500).json({ error: 'No se pudo registrar el cliente.' });
  }
});

app.put('/api/clients/:id', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id || Number.isNaN(id)) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const schema = z.object({
      nombre: z.string().min(1).optional(),
      apellido: z.string().min(1).optional(),
      email: z.string().min(3).optional(),
      direccion: z.string().min(2).optional(),
      telefono: z.string().min(5).optional(),
      planId: z.number().int().positive().optional(),
      fechaInstalacion: z.string().min(8).optional(),
      fechaCorte: z
        .union([z.string(), z.number()])
        .refine(
          (val) => parseCutoffDay(val) !== null,
          'Día de corte inválido (1 al 31).',
        )
        .optional(),
      estado: z.enum(['activo', 'mora', 'suspendido', 'por_instalar']).optional(),
      saldoUsd: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para actualizar.' });
      return;
    }

    const { fechaCorte, ...rest } = parsed.data;
    const updatePayload = {
      ...rest,
      ...(fechaCorte !== undefined
        ? { fechaCorte: normalizeCutoffValue(fechaCorte) }
        : {}),
    };

    const [updated] = await db
      .update(clients)
      .set(updatePayload)
      .where(eq(clients.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }
    res.json({ client: updated });
  } catch (err) {
    console.error('Update client error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el cliente.' });
  }
});

app.delete('/api/clients/:id', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(clients).where(eq(clients.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete client error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el cliente.' });
  }
});

app.post('/api/clients/:id/reset-password', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [client] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
    if (!client) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }
    const newTemp = generateDynamicPassword();
    const hash = await bcrypt.hash(newTemp, 8);
    await db
      .update(clients)
      .set({
        passwordHash: hash,
        tempPasswordPreview: newTemp,
        mustChangePassword: true,
      })
      .where(eq(clients.id, id));

    await db.insert(emailOutbox).values({
      clientId: client.id,
      toEmail: client.email,
      cedula: client.cedula,
      subject: 'FIBRACLIENT — Nueva contraseña temporal generada',
      bodyPreview: `Hola ${client.nombre}, se ha restablecido tu clave. Usuario: ${client.cedula} · Nueva contraseña temporal: ${newTemp}.`,
      status: 'enviado_demo',
    });

    res.json({ ok: true, generatedPassword: newTemp, emailSentTo: client.email });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'No se pudo generar nueva contraseña.' });
  }
});

// Bulk CSV / Excel Import (supports 1,000+ rows cleanly)
app.post('/api/clients/import', requireRole('admin'), async (req, res) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      res.status(400).json({ error: 'El archivo no contiene registros para importar.' });
      return;
    }
    if (rows.length > 2500) {
      res.status(400).json({ error: 'Máximo 2.500 registros por carga.' });
      return;
    }

    const plansList = await db.select().from(internetPlans);

    let inserted = 0;
    let skipped = 0;
    let unmatchedFieldsCount = 0;
    const errors: Array<{ row: number; reason: string }> = [];
    const emailBatch: Array<typeof emailOutbox.$inferInsert> = [];

    // Pre-hash rows cleanly while NEVER fabricating missing or unmatched values
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] as Record<string, unknown>;
      const getVal = (keys: string[]) => {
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

      const nombre = getVal(['nombre', 'nombres', 'first name', 'name', 'cliente']);
      const apellido = getVal(['apellido', 'apellidos', 'last name']);
      const rawCedula = getVal(['cedula', 'dni', 'rif', 'documento', 'ci']);
      const direccion = getVal(['direccion', 'address', 'sector', 'ubicacion']);
      const telefono = getVal(['telefono', 'phone', 'celular', 'tlf', 'movil', 'whatsapp']);
      const emailRaw = getVal(['email', 'correo', 'mail', 'correo electronico']);
      const planText = getVal(['plan adquirido', 'plan', 'servicio', 'velocidad']);
      const fechaInstalacion = getVal([
        'fecha de instalacion',
        'fecha instalacion',
        'instalacion',
      ]);
      const fechaCorteRaw = getVal([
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
      const estadoRaw = getVal(['estado', 'status', 'estatus']).toLowerCase();

      if (!rawCedula) {
        errors.push({ row: i + 2, reason: 'Falta la columna o valor de CEDULA' });
        continue;
      }

      const cedula = normalizeCedula(rawCedula);
      const cleanEmail = emailRaw && emailRaw.includes('@') ? emailRaw : '';

      // Match plan strictly if provided; otherwise leave NULL (blank) rather than inventing one
      let matchedPlan: (typeof plansList)[number] | null = null;
      if (planText) {
        const planDigits = planText.replace(/\D/g, '');
        matchedPlan =
          plansList.find(
            (p) =>
              p.name.toLowerCase().includes(planText.toLowerCase()) ||
              (planDigits && String(p.speedMbps) === planDigits),
          ) ?? null;
        if (!matchedPlan) unmatchedFieldsCount++;
      }

      let estado: 'activo' | 'mora' | 'suspendido' | 'por_instalar' = 'activo';
      if (estadoRaw.includes('mora') || estadoRaw.includes('pend')) estado = 'mora';
      else if (estadoRaw.includes('susp') || estadoRaw.includes('cort')) estado = 'suspendido';
      else if (estadoRaw.includes('instal')) estado = 'por_instalar';

      const tempPassword = generateDynamicPassword();
      const passwordHash = await bcrypt.hash(tempPassword, 6);

      try {
        const result = await db
          .insert(clients)
          .values({
            nombre,
            apellido,
            cedula,
            email: cleanEmail,
            direccion,
            telefono,
            planId: matchedPlan ? matchedPlan.id : null,
            fechaInstalacion,
            fechaCorte,
            estado,
            passwordHash,
            tempPasswordPreview: tempPassword,
            mustChangePassword: true,
            saldoUsd: 0,
          })
          .onConflictDoNothing({ target: clients.cedula })
          .returning({ id: clients.id });

        if (result[0]) {
          inserted++;
          // Only record simulated email dispatch if client actually provided a valid email
          if (cleanEmail && emailBatch.length < 50) {
            emailBatch.push({
              clientId: result[0].id,
              toEmail: cleanEmail,
              cedula,
              subject: 'Bienvenido a FIBRACLIENT — Credenciales de acceso',
              bodyPreview: `Hola ${nombre || cedula}, tu cuenta fue importada${matchedPlan ? ` con el plan ${matchedPlan.name}` : ''}. Usuario: ${cedula} · Contraseña temporal: ${tempPassword}.`,
              status: 'enviado_demo',
            });
          }
        } else {
          skipped++;
        }
      } catch (rowErr) {
        console.error('Import row error:', rowErr);
        errors.push({ row: i + 2, reason: 'Error al guardar registro' });
      }
    }

    if (emailBatch.length > 0) {
      await db.insert(emailOutbox).values(emailBatch);
    }

    res.json({
      inserted,
      skipped,
      unmatchedFieldsCount,
      errors: errors.slice(0, 20),
      totalProcessed: rows.length,
    });
  } catch (err) {
    console.error('Bulk import error:', err);
    res.status(500).json({ error: 'Error al procesar la importación masiva.' });
  }
});

// ---------- EMAIL OUTBOX (DYNAMIC CREDENTIALS AUDIT) ----------

app.get('/api/emails', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(emailOutbox)
      .orderBy(desc(emailOutbox.sentAt))
      .limit(100);
    res.json({ emails: rows });
  } catch (err) {
    console.error('Get emails error:', err);
    res.status(500).json({ error: 'No se pudo cargar el registro de correos.' });
  }
});

// ---------- STAFF / TECHNICIANS ----------

app.get('/api/staff', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: staffAccounts.id,
        username: staffAccounts.username,
        fullName: staffAccounts.fullName,
        email: staffAccounts.email,
        phone: staffAccounts.phone,
        role: staffAccounts.role,
        active: staffAccounts.active,
        createdAt: staffAccounts.createdAt,
      })
      .from(staffAccounts)
      .orderBy(staffAccounts.role, staffAccounts.fullName);
    res.json({ staff: rows });
  } catch (err) {
    console.error('Get staff error:', err);
    res.status(500).json({ error: 'No se pudo cargar el equipo.' });
  }
});

app.post('/api/staff', requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      username: z.string().min(3),
      password: z.string().min(6),
      fullName: z.string().min(2),
      email: z.string().email(),
      phone: z.string().optional(),
      role: z.enum(['admin', 'tecnico']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica los datos del usuario y contraseña (mín. 6 caracteres).' });
      return;
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const [created] = await db
      .insert(staffAccounts)
      .values({
        username: parsed.data.username.trim().toLowerCase(),
        passwordHash,
        fullName: parsed.data.fullName.trim(),
        email: parsed.data.email.trim(),
        phone: parsed.data.phone?.trim() ?? '',
        role: parsed.data.role,
        active: true,
      })
      .returning({
        id: staffAccounts.id,
        username: staffAccounts.username,
        fullName: staffAccounts.fullName,
        email: staffAccounts.email,
        phone: staffAccounts.phone,
        role: staffAccounts.role,
        active: staffAccounts.active,
      });

    res.status(201).json({ member: created });
  } catch (err) {
    console.error('Create staff error:', err);
    res.status(409).json({ error: 'El nombre de usuario ya existe.' });
  }
});

// ---------- INSTALLATION ORDERS (ADMIN + TECHNICIAN PORTAL) ----------

app.get('/api/installations', requireRole('admin', 'tecnico'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(installationOrders)
      .orderBy(desc(installationOrders.createdAt));

    if (req.session!.role === 'tecnico') {
      // Technicians only see available orders or orders assigned to them
      const filtered = rows.filter(
        (o) =>
          o.estado === 'disponible' ||
          o.technicianId === req.session!.userId ||
          o.technicianId === null,
      );
      res.json({ orders: filtered });
      return;
    }

    res.json({ orders: rows });
  } catch (err) {
    console.error('Get installations error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las órdenes de instalación.' });
  }
});

app.post('/api/installations', requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      clientName: z.string().min(2),
      cedula: z.string().min(4),
      telefono: z.string().min(5),
      direccion: z.string().min(3),
      planName: z.string().min(2),
      scheduledDate: z.string().min(8),
      technicianId: z.number().int().positive().nullable().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Completa los datos requeridos de la orden.' });
      return;
    }

    let technicianName: string | null = null;
    let estado = 'disponible';
    if (parsed.data.technicianId) {
      const [tech] = await db
        .select()
        .from(staffAccounts)
        .where(eq(staffAccounts.id, parsed.data.technicianId))
        .limit(1);
      if (tech) {
        technicianName = tech.fullName;
        estado = 'asignada';
      }
    }

    const orderCode = `INS-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 8999))}`;
    const [created] = await db
      .insert(installationOrders)
      .values({
        orderCode,
        clientName: parsed.data.clientName.trim(),
        cedula: normalizeCedula(parsed.data.cedula),
        telefono: parsed.data.telefono.trim(),
        direccion: parsed.data.direccion.trim(),
        planName: parsed.data.planName.trim(),
        scheduledDate: parsed.data.scheduledDate,
        estado,
        technicianId: parsed.data.technicianId ?? null,
        technicianName,
        notes: parsed.data.notes?.trim() ?? '',
      })
      .returning();

    res.status(201).json({ order: created });
  } catch (err) {
    console.error('Create installation error:', err);
    res.status(500).json({ error: 'No se pudo crear la orden de instalación.' });
  }
});

app.patch('/api/installations/:id', requireRole('admin', 'tecnico'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(installationOrders)
      .where(eq(installationOrders.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Orden no encontrada.' });
      return;
    }

    const schema = z.object({
      action: z.enum(['claim', 'start', 'complete', 'cancel', 'update']),
      notes: z.string().optional(),
      ontSerial: z.string().optional(),
      signalDbm: z.string().optional(),
      technicianId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Acción inválida.' });
      return;
    }

    const { action, notes, ontSerial, signalDbm, technicianId } = parsed.data;
    const session = req.session!;
    const updates: Partial<typeof installationOrders.$inferInsert> = {};

    if (notes !== undefined) updates.notes = notes;
    if (ontSerial !== undefined) updates.ontSerial = ontSerial;
    if (signalDbm !== undefined) updates.signalDbm = signalDbm;

    if (action === 'claim') {
      updates.estado = 'asignada';
      updates.technicianId = session.role === 'tecnico' ? session.userId : technicianId ?? existing.technicianId;
      updates.technicianName = session.role === 'tecnico' ? session.fullName : existing.technicianName;
    } else if (action === 'start') {
      updates.estado = 'en_progreso';
      if (session.role === 'tecnico') {
        updates.technicianId = session.userId;
        updates.technicianName = session.fullName;
      }
    } else if (action === 'complete') {
      updates.estado = 'completada';
      updates.completedAt = new Date();
      if (session.role === 'tecnico') {
        updates.technicianId = session.userId;
        updates.technicianName = session.fullName;
      }
      if (existing.clientId) {
        const installDate = todayIso();
        const [existingClient] = await db
          .select({ fechaCorte: clients.fechaCorte })
          .from(clients)
          .where(eq(clients.id, existing.clientId))
          .limit(1);
        const keepCutoff = existingClient?.fechaCorte
          ? normalizeCutoffValue(existingClient.fechaCorte)
          : '';
        const fallbackDay = normalizeCutoffValue(installDate) || String(new Date().getDate());
        await db
          .update(clients)
          .set({
            estado: 'activo',
            fechaInstalacion: installDate,
            fechaCorte: keepCutoff || fallbackDay,
          })
          .where(eq(clients.id, existing.clientId));
      }
    } else if (action === 'cancel' && session.role === 'admin') {
      updates.estado = 'cancelada';
    } else if (action === 'update' && session.role === 'admin' && technicianId !== undefined) {
      if (technicianId === null) {
        updates.technicianId = null;
        updates.technicianName = null;
        updates.estado = 'disponible';
      } else {
        const [tech] = await db
          .select()
          .from(staffAccounts)
          .where(eq(staffAccounts.id, technicianId))
          .limit(1);
        if (tech) {
          updates.technicianId = tech.id;
          updates.technicianName = tech.fullName;
          if (existing.estado === 'disponible') updates.estado = 'asignada';
        }
      }
    }

    const [updated] = await db
      .update(installationOrders)
      .set(updates)
      .where(eq(installationOrders.id, id))
      .returning();

    res.json({ order: updated });
  } catch (err) {
    console.error('Update installation error:', err);
    res.status(500).json({ error: 'No se pudo actualizar la orden.' });
  }
});

// ---------- PAYMENTS & BDV AUTO-CONFIRMATION DEMO API ----------

app.get('/api/payments', requireRole('admin', 'cliente'), async (req: AuthRequest, res) => {
  try {
    if (req.session!.role === 'cliente') {
      const rows = await db
        .select()
        .from(payments)
        .where(eq(payments.clientId, req.session!.userId))
        .orderBy(desc(payments.createdAt));
      res.json({ payments: rows });
      return;
    }

    const rows = await db
      .select()
      .from(payments)
      .orderBy(desc(payments.createdAt))
      .limit(200);
    res.json({ payments: rows });
  } catch (err) {
    console.error('Get payments error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los pagos.' });
  }
});

const bdvVerifySchema = z.object({
  cedula: z.string().min(4),
  referencia: z.string().regex(/^\d{6,12}$/, 'La referencia BDV debe tener entre 6 y 12 dígitos.'),
  bancoOrigen: z.string().min(4).max(4),
  telefonoOrigen: z.string().min(10),
  metodo: z.enum(['pago_movil_bdv', 'transferencia_bdv']),
  tasaTipo: z.enum(['BCV', 'BINANCE', 'EURO']).default('BCV'),
  montoBs: z.number().positive(),
  fechaPago: z.string().min(8),
});

app.post('/api/bdv/verify', requireRole('admin', 'cliente'), async (req: AuthRequest, res) => {
  try {
    const parsed = bdvVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Datos del pago inválidos.' });
      return;
    }

    const d = parsed.data;
    const normalizedCed = normalizeCedula(d.cedula);

    // Ensure clients can only report payments for their own cédula
    if (req.session!.role === 'cliente' && req.session!.identifier !== normalizedCed) {
      res.status(403).json({ error: 'Solo puedes confirmar pagos asociados a tu propia cédula.' });
      return;
    }

    // Check duplicate reference
    const [dup] = await db
      .select()
      .from(payments)
      .where(eq(payments.reference, d.referencia))
      .limit(1);

    if (dup) {
      res.status(409).json({
        error: `La referencia ${d.referencia} ya fue conciliada anteriormente (${dup.bdvTransactionId}).`,
        bdvPayload: {
          code: '94',
          status: 'DUPLICADO',
          reference: d.referencia,
          message: 'Operación ya procesada por Banco de Venezuela.',
        },
      });
      return;
    }

    const [client] = await db
      .select()
      .from(clients)
      .where(eq(clients.cedula, normalizedCed))
      .limit(1);

    if (!client) {
      res.status(404).json({ error: `No existe un cliente registrado con la cédula ${normalizedCed}.` });
      return;
    }

    const plan = client.planId
      ? (
          await db
            .select()
            .from(internetPlans)
            .where(eq(internetPlans.id, client.planId))
            .limit(1)
        )[0]
      : undefined;

    // Simulated BDV API network roundtrip
    await new Promise((resolve) => setTimeout(resolve, 650));

    // Demo rule: references ending in "000" trigger a realistic rejection response
    if (d.referencia.endsWith('000')) {
      res.status(422).json({
        error: 'Banco de Venezuela rechazó la conciliación: referencia no encontrada en el corte bancario.',
        bdvPayload: {
          code: '05',
          status: 'NO_ENCONTRADO',
          reference: d.referencia,
          bankOrigin: d.bancoOrigen,
          amountBs: d.montoBs,
          checkedAt: new Date().toISOString(),
        },
      });
      return;
    }

    const rates = await getLatestRates();
    const rateUsed =
      d.tasaTipo === 'BINANCE'
        ? rates.binanceUsdt
        : d.tasaTipo === 'EURO'
          ? rates.euroVes
          : rates.bcvUsd;

    const amountUsd = Number((d.montoBs / rateUsed).toFixed(2));
    const txId = `BDV-${d.fechaPago.replace(/-/g, '')}-${d.referencia}`;

    const [savedPayment] = await db
      .insert(payments)
      .values({
        clientId: client.id,
        cedula: client.cedula,
        clientName: `${client.nombre} ${client.apellido}`,
        planName: plan?.name ?? 'Plan Internet',
        amountUsd,
        amountBs: Number(d.montoBs.toFixed(2)),
        exchangeRateUsed: rateUsed,
        rateType: d.tasaTipo,
        method: d.metodo,
        reference: d.referencia,
        bankOrigin: d.bancoOrigen,
        phoneOrigin: d.telefonoOrigen,
        bdvStatus: 'confirmado',
        bdvResponseCode: '00',
        bdvTransactionId: txId,
        paidAt: d.fechaPago,
      })
      .returning();

    // Automatically log income in financial ledger
    await db.insert(transactions).values({
      type: 'ingreso',
      category: 'Pago BDV Conciliado',
      description: `Confirmación automática BDV — ${client.nombre} ${client.apellido} (${client.cedula})`,
      amountUsd,
      amountBs: Number(d.montoBs.toFixed(2)),
      reference: d.referencia,
      date: d.fechaPago,
      paymentId: savedPayment.id,
    });

    // Reactivate client while preserving their recurring monthly cutoff day (1–31)
    const recurringCutoffDay =
      normalizeCutoffValue(client.fechaCorte) ||
      normalizeCutoffValue(d.fechaPago) ||
      String(new Date().getDate());
    const nextCutoffDate = getNextCutoffDate(recurringCutoffDay, d.fechaPago, true) || recurringCutoffDay;
    const nextCutoffLabel = getNextCutoffLabel(recurringCutoffDay, d.fechaPago, true);
    const newSaldo = Math.max(0, Number((client.saldoUsd - amountUsd).toFixed(2)));

    await db
      .update(clients)
      .set({
        estado: 'activo',
        ultimoPago: d.fechaPago,
        fechaCorte: recurringCutoffDay,
        saldoUsd: newSaldo,
      })
      .where(eq(clients.id, client.id));

    res.status(201).json({
      payment: savedPayment,
      cutoffDay: recurringCutoffDay,
      newFechaCorte: nextCutoffDate,
      nextCutoffLabel,
      bdvPayload: {
        code: '00',
        status: 'CONCILIADO',
        transactionId: txId,
        reference: d.referencia,
        amountBs: d.montoBs,
        amountUsd,
        rateType: d.tasaTipo,
        rateUsed,
        bankOrigin: d.bancoOrigen,
        message: 'Pago confirmado automáticamente por API Banco de Venezuela (Demo).',
        checkedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('BDV verify error:', err);
    res.status(500).json({ error: 'Error al comunicarse con la API de conciliación BDV.' });
  }
});

// ---------- TRANSACTIONS (INGRESOS Y EGRESOS) ----------

app.get('/api/transactions', requireRole('admin'), async (req, res) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const rows =
      type === 'ingreso' || type === 'egreso'
        ? await db
            .select()
            .from(transactions)
            .where(eq(transactions.type, type))
            .orderBy(desc(transactions.date), desc(transactions.id))
        : await db
            .select()
            .from(transactions)
            .orderBy(desc(transactions.date), desc(transactions.id));

    res.json({ transactions: rows });
  } catch (err) {
    console.error('Get transactions error:', err);
    res.status(500).json({ error: 'Error al consultar movimientos.' });
  }
});

app.post('/api/transactions', requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      type: z.enum(['ingreso', 'egreso']),
      category: z.string().min(2),
      description: z.string().min(2),
      amountUsd: z.number().positive(),
      reference: z.string().optional(),
      date: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Verifica los datos del movimiento.' });
      return;
    }

    const rates = await getLatestRates();
    const amountBs = Number((parsed.data.amountUsd * rates.bcvUsd).toFixed(2));
    const [created] = await db
      .insert(transactions)
      .values({
        type: parsed.data.type,
        category: parsed.data.category.trim(),
        description: parsed.data.description.trim(),
        amountUsd: Number(parsed.data.amountUsd.toFixed(2)),
        amountBs,
        reference: parsed.data.reference?.trim() ?? '',
        date: parsed.data.date,
      })
      .returning();

    res.status(201).json({ transaction: created });
  } catch (err) {
    console.error('Create transaction error:', err);
    res.status(500).json({ error: 'No se pudo registrar el movimiento.' });
  }
});

app.delete('/api/transactions/:id', requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(transactions).where(eq(transactions.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete transaction error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el movimiento.' });
  }
});

// ---------- CLIENT SELF-SERVICE PROFILE ----------

app.get('/api/client/profile', requireRole('cliente'), async (req: AuthRequest, res) => {
  try {
    const clientId = req.session!.userId;
    const [row] = await db
      .select({
        id: clients.id,
        nombre: clients.nombre,
        apellido: clients.apellido,
        cedula: clients.cedula,
        email: clients.email,
        direccion: clients.direccion,
        telefono: clients.telefono,
        fechaInstalacion: clients.fechaInstalacion,
        fechaCorte: clients.fechaCorte,
        estado: clients.estado,
        mustChangePassword: clients.mustChangePassword,
        saldoUsd: clients.saldoUsd,
        ultimoPago: clients.ultimoPago,
        planName: internetPlans.name,
        planSpeedMbps: internetPlans.speedMbps,
        planPriceUsd: internetPlans.priceUsd,
        planDescription: internetPlans.description,
      })
      .from(clients)
      .leftJoin(internetPlans, eq(clients.planId, internetPlans.id))
      .where(eq(clients.id, clientId))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Perfil no encontrado.' });
      return;
    }

    const [rate, clientPayments, orders] = await Promise.all([
      getLatestRates(true),
      db
        .select()
        .from(payments)
        .where(eq(payments.clientId, clientId))
        .orderBy(desc(payments.createdAt)),
      db
        .select()
        .from(installationOrders)
        .where(eq(installationOrders.clientId, clientId))
        .orderBy(desc(installationOrders.createdAt))
        .limit(1),
    ]);

    res.json({
      profile: row,
      rate,
      payments: clientPayments,
      installationOrder: orders[0] ?? null,
    });
  } catch (err) {
    console.error('Client profile error:', err);
    res.status(500).json({ error: 'No se pudo cargar tu información.' });
  }
});

// ---------- SYSTEM SETTINGS (PURGE / LOAD DEMO / STATS) ----------

app.get('/api/settings/stats', requireRole('admin'), async (_req, res) => {
  try {
    const [
      [{ totalClients }],
      [{ totalPlans }],
      [{ totalOrders }],
      [{ totalPayments }],
      [{ totalTransactions }],
      [{ totalEmails }],
      [{ totalTechs }],
      [skipFlag],
    ] = await Promise.all([
      db.select({ totalClients: count() }).from(clients),
      db.select({ totalPlans: count() }).from(internetPlans),
      db.select({ totalOrders: count() }).from(installationOrders),
      db.select({ totalPayments: count() }).from(payments),
      db.select({ totalTransactions: count() }).from(transactions),
      db.select({ totalEmails: count() }).from(emailOutbox),
      db.select({ totalTechs: count() }).from(staffAccounts).where(eq(staffAccounts.role, 'tecnico')),
      db.select().from(appSettings).where(eq(appSettings.key, 'skip_auto_seed')).limit(1),
    ]);

    res.json({
      stats: {
        clients: Number(totalClients),
        plans: Number(totalPlans),
        orders: Number(totalOrders),
        payments: Number(totalPayments),
        transactions: Number(totalTransactions),
        emails: Number(totalEmails),
        technicians: Number(totalTechs),
      },
      isEmpty:
        Number(totalClients) === 0 &&
        Number(totalOrders) === 0 &&
        Number(totalPayments) === 0 &&
        Number(totalTransactions) === 0,
      skipAutoSeed: skipFlag?.value === 'true',
    });
  } catch (err) {
    console.error('Settings stats error:', err);
    res.status(500).json({ error: 'No se pudieron consultar las estadísticas del sistema.' });
  }
});

app.post('/api/settings/purge', requireRole('admin'), async (req, res) => {
  try {
    const schema = z.object({
      confirmText: z.string(),
      includePlans: z.boolean().optional(),
      includeTechnicians: z.boolean().optional(),
      scope: z.enum(['all', 'clients', 'finances', 'orders']).default('all'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de limpieza inválidos.' });
      return;
    }

    const { confirmText, includePlans, includeTechnicians, scope } = parsed.data;
    if (confirmText.trim().toUpperCase() !== 'PURGAR') {
      res.status(400).json({ error: 'Escribe exactamente PURGAR para confirmar.' });
      return;
    }

    // Prevent auto-seed from refilling fake demo records on refresh
    await db
      .insert(appSettings)
      .values({ key: 'skip_auto_seed', value: 'true' })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: 'true', updatedAt: new Date() },
      });

    if (scope === 'clients') {
      await db.delete(emailOutbox);
      await db.delete(payments);
      await db.delete(clients);
      res.json({ ok: true, message: 'Se eliminaron todos los clientes, pagos asociados y correos.' });
      return;
    }

    if (scope === 'finances') {
      await db.delete(transactions);
      await db.delete(payments);
      res.json({ ok: true, message: 'Se eliminaron todos los movimientos financieros y pagos.' });
      return;
    }

    if (scope === 'orders') {
      await db.delete(installationOrders);
      res.json({ ok: true, message: 'Se eliminaron todas las órdenes de instalación.' });
      return;
    }

    // Full purge: wipe operational tables while preserving admin access
    await db.delete(emailOutbox);
    await db.delete(transactions);
    await db.delete(payments);
    await db.delete(installationOrders);
    await db.delete(clients);

    if (includePlans) {
      await db.delete(internetPlans);
    }
    if (includeTechnicians) {
      await db.delete(staffAccounts).where(eq(staffAccounts.role, 'tecnico'));
    }

    res.json({
      ok: true,
      message: 'Sistema purgado correctamente. Listo para iniciar desde cero.',
    });
  } catch (err) {
    console.error('Purge error:', err);
    res.status(500).json({ error: 'No se pudo completar la purga del sistema.' });
  }
});

app.post('/api/settings/load-demo', requireRole('admin'), async (_req, res) => {
  try {
    await loadDemoData();
    res.json({
      ok: true,
      message: 'Datos demo cargados correctamente (planes, clientes, órdenes, pagos y movimientos).',
    });
  } catch (err) {
    console.error('Load demo error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los datos demo.' });
  }
});

// Downloadable Supabase-compatible SQL Schema endpoint (synced with src/db/schema.ts)
app.get('/api/supabase-schema', requireRole('admin'), (_req, res) => {
  const sqlSchema = `-- FIBRACLIENT — Esquema PostgreSQL compatible con Supabase
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS internet_plans (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  speed_mbps INTEGER NOT NULL,
  price_usd DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_accounts (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('admin', 'tecnico')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clients (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  apellido TEXT NOT NULL,
  cedula TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  direccion TEXT NOT NULL,
  telefono TEXT NOT NULL,
  plan_id INTEGER REFERENCES internet_plans(id) ON DELETE SET NULL,
  fecha_instalacion TEXT NOT NULL DEFAULT '',
  fecha_corte TEXT NOT NULL DEFAULT '', -- Día recurrente del mes (1-31)
  estado TEXT NOT NULL DEFAULT 'activo',
  password_hash TEXT NOT NULL,
  temp_password_preview TEXT,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  saldo_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  ultimo_pago TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clients_cedula ON clients(cedula);
CREATE INDEX IF NOT EXISTS idx_clients_estado ON clients(estado);

CREATE TABLE IF NOT EXISTS installation_orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  cedula TEXT NOT NULL,
  telefono TEXT NOT NULL,
  direccion TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  scheduled_date TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'disponible',
  technician_id INTEGER REFERENCES staff_accounts(id) ON DELETE SET NULL,
  technician_name TEXT,
  notes TEXT NOT NULL DEFAULT '',
  ont_serial TEXT NOT NULL DEFAULT '',
  signal_dbm TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  cedula TEXT NOT NULL,
  client_name TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  amount_usd DOUBLE PRECISION NOT NULL,
  amount_bs DOUBLE PRECISION NOT NULL,
  exchange_rate_used DOUBLE PRECISION NOT NULL,
  rate_type TEXT NOT NULL DEFAULT 'BCV',
  method TEXT NOT NULL DEFAULT 'pago_movil_bdv',
  reference TEXT NOT NULL UNIQUE,
  bank_origin TEXT NOT NULL DEFAULT '0102',
  phone_origin TEXT NOT NULL DEFAULT '',
  bdv_status TEXT NOT NULL DEFAULT 'confirmado',
  bdv_response_code TEXT NOT NULL DEFAULT '00',
  bdv_transaction_id TEXT NOT NULL DEFAULT '',
  paid_at TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('ingreso', 'egreso')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_usd DOUBLE PRECISION NOT NULL,
  amount_bs DOUBLE PRECISION NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  id SERIAL PRIMARY KEY,
  bcv_usd DOUBLE PRECISION NOT NULL,
  binance_usdt DOUBLE PRECISION NOT NULL,
  euro_ves DOUBLE PRECISION NOT NULL,
  source TEXT NOT NULL DEFAULT 'Referencia inicial',
  updated_by TEXT NOT NULL DEFAULT 'sistema',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_outbox (
  id SERIAL PRIMARY KEY,
  client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  to_email TEXT NOT NULL,
  cedula TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_preview TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'enviado_demo',
  sent_at TIMESTAMPTZ DEFAULT NOW()
);`;

  res.setHeader('Content-Type', 'text/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="fibraclient_supabase_schema.sql"');
  res.send(sqlSchema);
});

// Safe error handler for malformed JSON etc.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Error interno del servidor.' });
});

// ---------- VITE / STATIC SERVING ----------

async function startServer() {
  const port = Number(process.env['PORT'] ?? 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // When HMR is disabled in preview, keep @vite/client style/module helpers
    // while preventing futile WebSocket connections to port 24678.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(/await wsTransport\.connect\(handlers\);/g, 'return;')
          .replace(/await wsTransport\.disconnect\(\);/g, 'return;')
          .replace(/wsTransport\.send\(data\);/g, 'return;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`FIBRACLIENT escuchando en http://0.0.0.0:${port}`);
  });
}

if (!process.env['VERCEL']) {
  startServer().catch((err) => {
    console.error('Error al iniciar el servidor:', err);
    process.exit(1);
  });
}

export { app };
export default app;
