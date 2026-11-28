import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import {
  users,
  employees,
  staffSessions,
  defaultAdminPermissions,
  defaultStaffPermissions,
  type EmployeePermissions,
} from '../db/schema.ts';

// Ephemeral fallback secret if SESSION_SECRET is not provided in environment.
// Derive consistently across multi-instance Cloud Run containers when runtime DB env vars exist.
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const getSigningSecret = () => {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const runtimeMaterial = [
    process.env.SQL_PASSWORD || '',
    process.env.SQL_HOST || '',
    process.env.SQL_DB_NAME || '',
  ]
    .filter(Boolean)
    .join(':');
  if (runtimeMaterial) {
    return crypto.createHmac('sha256', runtimeMaterial).update('kiaan-cafe-staff-token').digest('hex');
  }
  return FALLBACK_SECRET;
};

export interface AuthenticatedActor {
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'staff';
  employeeId: number | null;
  permissions: EmployeePermissions;
  authType: 'firebase' | 'staff_token';
}

export interface AuthRequest extends Request {
  actor?: AuthenticatedActor;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

interface StaffTokenPayload {
  employeeId: number;
  username: string;
  role: 'admin' | 'staff';
  exp: number;
}

export function signStaffToken(payload: Omit<StaffTokenPayload, 'exp'>): string {
  const fullPayload: StaffTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24, // 24h session
  };
  const data = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');
  return `emp.${data}.${sig}`;
}

export function verifyStaffToken(token: string): StaffTokenPayload | null {
  if (!token.startsWith('emp.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, data, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as StaffTokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function createStaffSessionToken(
  employeeId: number,
  username: string,
  role: 'admin' | 'staff'
): Promise<string> {
  const token = `emp_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);
  try {
    // Prune expired sessions for this employee cleanly
    await db
      .delete(staffSessions)
      .where(and(eq(staffSessions.employeeId, employeeId), lt(staffSessions.expiresAt, new Date())));
    await db.insert(staffSessions).values({
      tokenHash,
      employeeId,
      expiresAt,
    });
    return token;
  } catch (err) {
    console.warn('Could not persist staff session to DB, falling back to signed token:', err);
    return signStaffToken({ employeeId, username, role });
  }
}

export async function revokeStaffSessionToken(token: string): Promise<void> {
  if (!token || !token.startsWith('emp_')) return;
  try {
    await db.delete(staffSessions).where(eq(staffSessions.tokenHash, hashSessionToken(token)));
  } catch (err) {
    console.warn('Failed to revoke staff session token:', err);
  }
}

async function resolveFirebaseActor(uid: string, email: string, displayName?: string): Promise<AuthenticatedActor> {
  // Check if user already exists
  const existingUsers = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  let userRow = existingUsers[0];

  if (!userRow) {
    // Check if there are any users at all yet -> first user is automatically Admin
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const isFirstUser = (countRows[0]?.count ?? 0) === 0;

    // Check if an employee record already exists with this email
    const matchedEmps = email
      ? await db.select().from(employees).where(eq(employees.email, email)).limit(1)
      : [];
    let emp = matchedEmps[0];

    const assignedRole: 'admin' | 'staff' =
      emp?.role === 'admin' || isFirstUser ? 'admin' : 'staff';

    if (!emp) {
      const insertedEmp = await db
        .insert(employees)
        .values({
          name: displayName || email.split('@')[0] || 'Cafe Manager',
          role: assignedRole,
          email: email || '',
          active: true,
          permissions: assignedRole === 'admin' ? defaultAdminPermissions : defaultStaffPermissions,
        })
        .returning();
      emp = insertedEmp[0];
    }

    const insertedUser = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@kiaancafe.local`,
        name: displayName || emp.name,
        role: assignedRole,
        employeeId: emp.id,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${uid}@kiaancafe.local`,
          name: displayName || emp.name,
        },
      })
      .returning();

    userRow = insertedUser[0];
  }

  let empRow = null;
  if (userRow.employeeId) {
    const emps = await db
      .select()
      .from(employees)
      .where(eq(employees.id, userRow.employeeId))
      .limit(1);
    empRow = emps[0] ?? null;
  }

  const role: 'admin' | 'staff' =
    empRow?.role === 'admin' || userRow.role === 'admin' ? 'admin' : 'staff';

  const permissions: EmployeePermissions =
    role === 'admin'
      ? defaultAdminPermissions
      : (empRow?.permissions ?? defaultStaffPermissions);

  return {
    uid: userRow.uid,
    email: userRow.email,
    name: empRow?.name || userRow.name || userRow.email,
    role,
    employeeId: empRow?.id ?? userRow.employeeId ?? null,
    permissions,
    authType: 'firebase',
  };
}

export async function authenticateBearerToken(token: string): Promise<AuthenticatedActor | null> {
  if (!token) return null;

  if (token.startsWith('emp_')) {
    const tokenHash = hashSessionToken(token);
    const rows = await db
      .select({
        emp: employees,
      })
      .from(staffSessions)
      .innerJoin(employees, eq(staffSessions.employeeId, employees.id))
      .where(and(eq(staffSessions.tokenHash, tokenHash), gt(staffSessions.expiresAt, new Date())))
      .limit(1);

    const emp = rows[0]?.emp;
    if (!emp || !emp.active) return null;
    const role: 'admin' | 'staff' = emp.role === 'admin' ? 'admin' : 'staff';
    return {
      uid: `emp:${emp.id}`,
      email: emp.email || `${emp.username || emp.id}@kiaancafe.local`,
      name: emp.name,
      role,
      employeeId: emp.id,
      permissions: role === 'admin' ? defaultAdminPermissions : (emp.permissions ?? defaultStaffPermissions),
      authType: 'staff_token',
    };
  }

  if (token.startsWith('emp.')) {
    const payload = verifyStaffToken(token);
    if (!payload) return null;
    const empRows = await db
      .select()
      .from(employees)
      .where(eq(employees.id, payload.employeeId))
      .limit(1);
    const emp = empRows[0];
    if (!emp || !emp.active) return null;
    const role: 'admin' | 'staff' = emp.role === 'admin' ? 'admin' : 'staff';
    return {
      uid: `emp:${emp.id}`,
      email: emp.email || `${emp.username || emp.id}@kiaancafe.local`,
      name: emp.name,
      role,
      employeeId: emp.id,
      permissions: role === 'admin' ? defaultAdminPermissions : (emp.permissions ?? defaultStaffPermissions),
      authType: 'staff_token',
    };
  }

  const decoded = await adminAuth.verifyIdToken(token);
  return resolveFirebaseActor(
    decoded.uid,
    decoded.email || '',
    typeof decoded.name === 'string' ? decoded.name : undefined
  );
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const actor = await authenticateBearerToken(token);
    if (!actor) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or inactive session' });
    }
    req.actor = actor;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requirePermission = (permKey: keyof EmployeePermissions) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (req.actor.role === 'admin' || req.actor.permissions?.[permKey]) {
      return next();
    }
    return res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
  };
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.actor) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.actor.role === 'admin') {
    return next();
  }
  return res.status(403).json({ error: 'Forbidden: Only Admin can delete bills' });
};
