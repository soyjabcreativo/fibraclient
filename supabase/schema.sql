-- FIBRACLIENT — Esquema PostgreSQL compatible con Supabase
-- Seguro para ejecutar múltiples veces (usa IF NOT EXISTS)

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

-- Compatibilidad si ya se ejecutó una versión anterior del esquema
ALTER TABLE clients ADD COLUMN IF NOT EXISTS temp_password_preview TEXT;
ALTER TABLE clients ALTER COLUMN plan_id DROP NOT NULL;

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
);
