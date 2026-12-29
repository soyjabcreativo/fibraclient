import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Firebase Auth synchronized users (Google SSO for Admin)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  role: text('role').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Staff credentials (Administrators & Field Technicians)
export const staffAccounts = pgTable('staff_accounts', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull(), // 'admin' | 'tecnico'
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

// Internet Service Plans
export const internetPlans = pgTable('internet_plans', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  speedMbps: integer('speed_mbps').notNull(),
  priceUsd: doublePrecision('price_usd').notNull(),
  description: text('description').notNull().default(''),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

// ISP Subscribers (built to scale to 1,000+ clients with indexed cédula lookup)
export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  nombre: text('nombre').notNull(),
  apellido: text('apellido').notNull(),
  cedula: text('cedula').notNull().unique(), // Normalized e.g. V-19452310
  email: text('email').notNull(),
  direccion: text('direccion').notNull(),
  telefono: text('telefono').notNull(),
  planId: integer('plan_id').references(() => internetPlans.id, { onDelete: 'set null' }),
  fechaInstalacion: text('fecha_instalacion').notNull().default(''), // YYYY-MM-DD or blank
  fechaCorte: text('fecha_corte').notNull().default(''), // YYYY-MM-DD or blank
  estado: text('estado').notNull().default('activo'), // 'activo' | 'mora' | 'suspendido' | 'por_instalar'
  passwordHash: text('password_hash').notNull(),
  tempPasswordPreview: text('temp_password_preview'), // Cleared when client changes password
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  saldoUsd: doublePrecision('saldo_usd').notNull().default(0),
  ultimoPago: text('ultimo_pago'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Installation & Field Service Orders (Technician Portal)
export const installationOrders = pgTable('installation_orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(), // e.g. INS-2026-0001
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'set null' }),
  clientName: text('client_name').notNull(),
  cedula: text('cedula').notNull(),
  telefono: text('telefono').notNull(),
  direccion: text('direccion').notNull(),
  planName: text('plan_name').notNull(),
  scheduledDate: text('scheduled_date').notNull(), // YYYY-MM-DD
  estado: text('estado').notNull().default('disponible'), // 'disponible' | 'asignada' | 'en_progreso' | 'completada' | 'cancelada'
  technicianId: integer('technician_id').references(() => staffAccounts.id, {
    onDelete: 'set null',
  }),
  technicianName: text('technician_name'),
  notes: text('notes').notNull().default(''),
  ontSerial: text('ont_serial').notNull().default(''),
  signalDbm: text('signal_dbm').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  completedAt: timestamp('completed_at'),
});

// Payments & Banco de Venezuela (BDV) Auto-Reconciliation Logs
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id')
    .references(() => clients.id, { onDelete: 'cascade' })
    .notNull(),
  cedula: text('cedula').notNull(),
  clientName: text('client_name').notNull(),
  planName: text('plan_name').notNull(),
  amountUsd: doublePrecision('amount_usd').notNull(),
  amountBs: doublePrecision('amount_bs').notNull(),
  exchangeRateUsed: doublePrecision('exchange_rate_used').notNull(),
  rateType: text('rate_type').notNull().default('BCV'), // 'BCV' | 'BINANCE' | 'EURO'
  method: text('method').notNull().default('pago_movil_bdv'), // 'pago_movil_bdv' | 'transferencia_bdv' | 'binance_pay' | 'efectivo'
  reference: text('reference').notNull().unique(),
  bankOrigin: text('bank_origin').notNull().default('0102'),
  phoneOrigin: text('phone_origin').notNull().default(''),
  bdvStatus: text('bdv_status').notNull().default('confirmado'), // 'confirmado' | 'pendiente' | 'rechazado'
  bdvResponseCode: text('bdv_response_code').notNull().default('00'),
  bdvTransactionId: text('bdv_transaction_id').notNull().default(''),
  paidAt: text('paid_at').notNull(), // YYYY-MM-DD
  createdAt: timestamp('created_at').defaultNow(),
});

// Financial Ledger: Ingresos & Egresos
export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // 'ingreso' | 'egreso'
  category: text('category').notNull(),
  description: text('description').notNull(),
  amountUsd: doublePrecision('amount_usd').notNull(),
  amountBs: doublePrecision('amount_bs').notNull(),
  reference: text('reference').notNull().default(''),
  date: text('date').notNull(), // YYYY-MM-DD
  paymentId: integer('payment_id').references(() => payments.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow(),
});

// Daily Exchange Rates (BCV, Binance P2P USDT, Euro)
export const exchangeRates = pgTable('exchange_rates', {
  id: serial('id').primaryKey(),
  bcvUsd: doublePrecision('bcv_usd').notNull(),
  binanceUsdt: doublePrecision('binance_usdt').notNull(),
  euroVes: doublePrecision('euro_ves').notNull(),
  source: text('source').notNull().default('Referencia inicial'),
  updatedBy: text('updated_by').notNull().default('sistema'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// System settings (e.g. skip_auto_seed after full purge)
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Simulated Email Outbox for Dynamically Generated Client Passwords
export const emailOutbox = pgTable('email_outbox', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id').references(() => clients.id, { onDelete: 'cascade' }),
  toEmail: text('to_email').notNull(),
  cedula: text('cedula').notNull(),
  subject: text('subject').notNull(),
  bodyPreview: text('body_preview').notNull(),
  status: text('status').notNull().default('enviado_demo'),
  sentAt: timestamp('sent_at').defaultNow(),
});
