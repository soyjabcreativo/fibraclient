import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';

export type SessionRole = 'admin' | 'tecnico' | 'cliente';

export interface SessionPayload {
  role: SessionRole;
  userId: number;
  identifier: string; // username for staff, cedula for client, email for firebase admin
  fullName: string;
  email: string;
  authProvider: 'credentials' | 'firebase';
  exp: number;
}

export interface AuthRequest extends Request {
  session?: SessionPayload;
}

function getSigningSecret(): string {
  const configured =
    process.env['SESSION_SECRET'] ||
    process.env['SUPABASE_JWT_SECRET'] ||
    process.env['SQL_PASSWORD'] ||
    process.env['DATABASE_URL'] ||
    process.env['POSTGRES_URL'] ||
    '';
  if (configured) {
    return crypto.createHash('sha256').update(`fibraclient:${configured}`).digest('hex');
  }
  return crypto.createHash('sha256').update('fibraclient-ephemeral-local-dev-key').digest('hex');
}

export function createSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlHours = 24): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function verifyFirebaseToken(token: string) {
  return adminAuth.verifyIdToken(token);
}

export function requireRole(...allowedRoles: SessionRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesión requerida. Inicia sesión nuevamente.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Token inválido o expirado. Inicia sesión nuevamente.' });
      return;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(session.role)) {
      res.status(403).json({ error: 'No tienes permisos para acceder a este recurso.' });
      return;
    }

    req.session = session;
    next();
  };
}
