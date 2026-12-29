import crypto from 'node:crypto';

export function normalizeCedula(raw: string): string {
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

export function generateDynamicPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(8);
  let out = 'FC-';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function addOneMonth(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const now = new Date();
    now.setMonth(now.getMonth() + 1);
    return now.toISOString().slice(0, 10);
  }
  const [y, m, d] = parts;
  const next = new Date(Date.UTC(y, m, Math.min(d, 28)));
  return next.toISOString().slice(0, 10);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
