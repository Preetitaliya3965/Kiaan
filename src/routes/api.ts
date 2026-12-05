import express, { type Response } from 'express';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  billItems,
  bills,
  cafeTables,
  customers,
  defaultAdminPermissions,
  defaultStaffPermissions,
  employees,
  expenses,
  loyaltyTransactions,
  menuCategories,
  offers,
  orderItems,
  orders,
  otherIncomes,
  payments,
  products,
  type ProductAddon,
  type ProductVariant,
  purchasePayments,
  purchases,
  settings,
  users,
} from '../db/schema.ts';
import { ensureSeeded, seedMenuIfEmpty } from '../db/seed.ts';
import {
  type AuthRequest,
  createStaffSessionToken,
  hashPassword,
  requireAdmin,
  requireAuth,
  requirePermission,
  revokeStaffSessionToken,
  verifyPassword,
} from '../middleware/auth.ts';
import { broadcastSync } from '../realtime/ws.ts';

export const apiRouter = express.Router();

function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getDateDaysAgoIST(days: number): string {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function toISTDateKey(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return getTodayIST();
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 3 * 1024 * 1024) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '';
}

function sanitizeVariants(raw: unknown): ProductVariant[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v.name === 'string' && v.name.trim())
    .map((v) => ({
      name: String(v.name).trim().slice(0, 60),
      price: Math.max(0, round2(Number(v.price || 0))),
    }))
    .slice(0, 20);
}

function sanitizeAddons(raw: unknown): ProductAddon[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a.name === 'string' && a.name.trim())
    .map((a) => ({
      name: String(a.name).trim().slice(0, 60),
      price: Math.max(0, round2(Number(a.price || 0))),
    }))
    .slice(0, 30);
}

async function getSettingsRow() {
  try {
    await ensureSeeded();
  } catch (err) {
    console.warn('ensureSeeded warning in getSettingsRow:', err);
  }
  const fallback = {
    id: 1,
    cafeName: 'KIAAN CAFE',
    tagline: 'A Cozy Kingdom of Flavors',
    address: 'Ground Floor, Via Aroma Piazza, City Center',
    phone: '+91 98765 43210',
    email: 'hello@kiaancafe.in',
    gstin: '',
    fssaiNumber: '',
    logoUrl: '/src/assets/images/kiaan_logo.png',
    defaultTaxRate: '5.00',
    taxEnabled: true,
    taxLabel: 'GST',
    printerPaperWidth: '80mm',
    autoPrintOnLaptop: false,
    billFooterNote: 'Kiaan · Warm Bites. Cozy Vibes.',
    showLogoOnBill: true,
    showGstOnBill: true,
    billPrefix: 'KC',
    loyaltyEnabled: true,
    loyaltyPointsPerBill: 5,
    loyaltyMinBillAmount: '150.00',
    updatedAt: new Date(),
  };
  try {
    const sCols = await getTableColumns('settings');
    const shape: Record<string, any> = {
      id: settings.id,
      cafeName: settings.cafeName,
      tagline: settings.tagline,
      address: settings.address,
      phone: settings.phone,
      email: settings.email,
      gstin: settings.gstin,
      logoUrl: settings.logoUrl,
      defaultTaxRate: settings.defaultTaxRate,
      taxEnabled: settings.taxEnabled,
      taxLabel: settings.taxLabel,
      printerPaperWidth: settings.printerPaperWidth,
      autoPrintOnLaptop: settings.autoPrintOnLaptop,
      billFooterNote: settings.billFooterNote,
      showLogoOnBill: settings.showLogoOnBill,
      showGstOnBill: settings.showGstOnBill,
      billPrefix: settings.billPrefix,
      updatedAt: settings.updatedAt,
    };
    if (sCols.has('fssai_number')) shape.fssaiNumber = settings.fssaiNumber;
    if (sCols.has('loyalty_enabled')) shape.loyaltyEnabled = settings.loyaltyEnabled;
    if (sCols.has('loyalty_points_per_bill')) shape.loyaltyPointsPerBill = settings.loyaltyPointsPerBill;
    if (sCols.has('loyalty_min_bill_amount')) shape.loyaltyMinBillAmount = settings.loyaltyMinBillAmount;
    const rows = await db.select(shape).from(settings).limit(1);
    if (rows[0]) {
      return {
        ...fallback,
        ...rows[0],
      };
    }
  } catch (err) {
    console.warn('Fallback default settings used:', err);
  }
  return fallback;
}

// ============================================================
// PUBLIC AUTH ROUTES (Staff Credentials Login)
// ============================================================
function extractErrorCode(err: any): { code: string; message: string; isTransientConn: boolean } {
  const candidates = [
    err,
    err?.cause,
    ...(Array.isArray(err?.errors) ? err.errors : []),
  ].filter(Boolean);

  let code = '';
  let message = '';
  for (const c of candidates) {
    if (!code && c?.code) code = String(c.code);
    if (!message && c?.message) message = String(c.message);
  }
  const lowerMsg = message.toLowerCase();
  const isTransientConn =
    ['ETIMEDOUT', 'ECONNREFUSED', 'ENOENT', 'ECONNRESET', '57P03', '08001', '08006'].includes(code) ||
    lowerMsg.includes('timeout') ||
    lowerMsg.includes('connection') ||
    lowerMsg.includes('terminating') ||
    err?.name === 'AggregateError';

  return { code, message, isTransientConn };
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err: any) {
    const info = extractErrorCode(err);
    if (!info.isTransientConn) throw err;
    await new Promise((r) => setTimeout(r, 1000));
    return await fn();
  }
}

const tableColumnsCache = new Map<string, Set<string>>();

async function getTableColumns(tableName: string, forceRefresh = false): Promise<Set<string>> {
  if (!forceRefresh && tableColumnsCache.has(tableName)) {
    return tableColumnsCache.get(tableName)!;
  }
  try {
    const result: any = await withTransientRetry(() =>
      db.execute(
        sql`SELECT a.attname AS column_name
            FROM pg_attribute a
            JOIN pg_class c ON a.attrelid = c.oid
            WHERE c.relname = ${tableName}
              AND pg_table_is_visible(c.oid)
              AND a.attnum > 0
              AND NOT a.attisdropped`
      )
    );
    let rows = Array.isArray(result?.rows) ? result.rows : [];
    if (rows.length === 0) {
      const infoRes: any = await withTransientRetry(() =>
        db.execute(
          sql`SELECT column_name FROM information_schema.columns WHERE table_name = ${tableName} AND table_schema = ANY(current_schemas(false))`
        )
      );
      rows = Array.isArray(infoRes?.rows) ? infoRes.rows : [];
    }
    const cols = new Set<string>(
      rows.map((r: any) => String(r?.column_name || '').trim()).filter(Boolean)
    );
    if (cols.size > 0) {
      tableColumnsCache.set(tableName, cols);
    }
    return cols;
  } catch (err) {
    console.warn(`Could not inspect columns for ${tableName}:`, err);
    return new Set<string>();
  }
}

const ALLOWED_DYNAMIC_INSERT_TABLES = new Set(['orders', 'order_items', 'bills']);

async function insertRowReturningId(
  executor: { execute: (q: any) => Promise<any> },
  tableName: 'orders' | 'bills',
  entries: Array<[string, any]>
): Promise<number> {
  if (!ALLOWED_DYNAMIC_INSERT_TABLES.has(tableName)) {
    throw new Error('Invalid insert target');
  }
  const safeEntries = entries.filter(([col]) => /^[a-z_][a-z0-9_]*$/.test(col));
  const colsSql = sql.join(
    safeEntries.map(([col]) => sql.raw(`"${col}"`)),
    sql`, `
  );
  const valsSql = sql.join(
    safeEntries.map(([, val]) => sql`${val}`),
    sql`, `
  );
  const result: any = await executor.execute(
    sql`INSERT INTO ${sql.raw(`"${tableName}"`)} (${colsSql}) VALUES (${valsSql}) RETURNING "id"`
  );
  const id = Number(result?.rows?.[0]?.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`Failed to insert into ${tableName}`);
  }
  return id;
}

async function insertOrderItemsSafe(
  executor: { execute: (q: any) => Promise<any> },
  columns: string[],
  rows: Array<any[]>
): Promise<void> {
  if (rows.length === 0) return;
  const safeCols = columns.filter((col) => /^[a-z_][a-z0-9_]*$/.test(col));
  const colsSql = sql.join(
    safeCols.map((col) => sql.raw(`"${col}"`)),
    sql`, `
  );
  const valuesTuples = sql.join(
    rows.map((vals) => sql`(${sql.join(vals.map((v) => sql`${v}`), sql`, `)})`),
    sql`, `
  );
  await executor.execute(
    sql`INSERT INTO "order_items" (${colsSql}) VALUES ${valuesTuples}`
  );
}

async function getCafeTableSelectShape() {
  const tableCols = await getTableColumns('cafe_tables');
  const hasCol = (col: string, def = true) => (tableCols.size > 0 ? tableCols.has(col) : def);
  const shape: Record<string, any> = {
    id: cafeTables.id,
    tableNumber: cafeTables.tableNumber,
    name: cafeTables.name,
    status: cafeTables.status,
    currentOrderId: cafeTables.currentOrderId,
  };
  if (hasCol('capacity', true)) shape.capacity = cafeTables.capacity;
  if (hasCol('updated_at', false)) shape.updatedAt = cafeTables.updatedAt;
  return shape;
}

apiRouter.post('/auth/staff-login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Username or email and password are required' });
    }

    const normalizedIdentifier = username.trim().toLowerCase();

    const queryEmployees = () =>
      db
        .select()
        .from(employees)
        .where(
          sql`(lower(trim(coalesce(${employees.username}, ''))) = ${normalizedIdentifier} OR (nullif(trim(coalesce(${employees.email}, '')), '') IS NOT NULL AND lower(trim(${employees.email})) = ${normalizedIdentifier}))`
        );

    let empRows: Array<typeof employees.$inferSelect>;
    try {
      empRows = await queryEmployees();
    } catch (firstErr: any) {
      const info = extractErrorCode(firstErr);
      if (!info.isTransientConn) throw firstErr;
      await new Promise((r) => setTimeout(r, 1200));
      empRows = await queryEmployees();
    }

    const emp = empRows.find((row) => row.passwordHash && verifyPassword(password, row.passwordHash));
    if (!emp) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }
    if (!emp.active) {
      return res.status(403).json({ error: 'Employee account is deactivated. Contact Admin.' });
    }

    const role: 'admin' | 'staff' = emp.role === 'admin' ? 'admin' : 'staff';
    const token = await createStaffSessionToken(
      emp.id,
      emp.username || normalizedIdentifier,
      role
    );

    const permissions = role === 'admin' ? defaultAdminPermissions : (emp.permissions ?? defaultStaffPermissions);
    res.json({
      token,
      actor: {
        uid: `emp:${emp.id}`,
        email: emp.email || `${emp.username || emp.id}@kiaancafe.local`,
        name: emp.name,
        role,
        employeeId: emp.id,
        permissions,
        authType: 'staff_token',
      },
    });
  } catch (error: any) {
    console.error('Staff login error:', error);
    const info = extractErrorCode(error);
    if (info.isTransientConn) {
      return res.status(503).json({
        error: 'Server database is waking up. Please tap Sign In again in a few seconds.',
      });
    }
    const suffix = info.code ? ` (${info.code})` : '';
    res.status(500).json({ error: `Unable to complete sign-in${suffix}. Please try again.` });
  }
});

// All routes below require authentication
apiRouter.use(requireAuth);

// ============================================================
// AUTH / BOOTSTRAP
// ============================================================
apiRouter.post('/auth/logout', async (req: AuthRequest, res: Response) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  await revokeStaffSessionToken(token);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', async (req: AuthRequest, res: Response) => {
  try {
    const cafeSettings = await getSettingsRow();
    res.json({
      actor: req.actor,
      settings: cafeSettings,
    });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

// ============================================================
// TABLES & LIVE ORDERS
// ============================================================
function parseLegacyItemDiscount(rawNotes: string | null | undefined): {
  notes: string;
  itemDiscount: number;
} {
  const input = (rawNotes || '').trim();
  if (!input) return { notes: '', itemDiscount: 0 };
  const match = input.match(/(?:^|\s*·\s*)Disc:\s*-₹\s*(\d+(?:\.\d+)?)\s*$/i);
  if (!match) {
    return { notes: input, itemDiscount: 0 };
  }
  const disc = Math.max(0, Number(match[1] || 0));
  const cleanNotes = input.slice(0, match.index ?? input.length).trim();
  return { notes: cleanNotes, itemDiscount: disc };
}

async function resolveCustomerInTx(
  tx: any,
  opts: {
    customerId?: number | null;
    customerName?: string;
    customerPhone?: string;
  }
): Promise<typeof customers.$inferSelect | null> {
  const cleanName = typeof opts.customerName === 'string' ? opts.customerName.trim() : '';
  const cleanPhone = typeof opts.customerPhone === 'string' ? opts.customerPhone.trim() : '';
  let targetCustomer: typeof customers.$inferSelect | null = null;

  if (typeof opts.customerId === 'number' && Number.isInteger(opts.customerId) && opts.customerId > 0) {
    const [foundById] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, opts.customerId))
      .limit(1);
    if (foundById) targetCustomer = foundById;
  }

  if (!targetCustomer && cleanPhone) {
    const [foundByPhone] = await tx
      .select()
      .from(customers)
      .where(eq(customers.phone, cleanPhone))
      .limit(1);
    if (foundByPhone) {
      targetCustomer = foundByPhone;
    } else {
      const [createdCustomer] = await tx
        .insert(customers)
        .values({
          name: cleanName || 'Guest',
          phone: cleanPhone,
          email: '',
          pointsBalance: 0,
          lifetimePointsEarned: 0,
          lifetimePointsRedeemed: 0,
          totalSpent: '0.00',
          visitsCount: 0,
          notes: '',
        })
        .returning();
      targetCustomer = createdCustomer;
    }
  }

  if (targetCustomer && cleanName && cleanName !== targetCustomer.name) {
    const [renamed] = await tx
      .update(customers)
      .set({ name: cleanName, updatedAt: new Date() })
      .where(eq(customers.id, targetCustomer.id))
      .returning();
    if (renamed) targetCustomer = renamed;
  }

  return targetCustomer;
}

async function computeOrderFinancials(
  txOrDb: any,
  params: {
    items: Array<{
      unitPrice: string | number;
      quantity: number;
      discountAmount?: string | number;
      taxRate: string | number;
    }>;
    selectedOfferId?: number | null;
    manualDiscount?: number;
    additionalCharges?: number;
    taxEnabled: boolean;
  }
) {
  let subtotal = 0;
  let itemDiscountAmount = 0;
  let rawTax = 0;

  for (const item of params.items) {
    const lineSub = round2(Number(item.unitPrice) * item.quantity);
    const lineDisc = Math.min(lineSub, Math.max(0, round2(Number(item.discountAmount || 0))));
    subtotal += lineSub;
    itemDiscountAmount += lineDisc;
    if (params.taxEnabled) {
      rawTax += Math.max(0, lineSub - lineDisc) * (Number(item.taxRate) / 100);
    }
  }

  subtotal = round2(subtotal);
  itemDiscountAmount = round2(itemDiscountAmount);
  const afterItemDisc = Math.max(0, round2(subtotal - itemDiscountAmount));

  let validOfferId: number | null = null;
  let offerDiscount = 0;
  if (params.selectedOfferId && Number.isInteger(params.selectedOfferId) && params.selectedOfferId > 0) {
    const [offerRow] = await txOrDb
      .select()
      .from(offers)
      .where(eq(offers.id, params.selectedOfferId))
      .limit(1);
    if (offerRow) {
      validOfferId = offerRow.id;
      if (offerRow.active && afterItemDisc >= Number(offerRow.minOrderAmount || 0)) {
        if (offerRow.discountType === 'percent') {
          offerDiscount = (afterItemDisc * Number(offerRow.discountValue)) / 100;
          const maxCap = Number(offerRow.maxDiscountAmount || 0);
          if (maxCap > 0) offerDiscount = Math.min(offerDiscount, maxCap);
        } else {
          offerDiscount = Number(offerRow.discountValue);
        }
      }
    }
  }

  const manualDiscount = Math.max(0, round2(Number(params.manualDiscount || 0)));
  const billDiscountAmount = Math.min(afterItemDisc, round2(offerDiscount + manualDiscount));
  const discountAmount = Math.min(subtotal, round2(itemDiscountAmount + billDiscountAmount));

  const factor = afterItemDisc > 0 ? Math.max(0, afterItemDisc - billDiscountAmount) / afterItemDisc : 1;
  const taxAmount = params.taxEnabled ? round2(rawTax * factor) : 0;
  const cgstAmount = round2(taxAmount / 2);
  const sgstAmount = round2(taxAmount - cgstAmount);
  const additionalCharges = Math.max(0, round2(Number(params.additionalCharges || 0)));
  const totalAmount = round2(Math.max(0, subtotal - discountAmount + taxAmount + additionalCharges));

  return {
    validOfferId,
    manualDiscount,
    itemDiscountAmount,
    billDiscountAmount,
    discountAmount,
    additionalCharges,
    subtotal,
    cgstAmount,
    sgstAmount,
    taxAmount,
    totalAmount,
  };
}

async function fetchTablesWithOrders() {
  try {
    await ensureSeeded();
  } catch (err) {
    console.warn('ensureSeeded warning in fetchTablesWithOrders:', err);
  }

  const tableShape = await getCafeTableSelectShape();
  let tableRows: any[] = await withTransientRetry(() =>
    db.select(tableShape).from(cafeTables).orderBy(cafeTables.tableNumber)
  );

  if (tableRows.length === 0) {
    try {
      const defaults = [
        ...Array.from({ length: 7 }, (_, idx) => ({
          tableNumber: idx + 1,
          name: `Table ${idx + 1}`,
          capacity: idx < 4 ? 4 : idx === 6 ? 6 : 2,
          status: 'available',
          currentOrderId: null,
        })),
        {
          tableNumber: 8,
          name: 'Takeaway 1',
          capacity: 1,
          status: 'available',
          currentOrderId: null,
        },
        {
          tableNumber: 9,
          name: 'Takeaway 2',
          capacity: 1,
          status: 'available',
          currentOrderId: null,
        },
      ];
      await db.insert(cafeTables).values(defaults).onConflictDoNothing();
      tableRows = await db.select(tableShape).from(cafeTables).orderBy(cafeTables.tableNumber);
    } catch (seedTblErr) {
      console.warn('Fallback table seed skipped:', seedTblErr);
    }
  }

  const openOrderIds = tableRows
    .map((t) => t.currentOrderId)
    .filter((id): id is number => typeof id === 'number' && id > 0);

  let ordersById = new Map<number, any>();
  let itemsByOrderId = new Map<number, Array<any>>();

  if (openOrderIds.length > 0) {
    const [orderRows, itemRows] = await withTransientRetry(() =>
      Promise.all([
        db.select().from(orders).where(inArray(orders.id, openOrderIds)),
        db
          .select()
          .from(orderItems)
          .where(inArray(orderItems.orderId, openOrderIds))
          .orderBy(orderItems.id),
      ])
    );

    ordersById = new Map(orderRows.map((o) => [o.id, o]));

    for (const item of itemRows) {
      const list = itemsByOrderId.get(item.orderId) ?? [];
      const parsedLegacy = parseLegacyItemDiscount(item.notes);
      const explicitDisc = round2(Number(item.discountAmount || 0));
      const itemDisc = explicitDisc > 0 ? explicitDisc : parsedLegacy.itemDiscount;
      list.push({
        ...item,
        productId: item.productId ?? null,
        discountAmount: itemDisc.toFixed(2),
        taxRate: item.taxRate ?? '5.00',
        variantName: item.variantName ?? '',
        addonsJson: Array.isArray(item.addonsJson) ? item.addonsJson : [],
        notes: explicitDisc > 0 ? (item.notes ?? '') : parsedLegacy.notes,
      });
      itemsByOrderId.set(item.orderId, list);
    }
  }

  const cafeSettings = await getSettingsRow();
  const taxEnabled = cafeSettings?.taxEnabled ?? true;

  return tableRows.map((table) => {
    const order = table.currentOrderId ? ordersById.get(table.currentOrderId) ?? null : null;
    const items = order ? itemsByOrderId.get(order.id) ?? [] : [];

    let fallbackSubtotal = 0;
    let fallbackItemDisc = 0;
    let fallbackTax = 0;
    for (const item of items) {
      const lineSub = Number(item.unitPrice) * item.quantity;
      const lineDisc = Math.min(lineSub, Math.max(0, Number(item.discountAmount || 0)));
      fallbackSubtotal += lineSub;
      fallbackItemDisc += lineDisc;
      if (taxEnabled) {
        fallbackTax += Math.max(0, lineSub - lineDisc) * (Number(item.taxRate) / 100);
      }
    }
    fallbackSubtotal = round2(fallbackSubtotal);
    fallbackItemDisc = round2(fallbackItemDisc);
    fallbackTax = round2(fallbackTax);

    const savedSub = round2(Number(order?.subtotal || 0));
    const useSavedTotals = order && (savedSub > 0 || items.length === 0);
    const subtotal = useSavedTotals ? savedSub : fallbackSubtotal;
    const itemDiscountAmount = useSavedTotals
      ? round2(Number(order.itemDiscountAmount || 0))
      : fallbackItemDisc;
    const billDiscountAmount = order ? round2(Number(order.billDiscountAmount || 0)) : 0;
    const discountAmount = useSavedTotals
      ? round2(Number(order.discountAmount || 0))
      : round2(itemDiscountAmount + billDiscountAmount);
    const additionalCharges = order ? round2(Number(order.additionalCharges || 0)) : 0;
    const taxAmount = useSavedTotals
      ? taxEnabled
        ? round2(Number(order.taxAmount || 0))
        : 0
      : fallbackTax;
    const cgstAmount = useSavedTotals
      ? taxEnabled
        ? round2(Number(order.cgstAmount || round2(taxAmount / 2)))
        : 0
      : round2(taxAmount / 2);
    const sgstAmount = useSavedTotals
      ? taxEnabled
        ? round2(Number(order.sgstAmount || round2(taxAmount - cgstAmount)))
        : 0
      : round2(taxAmount - cgstAmount);
    const total = useSavedTotals && taxEnabled
      ? round2(Number(order.totalAmount || 0))
      : round2(Math.max(0, subtotal - discountAmount + taxAmount + additionalCharges));

    return {
      ...table,
      currentOrder: order
        ? {
            ...order,
            tableNumber: table.tableNumber,
            tableName: table.name,
            customerId: order.customerId ?? null,
            customerName: order.customerName ?? '',
            customerPhone: order.customerPhone ?? '',
            selectedOfferId: order.selectedOfferId ?? null,
            manualDiscount: round2(Number(order.manualDiscount || 0)),
            itemDiscountAmount,
            billDiscountAmount,
            discountAmount,
            additionalCharges,
            cgstAmount,
            sgstAmount,
            paymentMethod: order.paymentMethod || 'cash',
            paymentStatus: order.paymentStatus || 'unpaid',
            billId: order.billId ?? null,
            billNumber: order.billNumber ?? '',
            kotCount: Number(order.kotCount || 0),
            lastKotAt: order.lastKotAt ?? null,
            items,
            subtotal,
            taxAmount,
            total,
          }
        : null,
    };
  });
}

apiRouter.get('/tables', async (_req: AuthRequest, res: Response) => {
  try {
    const result = await fetchTablesWithOrders();
    res.json(result);
  } catch (error) {
    console.error('Get tables error:', error);
    res.status(500).json({ error: 'Failed to load cafe tables' });
  }
});

apiRouter.post('/tables', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const requestedNumber = Math.floor(Number(req.body?.tableNumber || 0));
    let tableNumber = Number.isInteger(requestedNumber) && requestedNumber > 0 ? requestedNumber : 0;
    if (tableNumber <= 0) {
      const [maxRow] = await db
        .select({ maxNum: sql<number>`coalesce(max(${cafeTables.tableNumber}), 0)::int` })
        .from(cafeTables);
      tableNumber = (maxRow?.maxNum ?? 0) + 1;
    }
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 50)
      : `Table ${tableNumber}`;
    const capacity = Math.max(1, Math.min(30, Math.floor(Number(req.body?.capacity || 4))));
    await db.insert(cafeTables).values({
      tableNumber,
      name,
      capacity,
      status: 'available',
      currentOrderId: null,
    });
    broadcastSync(['tables'], req.actor?.name);
    res.status(201).json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Table number already exists' });
    }
    console.error('Create table error:', error);
    res.status(500).json({ error: 'Failed to create table' });
  }
});

apiRouter.put('/tables/:tableId', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const tableId = parsePositiveId(req.params.tableId);
    if (!tableId) return res.status(400).json({ error: 'Invalid table ID' });
    const [existing] = await db.select().from(cafeTables).where(eq(cafeTables.id, tableId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Table not found' });

    const requestedNumber = Math.floor(Number(req.body?.tableNumber || 0));
    const tableNumber =
      Number.isInteger(requestedNumber) && requestedNumber > 0
        ? requestedNumber
        : existing.tableNumber;
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 50)
      : existing.name;
    const capacity = Math.max(
      1,
      Math.min(30, Math.floor(Number(req.body?.capacity || existing.capacity || 4)))
    );
    const [updated] = await db
      .update(cafeTables)
      .set({ tableNumber, name, capacity, updatedAt: new Date() })
      .where(eq(cafeTables.id, tableId))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Table not found' });
    broadcastSync(['tables'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Table number already exists' });
    }
    console.error('Update table error:', error);
    res.status(500).json({ error: 'Failed to update table' });
  }
});

apiRouter.delete('/tables/:tableId', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const tableId = parsePositiveId(req.params.tableId);
    if (!tableId) return res.status(400).json({ error: 'Invalid table ID' });
    const [existing] = await db.select().from(cafeTables).where(eq(cafeTables.id, tableId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Table not found' });
    if (existing.currentOrderId || existing.status === 'occupied' || existing.status === 'billing_pending') {
      return res.status(400).json({ error: 'Clear active order before deleting this table' });
    }
    await db.delete(cafeTables).where(eq(cafeTables.id, tableId));
    broadcastSync(['tables'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error) {
    console.error('Delete table error:', error);
    res.status(500).json({ error: 'Failed to delete table' });
  }
});

apiRouter.post('/tables/:tableId/order', async (req: AuthRequest, res: Response) => {
  try {
    const tableId = parsePositiveId(req.params.tableId);
    if (!tableId) return res.status(400).json({ error: 'Invalid table ID' });

    const {
      items,
      status,
      notes,
      employeeId,
      employeeName,
      customerId,
      customerName,
      customerPhone,
      selectedOfferId,
      manualDiscount = 0,
      additionalCharges = 0,
      paymentMethod = 'cash',
      incrementKot = false,
    } = req.body || {};

    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Order items array is required' });
    }

    const cleanCustomerName = typeof customerName === 'string' ? customerName.trim() : '';
    const cleanCustomerPhone = typeof customerPhone === 'string' ? customerPhone.trim() : '';
    const validPaymentMethods = new Set(['cash', 'upi', 'card', 'split', 'credit']);
    const cleanPaymentMethod = validPaymentMethods.has(paymentMethod) ? paymentMethod : 'cash';

    const rawCleanItems = items
      .filter((i: any) => i && typeof i.productName === 'string' && Number(i.quantity) > 0)
      .map((i: any) => {
        const parsedNotes = parseLegacyItemDiscount(typeof i.notes === 'string' ? i.notes : '');
        const rawDisc =
          i.discountAmount !== undefined && i.discountAmount !== null
            ? Number(i.discountAmount)
            : parsedNotes.itemDiscount;
        const qty = Math.max(1, Math.floor(Number(i.quantity)));
        const price = Math.max(0, round2(Number(i.unitPrice || 0)));
        const maxLine = round2(price * qty);
        return {
          productId:
            typeof i.productId === 'number' && Number.isInteger(i.productId) && i.productId > 0
              ? i.productId
              : null,
          productName: String(i.productName).trim(),
          unitPrice: price.toFixed(2),
          quantity: qty,
          discountAmount: Math.min(maxLine, Math.max(0, round2(rawDisc || 0))).toFixed(2),
          taxRate: round2(Number(i.taxRate ?? 5)).toFixed(2),
          variantName: typeof i.variantName === 'string' ? i.variantName.trim().slice(0, 80) : '',
          addonsJson: sanitizeAddons(i.addonsJson),
          notes:
            i.discountAmount !== undefined && i.discountAmount !== null
              ? typeof i.notes === 'string'
                ? i.notes.trim()
                : ''
              : parsedNotes.notes,
        };
      });

    const hasAnyDiscountInput =
      rawCleanItems.some((i) => Number(i.discountAmount) > 0) ||
      Number(manualDiscount || 0) > 0 ||
      Boolean(selectedOfferId);

    if (
      hasAnyDiscountInput &&
      req.actor?.role !== 'admin' &&
      !req.actor?.permissions?.canDiscount
    ) {
      return res.status(403).json({ error: 'You do not have permission to apply discounts' });
    }

    if (rawCleanItems.length === 0) {
      await withTransientRetry(() =>
        db.transaction(async (tx) => {
          const lockRes: any = await tx.execute(
            sql`SELECT id, current_order_id FROM cafe_tables WHERE id = ${tableId} FOR UPDATE`
          );
          const lockedTable = lockRes?.rows?.[0];
          if (!lockedTable) {
            const err: any = new Error('Table not found');
            err.status = 404;
            throw err;
          }
          const curOrderId = lockedTable.current_order_id ? Number(lockedTable.current_order_id) : null;
          if (curOrderId) {
            await tx
              .update(orders)
              .set({ status: 'cancelled', updatedAt: new Date() })
              .where(eq(orders.id, curOrderId));
          }
          await tx
            .update(cafeTables)
            .set({ status: 'available', currentOrderId: null, updatedAt: new Date() })
            .where(eq(cafeTables.id, tableId));
        })
      );

      broadcastSync(['tables', 'orders'], req.actor?.name);
      return res.json(await fetchTablesWithOrders());
    }

    // Validate referenced productIds so deleted products never cause FK errors
    const requestedProductIds = Array.from(
      new Set(rawCleanItems.map((i) => i.productId).filter((id): id is number => id !== null))
    );
    let validProductIds = new Set<number>();
    if (requestedProductIds.length > 0) {
      try {
        const prodRows = await db
          .select({ id: products.id })
          .from(products)
          .where(inArray(products.id, requestedProductIds));
        validProductIds = new Set(prodRows.map((p) => p.id));
      } catch {
        validProductIds = new Set<number>();
      }
    }
    const cleanItems = rawCleanItems.map((i) => ({
      ...i,
      productId: i.productId !== null && validProductIds.has(i.productId) ? i.productId : null,
    }));

    const cafeSettings = await getSettingsRow();
    const taxEnabled = cafeSettings?.taxEnabled ?? true;

    const candidateEmpId =
      typeof employeeId === 'number' && Number.isInteger(employeeId) && employeeId > 0
        ? employeeId
        : req.actor?.employeeId ?? null;

    let actingEmpId: number | null = null;
    if (candidateEmpId) {
      try {
        const [empRow] = await db
          .select({ id: employees.id })
          .from(employees)
          .where(eq(employees.id, candidateEmpId))
          .limit(1);
        if (empRow) actingEmpId = empRow.id;
      } catch {
        actingEmpId = null;
      }
    }

    const actingEmpName =
      typeof employeeName === 'string' && employeeName.trim()
        ? employeeName.trim()
        : req.actor?.name || 'Staff';

    const requestedOfferId =
      typeof selectedOfferId === 'number' && Number.isInteger(selectedOfferId) && selectedOfferId > 0
        ? selectedOfferId
        : null;

    const { savedCustomer } = await withTransientRetry(() =>
      db.transaction(async (tx) => {
        const lockRes: any = await tx.execute(
          sql`SELECT id, table_number, name, status, current_order_id FROM cafe_tables WHERE id = ${tableId} FOR UPDATE`
        );
        const lockedTable = lockRes?.rows?.[0];
        if (!lockedTable) {
          const err: any = new Error('Table not found');
          err.status = 404;
          throw err;
        }

        let orderId: number | null = lockedTable.current_order_id
          ? Number(lockedTable.current_order_id)
          : null;
        let existingOrder: typeof orders.$inferSelect | null = null;

        if (orderId) {
          const [found] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, orderId))
            .limit(1);
          if (found && found.status !== 'completed' && found.status !== 'cancelled' && !found.billId) {
            existingOrder = found;
          } else {
            orderId = null;
          }
        }

        const resolvedCustomer = await resolveCustomerInTx(tx, {
          customerId: typeof customerId === 'number' ? customerId : null,
          customerName: cleanCustomerName,
          customerPhone: cleanCustomerPhone,
        });

        const financials = await computeOrderFinancials(tx, {
          items: cleanItems,
          selectedOfferId: requestedOfferId,
          manualDiscount: Number(manualDiscount || 0),
          additionalCharges: Number(additionalCharges || 0),
          taxEnabled,
        });

        const activeKitchenStatuses = new Set(['preparing', 'ready', 'served']);
        const nextTableStatus = status === 'billing_pending' ? 'billing_pending' : 'occupied';
        const nextOrderStatus =
          status === 'billing_pending'
            ? 'billing_pending'
            : existingOrder && activeKitchenStatuses.has(existingOrder.status) && !incrementKot
            ? existingOrder.status
            : 'open';

        const persistedCustomerName = cleanCustomerName || resolvedCustomer?.name || '';
        const persistedCustomerPhone = cleanCustomerPhone || resolvedCustomer?.phone || '';
        const now = new Date();
        const prevKotCount = existingOrder ? Number(existingOrder.kotCount || 0) : 0;
        const nextKotCount = incrementKot ? prevKotCount + 1 : prevKotCount;
        const nextLastKotAt = incrementKot ? now : existingOrder?.lastKotAt ?? null;

        const tableOrderType = /^\s*takeaway\b/i.test(String(lockedTable.name || ''))
          ? 'takeaway'
          : 'dine_in';

        if (orderId && existingOrder) {
          await tx
            .update(orders)
            .set({
              tableId,
              orderType: tableOrderType,
              customerId: resolvedCustomer?.id ?? null,
              customerName: persistedCustomerName,
              customerPhone: persistedCustomerPhone,
              selectedOfferId: financials.validOfferId,
              manualDiscount: financials.manualDiscount.toFixed(2),
              itemDiscountAmount: financials.itemDiscountAmount.toFixed(2),
              billDiscountAmount: financials.billDiscountAmount.toFixed(2),
              discountAmount: financials.discountAmount.toFixed(2),
              additionalCharges: financials.additionalCharges.toFixed(2),
              subtotal: financials.subtotal.toFixed(2),
              cgstAmount: financials.cgstAmount.toFixed(2),
              sgstAmount: financials.sgstAmount.toFixed(2),
              taxAmount: financials.taxAmount.toFixed(2),
              totalAmount: financials.totalAmount.toFixed(2),
              paymentMethod: cleanPaymentMethod,
              paymentStatus: existingOrder.paymentStatus || 'unpaid',
              kotCount: nextKotCount,
              lastKotAt: nextLastKotAt,
              status: nextOrderStatus,
              notes: typeof notes === 'string' ? notes : '',
              updatedAt: now,
            })
            .where(eq(orders.id, orderId));

          await tx.delete(orderItems).where(eq(orderItems.orderId, orderId));
        } else {
          const orderNum = `ORD-${Date.now()}-${lockedTable.table_number}-${Math.floor(100 + Math.random() * 900)}`;
          const [inserted] = await tx
            .insert(orders)
            .values({
              orderNumber: orderNum,
              tableId,
              orderType: tableOrderType,
              employeeId: actingEmpId,
              employeeName: actingEmpName,
              customerId: resolvedCustomer?.id ?? null,
              customerName: persistedCustomerName,
              customerPhone: persistedCustomerPhone,
              selectedOfferId: financials.validOfferId,
              manualDiscount: financials.manualDiscount.toFixed(2),
              itemDiscountAmount: financials.itemDiscountAmount.toFixed(2),
              billDiscountAmount: financials.billDiscountAmount.toFixed(2),
              discountAmount: financials.discountAmount.toFixed(2),
              additionalCharges: financials.additionalCharges.toFixed(2),
              subtotal: financials.subtotal.toFixed(2),
              cgstAmount: financials.cgstAmount.toFixed(2),
              sgstAmount: financials.sgstAmount.toFixed(2),
              taxAmount: financials.taxAmount.toFixed(2),
              totalAmount: financials.totalAmount.toFixed(2),
              paymentMethod: cleanPaymentMethod,
              paymentStatus: 'unpaid',
              kotCount: nextKotCount,
              lastKotAt: nextLastKotAt,
              status: nextOrderStatus,
              notes: typeof notes === 'string' ? notes : '',
              updatedAt: now,
            })
            .returning({ id: orders.id });
          orderId = inserted.id;
        }

        await tx.insert(orderItems).values(
          cleanItems.map((item) => ({
            orderId: orderId!,
            productId: item.productId,
            productName: item.productName,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
            discountAmount: item.discountAmount,
            taxRate: item.taxRate,
            variantName: item.variantName,
            addonsJson: item.addonsJson,
            notes: item.notes,
          }))
        );

        await tx
          .update(cafeTables)
          .set({
            status: nextTableStatus,
            currentOrderId: orderId,
            updatedAt: now,
          })
          .where(eq(cafeTables.id, tableId));

        return { savedCustomer: Boolean(resolvedCustomer) };
      })
    );

    broadcastSync(
      savedCustomer ? ['tables', 'orders', 'loyalty'] : ['tables', 'orders'],
      req.actor?.name
    );
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    console.error('Save table order error:', error);
    const info = extractErrorCode(error);
    if (info.isTransientConn) {
      return res.status(503).json({
        error: 'Database is waking up. Please tap Save again in a moment.',
      });
    }
    const suffix = info.code ? ` (${info.code})` : '';
    res.status(500).json({ error: `Failed to save table order${suffix}` });
  }
});

apiRouter.post('/tables/:tableId/transfer', async (req: AuthRequest, res: Response) => {
  try {
    const sourceTableId = parsePositiveId(req.params.tableId);
    const targetTableId = parsePositiveId(String(req.body?.targetTableId ?? ''));
    if (!sourceTableId || !targetTableId || sourceTableId === targetTableId) {
      return res.status(400).json({ error: 'Valid distinct source and target tables required' });
    }

    const lowId = Math.min(sourceTableId, targetTableId);
    const highId = Math.max(sourceTableId, targetTableId);

    await withTransientRetry(() =>
      db.transaction(async (tx) => {
        const lockRes: any = await tx.execute(
          sql`SELECT id, name, status, current_order_id FROM cafe_tables WHERE id IN (${lowId}, ${highId}) ORDER BY id FOR UPDATE`
        );
        const rows = Array.isArray(lockRes?.rows) ? lockRes.rows : [];
        const source = rows.find((r: any) => Number(r.id) === sourceTableId);
        const target = rows.find((r: any) => Number(r.id) === targetTableId);

        if (!source || !target) {
          const err: any = new Error('Table not found');
          err.status = 404;
          throw err;
        }
        if (!source.current_order_id) {
          const err: any = new Error('Source table has no active order to transfer');
          err.status = 400;
          throw err;
        }
        if (target.status !== 'available' || target.current_order_id) {
          const err: any = new Error(`${target.name} is currently occupied. Select an available table.`);
          err.status = 400;
          throw err;
        }

        const sourceOrderId = Number(source.current_order_id);
        const targetOrderType = /^\s*takeaway\b/i.test(String(target.name || ''))
          ? 'takeaway'
          : 'dine_in';
        const now = new Date();
        await tx
          .update(orders)
          .set({ tableId: targetTableId, orderType: targetOrderType, updatedAt: now })
          .where(eq(orders.id, sourceOrderId));

        await tx
          .update(cafeTables)
          .set({
            status: source.status === 'billing_pending' ? 'billing_pending' : 'occupied',
            currentOrderId: sourceOrderId,
            updatedAt: now,
          })
          .where(eq(cafeTables.id, targetTableId));

        await tx
          .update(cafeTables)
          .set({
            status: 'available',
            currentOrderId: null,
            updatedAt: now,
          })
          .where(eq(cafeTables.id, sourceTableId));
      })
    );

    broadcastSync(['tables', 'orders'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Transfer table error:', error);
    res.status(500).json({ error: 'Failed to transfer table order' });
  }
});

apiRouter.post('/tables/:tableId/clear', async (req: AuthRequest, res: Response) => {
  try {
    const tableId = parsePositiveId(req.params.tableId);
    if (!tableId) return res.status(400).json({ error: 'Invalid table ID' });

    await withTransientRetry(() =>
      db.transaction(async (tx) => {
        const lockRes: any = await tx.execute(
          sql`SELECT id, current_order_id FROM cafe_tables WHERE id = ${tableId} FOR UPDATE`
        );
        const table = lockRes?.rows?.[0];
        if (!table) {
          const err: any = new Error('Table not found');
          err.status = 404;
          throw err;
        }
        const now = new Date();
        if (table.current_order_id) {
          await tx
            .update(orders)
            .set({ status: 'cancelled', updatedAt: now })
            .where(eq(orders.id, Number(table.current_order_id)));
        }
        await tx
          .update(cafeTables)
          .set({ status: 'available', currentOrderId: null, updatedAt: now })
          .where(eq(cafeTables.id, tableId));
      })
    );

    broadcastSync(['tables', 'orders'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.status === 404) {
      return res.status(404).json({ error: error.message });
    }
    console.error('Clear table error:', error);
    res.status(500).json({ error: 'Failed to clear table' });
  }
});

apiRouter.post('/tables/:tableId/reserve', async (req: AuthRequest, res: Response) => {
  try {
    const tableId = parsePositiveId(req.params.tableId);
    if (!tableId) return res.status(400).json({ error: 'Invalid table ID' });

    await db.transaction(async (tx) => {
      const lockRes: any = await tx.execute(
        sql`SELECT id, status, current_order_id FROM cafe_tables WHERE id = ${tableId} FOR UPDATE`
      );
      const table = lockRes?.rows?.[0];
      if (!table) {
        const err: any = new Error('Table not found');
        err.status = 404;
        throw err;
      }
      if (table.current_order_id || table.status === 'occupied' || table.status === 'billing_pending') {
        const err: any = new Error('Cannot change reservation while table has an active order');
        err.status = 400;
        throw err;
      }
      const nextStatus = req.body?.reserved === false || table.status === 'reserved' ? 'available' : 'reserved';
      await tx
        .update(cafeTables)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(cafeTables.id, tableId));
    });

    broadcastSync(['tables'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Reserve table error:', error);
    res.status(500).json({ error: 'Failed to update table reservation' });
  }
});

apiRouter.post('/tables/:tableId/merge', async (req: AuthRequest, res: Response) => {
  try {
    const targetTableId = parsePositiveId(req.params.tableId);
    const sourceTableId = parsePositiveId(String(req.body?.sourceTableId ?? ''));
    if (!targetTableId || !sourceTableId || targetTableId === sourceTableId) {
      return res.status(400).json({ error: 'Select two distinct occupied tables to merge' });
    }

    const cafeSettings = await getSettingsRow();
    const taxEnabled = cafeSettings?.taxEnabled ?? true;
    const lowId = Math.min(targetTableId, sourceTableId);
    const highId = Math.max(targetTableId, sourceTableId);

    await withTransientRetry(() =>
      db.transaction(async (tx) => {
        const lockRes: any = await tx.execute(
          sql`SELECT id, current_order_id FROM cafe_tables WHERE id IN (${lowId}, ${highId}) ORDER BY id FOR UPDATE`
        );
        const rows = Array.isArray(lockRes?.rows) ? lockRes.rows : [];
        const target = rows.find((r: any) => Number(r.id) === targetTableId);
        const source = rows.find((r: any) => Number(r.id) === sourceTableId);

        if (!target || !source) {
          const err: any = new Error('Table not found');
          err.status = 404;
          throw err;
        }
        if (!target.current_order_id || !source.current_order_id) {
          const err: any = new Error('Both tables must have active orders to merge');
          err.status = 400;
          throw err;
        }

        const targetOrderId = Number(target.current_order_id);
        const sourceOrderId = Number(source.current_order_id);

        const [targetOrder] = await tx.select().from(orders).where(eq(orders.id, targetOrderId)).limit(1);
        const [sourceOrder] = await tx.select().from(orders).where(eq(orders.id, sourceOrderId)).limit(1);
        if (!targetOrder || !sourceOrder) {
          const err: any = new Error('Active order not found for selected table');
          err.status = 404;
          throw err;
        }

        const [sourceItems, targetItems] = await Promise.all([
          tx.select().from(orderItems).where(eq(orderItems.orderId, sourceOrderId)),
          tx.select().from(orderItems).where(eq(orderItems.orderId, targetOrderId)),
        ]);

        for (const srcItem of sourceItems) {
          const match = targetItems.find(
            (t) =>
              t.productName === srcItem.productName &&
              Number(t.unitPrice) === Number(srcItem.unitPrice) &&
              (t.notes || '') === (srcItem.notes || '')
          );
          if (match) {
            const mergedQty = match.quantity + srcItem.quantity;
            const mergedDisc = round2(Number(match.discountAmount || 0) + Number(srcItem.discountAmount || 0));
            match.quantity = mergedQty;
            match.discountAmount = mergedDisc.toFixed(2);
            await tx
              .update(orderItems)
              .set({ quantity: mergedQty, discountAmount: mergedDisc.toFixed(2) })
              .where(eq(orderItems.id, match.id));
          } else {
            const [insertedItem] = await tx
              .insert(orderItems)
              .values({
                orderId: targetOrderId,
                productId: srcItem.productId,
                productName: srcItem.productName,
                unitPrice: srcItem.unitPrice,
                quantity: srcItem.quantity,
                discountAmount: srcItem.discountAmount,
                taxRate: srcItem.taxRate,
                variantName: srcItem.variantName || '',
                addonsJson: Array.isArray(srcItem.addonsJson) ? srcItem.addonsJson : [],
                notes: srcItem.notes || '',
              })
              .returning();
            targetItems.push(insertedItem);
          }
        }

        const mergedManualDiscount = round2(
          Number(targetOrder.manualDiscount || 0) + Number(sourceOrder.manualDiscount || 0)
        );
        const mergedAdditionalCharges = round2(
          Number(targetOrder.additionalCharges || 0) + Number(sourceOrder.additionalCharges || 0)
        );
        const financials = await computeOrderFinancials(tx, {
          items: targetItems,
          selectedOfferId: targetOrder.selectedOfferId ?? sourceOrder.selectedOfferId ?? null,
          manualDiscount: mergedManualDiscount,
          additionalCharges: mergedAdditionalCharges,
          taxEnabled,
        });

        const now = new Date();
        await tx
          .update(orders)
          .set({ status: 'cancelled', updatedAt: now })
          .where(eq(orders.id, sourceOrderId));

        await tx
          .update(cafeTables)
          .set({ status: 'available', currentOrderId: null, updatedAt: now })
          .where(eq(cafeTables.id, sourceTableId));

        await tx
          .update(orders)
          .set({
            customerId: targetOrder.customerId ?? sourceOrder.customerId ?? null,
            customerName: targetOrder.customerName || sourceOrder.customerName || '',
            customerPhone: targetOrder.customerPhone || sourceOrder.customerPhone || '',
            selectedOfferId: financials.validOfferId,
            manualDiscount: financials.manualDiscount.toFixed(2),
            itemDiscountAmount: financials.itemDiscountAmount.toFixed(2),
            billDiscountAmount: financials.billDiscountAmount.toFixed(2),
            discountAmount: financials.discountAmount.toFixed(2),
            additionalCharges: financials.additionalCharges.toFixed(2),
            subtotal: financials.subtotal.toFixed(2),
            cgstAmount: financials.cgstAmount.toFixed(2),
            sgstAmount: financials.sgstAmount.toFixed(2),
            taxAmount: financials.taxAmount.toFixed(2),
            totalAmount: financials.totalAmount.toFixed(2),
            kotCount: Number(targetOrder.kotCount || 0) + Number(sourceOrder.kotCount || 0),
            notes: [targetOrder.notes, sourceOrder.notes].filter(Boolean).join(' | '),
            updatedAt: now,
          })
          .where(eq(orders.id, targetOrderId));
      })
    );

    broadcastSync(['tables', 'orders'], req.actor?.name);
    res.json(await fetchTablesWithOrders());
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Merge tables error:', error);
    res.status(500).json({ error: 'Failed to merge tables' });
  }
});

// ============================================================
// KITCHEN ORDERS (KOT) & ORDER MANAGEMENT
// ============================================================
apiRouter.get('/orders', async (req: AuthRequest, res: Response) => {
  try {
    const limit = Math.min(250, Math.max(20, Number(req.query.limit || 120)));
    const orderRows = await withTransientRetry(() =>
      db.select().from(orders).orderBy(desc(orders.createdAt), desc(orders.id)).limit(limit)
    );
    if (orderRows.length === 0) return res.json([]);

    const orderIds = orderRows.map((o) => o.id);
    const [allItems, allTables] = await Promise.all([
      db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)).orderBy(orderItems.id),
      db.select({ id: cafeTables.id, name: cafeTables.name, tableNumber: cafeTables.tableNumber }).from(cafeTables),
    ]);
    const tableMap = new Map(allTables.map((t) => [t.id, t]));
    const itemsMap = new Map<number, Array<any>>();
    for (const it of allItems) {
      const arr = itemsMap.get(it.orderId) ?? [];
      const parsedLegacy = parseLegacyItemDiscount(it.notes);
      const explicitDisc = round2(Number(it.discountAmount || 0));
      const itemDisc = explicitDisc > 0 ? explicitDisc : parsedLegacy.itemDiscount;
      arr.push({
        ...it,
        discountAmount: itemDisc.toFixed(2),
        variantName: it.variantName ?? '',
        addonsJson: Array.isArray(it.addonsJson) ? it.addonsJson : [],
        notes: explicitDisc > 0 ? (it.notes ?? '') : parsedLegacy.notes,
      });
      itemsMap.set(it.orderId, arr);
    }

    const cafeSettings = await getSettingsRow();
    const taxEnabled = cafeSettings?.taxEnabled ?? true;

    const hydrated = orderRows.map((o) => {
      const items = itemsMap.get(o.id) ?? [];
      const tbl = o.tableId ? tableMap.get(o.tableId) : undefined;
      let fallbackSub = 0;
      let fallbackTax = 0;
      for (const item of items) {
        const lineSub = Number(item.unitPrice) * item.quantity;
        const lineDisc = Math.min(lineSub, Math.max(0, Number(item.discountAmount || 0)));
        fallbackSub += lineSub;
        if (taxEnabled) fallbackTax += Math.max(0, lineSub - lineDisc) * (Number(item.taxRate) / 100);
      }
      fallbackSub = round2(fallbackSub);
      fallbackTax = round2(fallbackTax);

      const savedSub = round2(Number(o.subtotal || 0));
      const useSaved = savedSub > 0 || items.length === 0;
      const subtotal = useSaved ? savedSub : fallbackSub;
      const itemDiscountAmount = round2(Number(o.itemDiscountAmount || 0));
      const billDiscountAmount = round2(Number(o.billDiscountAmount || 0));
      const discountAmount = round2(Number(o.discountAmount || 0));
      const additionalCharges = round2(Number(o.additionalCharges || 0));
      const taxAmount = useSaved ? (taxEnabled ? round2(Number(o.taxAmount || 0)) : 0) : fallbackTax;
      const cgstAmount = useSaved
        ? taxEnabled
          ? round2(Number(o.cgstAmount || round2(taxAmount / 2)))
          : 0
        : round2(taxAmount / 2);
      const sgstAmount = useSaved
        ? taxEnabled
          ? round2(Number(o.sgstAmount || round2(taxAmount - cgstAmount)))
          : 0
        : round2(taxAmount - cgstAmount);
      const total = useSaved && taxEnabled
        ? round2(Number(o.totalAmount || 0))
        : round2(Math.max(0, subtotal - discountAmount + taxAmount + additionalCharges));

      return {
        ...o,
        tableNumber: tbl?.tableNumber ?? null,
        tableName: o.tableId
          ? tbl?.name || `Table #${o.tableId}`
          : o.orderType === 'delivery'
          ? 'Delivery'
          : 'Counter / Takeaway',
        manualDiscount: round2(Number(o.manualDiscount || 0)),
        itemDiscountAmount,
        billDiscountAmount,
        discountAmount,
        additionalCharges,
        cgstAmount,
        sgstAmount,
        paymentMethod: o.paymentMethod || 'cash',
        paymentStatus: o.paymentStatus || 'unpaid',
        billId: o.billId ?? null,
        billNumber: o.billNumber ?? '',
        kotCount: Number(o.kotCount || 0),
        lastKotAt: o.lastKotAt ?? null,
        items,
        subtotal,
        taxAmount,
        total,
      };
    });

    res.json(hydrated);
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({ error: 'Failed to load kitchen orders' });
  }
});

apiRouter.post('/orders', async (req: AuthRequest, res: Response) => {
  try {
    const {
      orderId,
      tableId,
      orderType = 'takeaway',
      customerId,
      customerName = '',
      customerPhone = '',
      selectedOfferId,
      manualDiscount = 0,
      additionalCharges = 0,
      paymentMethod = 'cash',
      incrementKot = false,
      notes = '',
      status = 'new',
      items,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required for an order' });
    }

    const rawCleanItems = items
      .filter((i: any) => i && typeof i.productName === 'string' && Number(i.quantity) > 0)
      .map((i: any) => {
        const parsedNotes = parseLegacyItemDiscount(typeof i.notes === 'string' ? i.notes : '');
        const rawDisc =
          i.discountAmount !== undefined && i.discountAmount !== null
            ? Number(i.discountAmount)
            : parsedNotes.itemDiscount;
        const qty = Math.max(1, Math.floor(Number(i.quantity)));
        const price = Math.max(0, round2(Number(i.unitPrice || 0)));
        const maxLine = round2(price * qty);
        return {
          productId: typeof i.productId === 'number' && i.productId > 0 ? i.productId : null,
          productName: String(i.productName).trim(),
          unitPrice: price.toFixed(2),
          quantity: qty,
          discountAmount: Math.min(maxLine, Math.max(0, round2(rawDisc || 0))).toFixed(2),
          taxRate: round2(Number(i.taxRate ?? 5)).toFixed(2),
          variantName: typeof i.variantName === 'string' ? i.variantName.trim().slice(0, 80) : '',
          addonsJson: sanitizeAddons(i.addonsJson),
          notes:
            i.discountAmount !== undefined && i.discountAmount !== null
              ? typeof i.notes === 'string'
                ? i.notes.trim()
                : ''
              : parsedNotes.notes,
        };
      });

    if (rawCleanItems.length === 0) {
      return res.status(400).json({ error: 'Valid order items are required' });
    }

    const hasAnyDiscountInput =
      rawCleanItems.some((i) => Number(i.discountAmount) > 0) ||
      Number(manualDiscount || 0) > 0 ||
      Boolean(selectedOfferId);

    if (
      hasAnyDiscountInput &&
      req.actor?.role !== 'admin' &&
      !req.actor?.permissions?.canDiscount
    ) {
      return res.status(403).json({ error: 'You do not have permission to apply discounts' });
    }

    const requestedProductIds = Array.from(
      new Set(rawCleanItems.map((i) => i.productId).filter((id): id is number => id !== null))
    );
    let validProductIds = new Set<number>();
    if (requestedProductIds.length > 0) {
      try {
        const prodRows = await db
          .select({ id: products.id })
          .from(products)
          .where(inArray(products.id, requestedProductIds));
        validProductIds = new Set(prodRows.map((p) => p.id));
      } catch {
        validProductIds = new Set<number>();
      }
    }
    const cleanItems = rawCleanItems.map((i) => ({
      ...i,
      productId: i.productId !== null && validProductIds.has(i.productId) ? i.productId : null,
    }));

    const allowedStatuses = new Set(['new', 'open', 'preparing', 'ready', 'served', 'billing_pending', 'hold']);
    const nextStatus = allowedStatuses.has(status) ? status : 'new';
    const cleanType = orderType === 'dine_in' || orderType === 'delivery' ? orderType : 'takeaway';
    const resolvedTableId = tableId ? parsePositiveId(String(tableId)) : null;
    const requestedOrderId = orderId ? parsePositiveId(String(orderId)) : null;
    const validPaymentMethods = new Set(['cash', 'upi', 'card', 'split', 'credit']);
    const cleanPaymentMethod = validPaymentMethods.has(paymentMethod) ? paymentMethod : 'cash';
    const requestedOfferId =
      typeof selectedOfferId === 'number' && Number.isInteger(selectedOfferId) && selectedOfferId > 0
        ? selectedOfferId
        : null;

    const cafeSettings = await getSettingsRow();
    const taxEnabled = cafeSettings?.taxEnabled ?? true;
    const empName = req.actor?.name || 'Staff';
    const empId = req.actor?.employeeId ?? null;

    const { savedOrder, savedItems, savedCustomer } = await withTransientRetry(() =>
      db.transaction(async (tx) => {
        if (resolvedTableId && nextStatus !== 'hold') {
          await tx.execute(
            sql`SELECT id FROM cafe_tables WHERE id = ${resolvedTableId} FOR UPDATE`
          );
        }

        let existingOrder: typeof orders.$inferSelect | null = null;
        if (requestedOrderId) {
          const [found] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, requestedOrderId))
            .limit(1);
          if (found && found.status !== 'completed' && found.status !== 'cancelled') {
            existingOrder = found;
          }
        }

        const resolvedCustomer = await resolveCustomerInTx(tx, {
          customerId: typeof customerId === 'number' ? customerId : null,
          customerName: typeof customerName === 'string' ? customerName : '',
          customerPhone: typeof customerPhone === 'string' ? customerPhone : '',
        });

        const financials = await computeOrderFinancials(tx, {
          items: cleanItems,
          selectedOfferId: requestedOfferId,
          manualDiscount: Number(manualDiscount || 0),
          additionalCharges: Number(additionalCharges || 0),
          taxEnabled,
        });

        const persistedCustomerName =
          (typeof customerName === 'string' ? customerName.trim() : '') || resolvedCustomer?.name || '';
        const persistedCustomerPhone =
          (typeof customerPhone === 'string' ? customerPhone.trim() : '') || resolvedCustomer?.phone || '';
        const now = new Date();
        const prevKotCount = existingOrder ? Number(existingOrder.kotCount || 0) : 0;
        const nextKotCount = incrementKot || nextStatus === 'new' ? prevKotCount + 1 : prevKotCount;
        const nextLastKotAt = incrementKot || nextStatus === 'new' ? now : existingOrder?.lastKotAt ?? null;

        let targetOrder: typeof orders.$inferSelect;
        if (existingOrder) {
          const [updated] = await tx
            .update(orders)
            .set({
              tableId: resolvedTableId,
              orderType: cleanType,
              customerId: resolvedCustomer?.id ?? null,
              customerName: persistedCustomerName,
              customerPhone: persistedCustomerPhone,
              selectedOfferId: financials.validOfferId,
              manualDiscount: financials.manualDiscount.toFixed(2),
              itemDiscountAmount: financials.itemDiscountAmount.toFixed(2),
              billDiscountAmount: financials.billDiscountAmount.toFixed(2),
              discountAmount: financials.discountAmount.toFixed(2),
              additionalCharges: financials.additionalCharges.toFixed(2),
              subtotal: financials.subtotal.toFixed(2),
              cgstAmount: financials.cgstAmount.toFixed(2),
              sgstAmount: financials.sgstAmount.toFixed(2),
              taxAmount: financials.taxAmount.toFixed(2),
              totalAmount: financials.totalAmount.toFixed(2),
              paymentMethod: cleanPaymentMethod,
              kotCount: nextKotCount,
              lastKotAt: nextLastKotAt,
              status: nextStatus,
              notes: typeof notes === 'string' ? notes.trim() : '',
              updatedAt: now,
            })
            .where(eq(orders.id, existingOrder.id))
            .returning();
          targetOrder = updated;
          await tx.delete(orderItems).where(eq(orderItems.orderId, existingOrder.id));
        } else {
          const orderNum =
            nextStatus === 'hold'
              ? `HLD-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`
              : `KOT-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

          const [inserted] = await tx
            .insert(orders)
            .values({
              orderNumber: orderNum,
              tableId: resolvedTableId,
              orderType: cleanType,
              employeeId: empId,
              employeeName: empName,
              customerId: resolvedCustomer?.id ?? null,
              customerName: persistedCustomerName,
              customerPhone: persistedCustomerPhone,
              selectedOfferId: financials.validOfferId,
              manualDiscount: financials.manualDiscount.toFixed(2),
              itemDiscountAmount: financials.itemDiscountAmount.toFixed(2),
              billDiscountAmount: financials.billDiscountAmount.toFixed(2),
              discountAmount: financials.discountAmount.toFixed(2),
              additionalCharges: financials.additionalCharges.toFixed(2),
              subtotal: financials.subtotal.toFixed(2),
              cgstAmount: financials.cgstAmount.toFixed(2),
              sgstAmount: financials.sgstAmount.toFixed(2),
              taxAmount: financials.taxAmount.toFixed(2),
              totalAmount: financials.totalAmount.toFixed(2),
              paymentMethod: cleanPaymentMethod,
              paymentStatus: 'unpaid',
              kotCount: nextKotCount,
              lastKotAt: nextLastKotAt,
              status: nextStatus,
              notes: typeof notes === 'string' ? notes.trim() : '',
              updatedAt: now,
            })
            .returning();
          targetOrder = inserted;
        }

        const insertedItems = await tx
          .insert(orderItems)
          .values(
            cleanItems.map((it) => ({
              orderId: targetOrder.id,
              ...it,
            }))
          )
          .returning();

        if (resolvedTableId && nextStatus !== 'hold') {
          await tx
            .update(cafeTables)
            .set({
              status: nextStatus === 'billing_pending' ? 'billing_pending' : 'occupied',
              currentOrderId: targetOrder.id,
              updatedAt: now,
            })
            .where(eq(cafeTables.id, resolvedTableId));
        }

        return {
          savedOrder: targetOrder,
          savedItems: insertedItems,
          savedCustomer: Boolean(resolvedCustomer),
        };
      })
    );

    broadcastSync(
      savedCustomer ? ['orders', 'tables', 'loyalty'] : ['orders', 'tables'],
      empName
    );
    res.status(requestedOrderId ? 200 : 201).json({
      ...savedOrder,
      manualDiscount: round2(Number(savedOrder.manualDiscount || 0)),
      itemDiscountAmount: round2(Number(savedOrder.itemDiscountAmount || 0)),
      billDiscountAmount: round2(Number(savedOrder.billDiscountAmount || 0)),
      discountAmount: round2(Number(savedOrder.discountAmount || 0)),
      additionalCharges: round2(Number(savedOrder.additionalCharges || 0)),
      cgstAmount: round2(Number(savedOrder.cgstAmount || 0)),
      sgstAmount: round2(Number(savedOrder.sgstAmount || 0)),
      subtotal: round2(Number(savedOrder.subtotal || 0)),
      taxAmount: round2(Number(savedOrder.taxAmount || 0)),
      total: round2(Number(savedOrder.totalAmount || 0)),
      items: savedItems,
    });
  } catch (error) {
    console.error('Create/update order error:', error);
    res.status(500).json({ error: 'Failed to save order' });
  }
});

apiRouter.patch('/orders/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid order ID' });

    const nextStatus = String(req.body?.status || '').trim();
    const valid = new Set([
      'new',
      'open',
      'preparing',
      'ready',
      'served',
      'billing_pending',
      'hold',
      'completed',
      'cancelled',
    ]);
    if (!valid.has(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status' });
    }

    const [existing] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Order not found' });

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(orders.id, id));

      if (nextStatus === 'cancelled' || nextStatus === 'completed' || nextStatus === 'hold') {
        await tx
          .update(cafeTables)
          .set({ status: 'available', currentOrderId: null, updatedAt: new Date() })
          .where(eq(cafeTables.currentOrderId, id));
      } else if (nextStatus === 'billing_pending' && existing.tableId) {
        await tx
          .update(cafeTables)
          .set({ status: 'billing_pending', updatedAt: new Date() })
          .where(eq(cafeTables.currentOrderId, id));
      }
    });

    broadcastSync(['orders', 'tables'], req.actor?.name);
    res.json({ ok: true, id, status: nextStatus });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
});

// ============================================================
// MENU & CATEGORIES
// ============================================================
apiRouter.get('/menu', async (_req: AuthRequest, res: Response) => {
  try {
    try {
      await withTransientRetry(() => seedMenuIfEmpty());
    } catch (seedErr) {
      console.warn('seedMenuIfEmpty warning in GET /menu:', seedErr);
    }
    const prodCols = await getTableColumns('products');
    const hasCol = (c: string) => prodCols.size === 0 || prodCols.has(c);

    const productShape: Record<string, any> = {
      id: products.id,
      categoryId: products.categoryId,
      name: products.name,
      description: products.description,
      price: products.price,
      taxRate: products.taxRate,
      isVeg: products.isVeg,
      available: products.available,
      createdAt: products.createdAt,
    };
    if (hasCol('image_url')) productShape.imageUrl = products.imageUrl;
    if (hasCol('short_code')) productShape.shortCode = products.shortCode;
    if (hasCol('is_favorite')) productShape.isFavorite = products.isFavorite;
    if (hasCol('variants')) productShape.variants = products.variants;
    if (hasCol('addons')) productShape.addons = products.addons;
    if (hasCol('track_inventory')) productShape.trackInventory = products.trackInventory;
    if (hasCol('stock_quantity')) productShape.stockQuantity = products.stockQuantity;
    if (hasCol('low_stock_threshold')) productShape.lowStockThreshold = products.lowStockThreshold;
    if (hasCol('unit')) productShape.unit = products.unit;

    const [categories, rawItems] = await withTransientRetry(() =>
      Promise.all([
        db
          .select()
          .from(menuCategories)
          .orderBy(menuCategories.sortOrder, menuCategories.id),
        db.select(productShape).from(products).orderBy(products.id),
      ])
    );

    const items = rawItems.map((p: any) => ({
      ...p,
      shortCode: p.shortCode || '',
      isFavorite: Boolean(p.isFavorite),
      imageUrl: p.imageUrl || '',
      variants: Array.isArray(p.variants) ? p.variants : [],
      addons: Array.isArray(p.addons) ? p.addons : [],
      trackInventory: Boolean(p.trackInventory),
      stockQuantity: p.stockQuantity ?? '0.00',
      lowStockThreshold: p.lowStockThreshold ?? '5.00',
      unit: p.unit || 'pcs',
    }));

    res.json({ categories, products: items });
  } catch (error) {
    console.error('Get menu error:', error);
    res.status(500).json({ error: 'Failed to load menu' });
  }
});

apiRouter.post('/menu/categories', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, sortOrder } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const inserted = await db
      .insert(menuCategories)
      .values({
        name: name.trim(),
        sortOrder: Number(sortOrder || 0),
        active: true,
      })
      .returning();
    broadcastSync(['menu'], req.actor?.name);
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create category error:', error);
    res.status(500).json({ error: 'Failed to create category' });
  }
});

apiRouter.post('/menu/categories/reorder', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map((v: any) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    if (orderedIds.length === 0) {
      return res.status(400).json({ error: 'orderedIds array is required' });
    }
    await db.transaction(async (tx) => {
      for (let idx = 0; idx < orderedIds.length; idx += 1) {
        await tx
          .update(menuCategories)
          .set({ sortOrder: idx + 1 })
          .where(eq(menuCategories.id, orderedIds[idx]));
      }
    });
    broadcastSync(['menu'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Reorder categories error:', error);
    res.status(500).json({ error: 'Failed to reorder categories' });
  }
});

apiRouter.put('/menu/categories/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid category ID' });
    const { name, sortOrder, active } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const updated = await db
      .update(menuCategories)
      .set({
        name: name.trim(),
        ...(sortOrder !== undefined ? { sortOrder: Number(sortOrder || 0) } : {}),
        ...(typeof active === 'boolean' ? { active } : {}),
      })
      .where(eq(menuCategories.id, id))
      .returning();
    if (!updated[0]) return res.status(404).json({ error: 'Category not found' });
    broadcastSync(['menu'], req.actor?.name);
    res.json(updated[0]);
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({ error: 'Failed to update category' });
  }
});

apiRouter.delete('/menu/categories/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid category ID' });
    await db.delete(menuCategories).where(eq(menuCategories.id, id));
    broadcastSync(['menu'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete category error:', error);
    res.status(500).json({ error: 'Failed to delete category' });
  }
});

apiRouter.post('/menu/products', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      categoryId,
      name,
      shortCode,
      description,
      imageUrl,
      price,
      taxRate,
      isVeg,
      isFavorite,
      available,
      variants,
      addons,
      trackInventory,
      stockQuantity,
      lowStockThreshold,
      unit,
    } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || Number(price) < 0) {
      return res.status(400).json({ error: 'Valid product name and price are required' });
    }
    const inserted = await db
      .insert(products)
      .values({
        categoryId: categoryId ? Number(categoryId) : null,
        name: name.trim(),
        shortCode: typeof shortCode === 'string' ? shortCode.trim().toUpperCase().slice(0, 24) : '',
        description: typeof description === 'string' ? description.trim() : '',
        imageUrl: sanitizeImageUrl(imageUrl),
        price: round2(Number(price)).toFixed(2),
        taxRate: round2(Number(taxRate ?? 5)).toFixed(2),
        isVeg: isVeg !== false,
        isFavorite: Boolean(isFavorite),
        available: available !== false,
        variants: sanitizeVariants(variants),
        addons: sanitizeAddons(addons),
        trackInventory: Boolean(trackInventory),
        stockQuantity: Math.max(0, round2(Number(stockQuantity ?? 0))).toFixed(2),
        lowStockThreshold: Math.max(0, round2(Number(lowStockThreshold ?? 5))).toFixed(2),
        unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 20) : 'pcs',
      })
      .returning();
    broadcastSync(['menu'], req.actor?.name);
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ error: 'Failed to create menu item' });
  }
});

apiRouter.put('/menu/products/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product ID' });
    const {
      categoryId,
      name,
      shortCode,
      description,
      imageUrl,
      price,
      taxRate,
      isVeg,
      isFavorite,
      available,
      variants,
      addons,
      trackInventory,
      stockQuantity,
      lowStockThreshold,
      unit,
    } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || Number(price) < 0) {
      return res.status(400).json({ error: 'Valid product name and price are required' });
    }
    const updatePayload: Record<string, any> = {
      categoryId: categoryId ? Number(categoryId) : null,
      name: name.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      price: round2(Number(price)).toFixed(2),
      taxRate: round2(Number(taxRate ?? 5)).toFixed(2),
      isVeg: isVeg !== false,
      available: available !== false,
    };
    if (shortCode !== undefined) {
      updatePayload.shortCode = typeof shortCode === 'string' ? shortCode.trim().toUpperCase().slice(0, 24) : '';
    }
    if (isFavorite !== undefined) updatePayload.isFavorite = Boolean(isFavorite);
    if (imageUrl !== undefined) updatePayload.imageUrl = sanitizeImageUrl(imageUrl);
    if (variants !== undefined) updatePayload.variants = sanitizeVariants(variants);
    if (addons !== undefined) updatePayload.addons = sanitizeAddons(addons);
    if (trackInventory !== undefined) updatePayload.trackInventory = Boolean(trackInventory);
    if (stockQuantity !== undefined) {
      updatePayload.stockQuantity = Math.max(0, round2(Number(stockQuantity))).toFixed(2);
    }
    if (lowStockThreshold !== undefined) {
      updatePayload.lowStockThreshold = Math.max(0, round2(Number(lowStockThreshold))).toFixed(2);
    }
    if (typeof unit === 'string' && unit.trim()) {
      updatePayload.unit = unit.trim().slice(0, 20);
    }

    const updated = await db
      .update(products)
      .set(updatePayload)
      .where(eq(products.id, id))
      .returning();
    if (!updated[0]) return res.status(404).json({ error: 'Product not found' });
    broadcastSync(['menu'], req.actor?.name);
    res.json(updated[0]);
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ error: 'Failed to update menu item' });
  }
});

apiRouter.patch('/menu/products/:id/favorite', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product ID' });
    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Product not found' });

    const nextFav = typeof req.body?.isFavorite === 'boolean' ? req.body.isFavorite : !existing.isFavorite;
    const [updated] = await db
      .update(products)
      .set({ isFavorite: nextFav })
      .where(eq(products.id, id))
      .returning();
    broadcastSync(['menu'], req.actor?.name);
    res.json(updated);
  } catch (error) {
    console.error('Toggle favorite error:', error);
    res.status(500).json({ error: 'Failed to update favorite status' });
  }
});

apiRouter.patch('/menu/products/:id/stock', async (req: AuthRequest, res: Response) => {
  try {
    if (
      req.actor?.role !== 'admin' &&
      !req.actor?.permissions?.canManagePurchases &&
      !req.actor?.permissions?.canManageSettings
    ) {
      return res.status(403).json({ error: 'Permission required to update inventory stock' });
    }
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product ID' });

    const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Product not found' });

    const { available, trackInventory, stockQuantity, lowStockThreshold, unit, delta } = req.body || {};
    const updateData: Record<string, any> = {};

    if (typeof available === 'boolean') updateData.available = available;
    if (typeof trackInventory === 'boolean') updateData.trackInventory = trackInventory;
    if (typeof delta === 'number' && Number.isFinite(delta)) {
      const nextQty = Math.max(0, round2(Number(existing.stockQuantity || 0) + delta));
      updateData.stockQuantity = nextQty.toFixed(2);
      updateData.trackInventory = true;
    } else if (stockQuantity !== undefined) {
      updateData.stockQuantity = Math.max(0, round2(Number(stockQuantity))).toFixed(2);
    }
    if (lowStockThreshold !== undefined) {
      updateData.lowStockThreshold = Math.max(0, round2(Number(lowStockThreshold))).toFixed(2);
    }
    if (typeof unit === 'string' && unit.trim()) {
      updateData.unit = unit.trim().slice(0, 20);
    }

    const [updated] = await db
      .update(products)
      .set(updateData)
      .where(eq(products.id, id))
      .returning();

    broadcastSync(['menu'], req.actor?.name);
    res.json(updated);
  } catch (error) {
    console.error('Update stock error:', error);
    res.status(500).json({ error: 'Failed to update product stock' });
  }
});

apiRouter.delete('/menu/products/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid product ID' });
    await db.delete(products).where(eq(products.id, id));
    broadcastSync(['menu'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ error: 'Failed to delete menu item' });
  }
});

// ============================================================
// BILLS & POS BILLING
// ============================================================
function summarizeFoodHistoryFromBills(
  priorBills: Array<{
    id: number;
    billedAt: Date;
    items: Array<{ productName: string; quantity: number }>;
  }>
): { favouriteFood: string | null; lastOrderedFood: string | null; lastVisitAt: string | null } {
  if (priorBills.length === 0) {
    return { favouriteFood: null, lastOrderedFood: null, lastVisitAt: null };
  }

  const newest = priorBills[0];
  const lastItems = newest.items;
  const lastOrderedFood =
    lastItems.length > 0
      ? lastItems
          .map((it) => (it.quantity > 1 ? `${it.productName} x${it.quantity}` : it.productName))
          .join(', ')
      : null;

  const counts = new Map<string, { name: string; totalQty: number; orders: number }>();
  for (const b of priorBills) {
    const seenInBill = new Set<string>();
    for (const it of b.items) {
      const key = it.productName.trim().toLowerCase();
      if (!key) continue;
      const cur = counts.get(key) ?? { name: it.productName.trim(), totalQty: 0, orders: 0 };
      cur.totalQty += it.quantity;
      if (!seenInBill.has(key)) {
        cur.orders += 1;
        seenInBill.add(key);
      }
      counts.set(key, cur);
    }
  }

  let top: { name: string; totalQty: number; orders: number } | null = null;
  for (const entry of counts.values()) {
    if (
      !top ||
      entry.totalQty > top.totalQty ||
      (entry.totalQty === top.totalQty && entry.orders > top.orders)
    ) {
      top = entry;
    }
  }

  const favouriteFood = top
    ? top.totalQty > 1
      ? `${top.name} (${top.totalQty}x)`
      : top.name
    : null;

  return {
    favouriteFood,
    lastOrderedFood,
    lastVisitAt: newest.billedAt ? new Date(newest.billedAt).toISOString() : null,
  };
}

async function computeCustomerFoodInsights(customerIds: number[]) {
  const insightsMap = new Map<
    number,
    { favouriteFood: string | null; lastOrderedFood: string | null; lastVisitAt: string | null }
  >();
  if (customerIds.length === 0) return insightsMap;

  const billCols = await getTableColumns('bills');
  if (billCols.size > 0 && !billCols.has('customer_id')) {
    return insightsMap;
  }

  const custBills = await db
    .select({
      id: bills.id,
      customerId: bills.customerId,
      billedAt: bills.billedAt,
    })
    .from(bills)
    .where(inArray(bills.customerId, customerIds))
    .orderBy(desc(bills.billedAt), desc(bills.id));

  if (custBills.length === 0) return insightsMap;

  const custBillIds = custBills.map((b) => b.id);
  const custItems = await db
    .select({
      billId: billItems.billId,
      productName: billItems.productName,
      quantity: billItems.quantity,
    })
    .from(billItems)
    .where(inArray(billItems.billId, custBillIds))
    .orderBy(billItems.id);

  const itemsByBill = new Map<number, Array<{ productName: string; quantity: number }>>();
  for (const it of custItems) {
    const arr = itemsByBill.get(it.billId) ?? [];
    arr.push({ productName: it.productName, quantity: it.quantity });
    itemsByBill.set(it.billId, arr);
  }

  const billsByCustomer = new Map<
    number,
    Array<{ id: number; billedAt: Date; items: Array<{ productName: string; quantity: number }> }>
  >();
  for (const b of custBills) {
    if (!b.customerId) continue;
    const arr = billsByCustomer.get(b.customerId) ?? [];
    arr.push({
      id: b.id,
      billedAt: b.billedAt,
      items: itemsByBill.get(b.id) ?? [],
    });
    billsByCustomer.set(b.customerId, arr);
  }

  for (const [cid, cBills] of billsByCustomer.entries()) {
    insightsMap.set(cid, summarizeFoodHistoryFromBills(cBills));
  }
  return insightsMap;
}

async function getBillSelectShape() {
  const billCols = await getTableColumns('bills');
  const hasCustId = billCols.has('customer_id');
  const hasLoyaltyCols =
    billCols.has('loyalty_discount_amount') &&
    billCols.has('loyalty_points_earned') &&
    billCols.has('loyalty_points_redeemed');
  const hasAdditionalCharges = billCols.has('additional_charges');

  return {
    shape: {
      id: bills.id,
      billNumber: bills.billNumber,
      orderId: bills.orderId,
      tableId: bills.tableId,
      tableName: bills.tableName,
      customerName: bills.customerName,
      customerPhone: bills.customerPhone,
      employeeId: bills.employeeId,
      employeeName: bills.employeeName,
      subtotal: bills.subtotal,
      discountAmount: bills.discountAmount,
      taxAmount: bills.taxAmount,
      totalAmount: bills.totalAmount,
      paidAmount: bills.paidAmount,
      outstandingAmount: bills.outstandingAmount,
      refundAmount: bills.refundAmount,
      paymentMethod: bills.paymentMethod,
      paymentStatus: bills.paymentStatus,
      notes: bills.notes,
      billedAt: bills.billedAt,
      createdAt: bills.createdAt,
      ...(hasCustId ? { customerId: bills.customerId } : {}),
      ...(hasAdditionalCharges ? { additionalCharges: bills.additionalCharges } : {}),
      ...(hasLoyaltyCols
        ? {
            loyaltyDiscountAmount: bills.loyaltyDiscountAmount,
            loyaltyPointsEarned: bills.loyaltyPointsEarned,
            loyaltyPointsRedeemed: bills.loyaltyPointsRedeemed,
          }
        : {}),
    },
    hasCustId,
    hasLoyaltyCols,
    hasAdditionalCharges,
  };
}

function normalizeBillRow(row: any): typeof bills.$inferSelect {
  return {
    ...row,
    customerId: row?.customerId ?? null,
    additionalCharges: row?.additionalCharges ?? '0.00',
    loyaltyDiscountAmount: row?.loyaltyDiscountAmount ?? '0.00',
    loyaltyPointsEarned: row?.loyaltyPointsEarned ?? 0,
    loyaltyPointsRedeemed: row?.loyaltyPointsRedeemed ?? 0,
  };
}

async function hydrateBills(billRows: Array<typeof bills.$inferSelect>) {
  if (billRows.length === 0) return [];
  const billIds = billRows.map((b) => b.id);
  const allItems = await db
    .select()
    .from(billItems)
    .where(inArray(billItems.billId, billIds))
    .orderBy(billItems.id);
  const allPayments = await db
    .select()
    .from(payments)
    .where(inArray(payments.billId, billIds))
    .orderBy(payments.paidAt);

  const customerIds = Array.from(
    new Set(billRows.map((b) => b.customerId).filter((cid): cid is number => cid !== null && cid > 0))
  );

  let customerBalanceMap = new Map<number, number>();
  const customerBillsMap = new Map<
    number,
    Array<{ id: number; billedAt: Date; items: Array<{ productName: string; quantity: number }> }>
  >();

  if (customerIds.length > 0) {
    try {
      const [customerCols, billCols] = await Promise.all([
        getTableColumns('customers'),
        getTableColumns('bills'),
      ]);
      if (customerCols.size > 0 && (billCols.size === 0 || billCols.has('customer_id'))) {
        const customerRows = await db
          .select({ id: customers.id, pointsBalance: customers.pointsBalance })
          .from(customers)
          .where(inArray(customers.id, customerIds));
        customerBalanceMap = new Map<number, number>(
          customerRows.map((c) => [c.id, c.pointsBalance])
        );

        // Fetch customer's historical bills to compute favourite & last ordered food prior to each bill
        const histBills = await db
          .select({
            id: bills.id,
            customerId: bills.customerId,
            billedAt: bills.billedAt,
          })
          .from(bills)
          .where(inArray(bills.customerId, customerIds))
          .orderBy(desc(bills.billedAt), desc(bills.id));

      const histBillIds = histBills.map((b) => b.id);
      const histItems =
        histBillIds.length > 0
          ? await db
              .select({
                billId: billItems.billId,
                productName: billItems.productName,
                quantity: billItems.quantity,
              })
              .from(billItems)
              .where(inArray(billItems.billId, histBillIds))
              .orderBy(billItems.id)
          : [];
      const histItemsMap = new Map<number, Array<{ productName: string; quantity: number }>>();
      for (const it of histItems) {
        const arr = histItemsMap.get(it.billId) ?? [];
        arr.push({ productName: it.productName, quantity: it.quantity });
        histItemsMap.set(it.billId, arr);
      }

        for (const hb of histBills) {
          if (!hb.customerId) continue;
          const arr = customerBillsMap.get(hb.customerId) ?? [];
          arr.push({
            id: hb.id,
            billedAt: hb.billedAt,
            items: histItemsMap.get(hb.id) ?? [],
          });
          customerBillsMap.set(hb.customerId, arr);
        }
      }
    } catch (insightErr) {
      console.warn('Non-fatal customer insights warning in hydrateBills:', insightErr);
    }
  }

  const itemsMap = new Map<number, Array<typeof billItems.$inferSelect>>();
  for (const item of allItems) {
    const arr = itemsMap.get(item.billId) ?? [];
    arr.push(item);
    itemsMap.set(item.billId, arr);
  }

  const paymentsMap = new Map<number, Array<typeof payments.$inferSelect>>();
  for (const pay of allPayments) {
    const arr = paymentsMap.get(pay.billId) ?? [];
    arr.push(pay);
    paymentsMap.set(pay.billId, arr);
  }

  const orderIds = Array.from(
    new Set(billRows.map((b) => b.orderId).filter((oid): oid is number => oid !== null && oid > 0))
  );
  const orderTypeMap = new Map<number, string>();
  if (orderIds.length > 0) {
    try {
      const ordRows = await db
        .select({ id: orders.id, orderType: orders.orderType })
        .from(orders)
        .where(inArray(orders.id, orderIds));
      for (const o of ordRows) {
        if (o.orderType) orderTypeMap.set(o.id, o.orderType);
      }
    } catch {
      // ignore non-fatal orderType lookup error
    }
  }

  return billRows.map((b) => {
    let customerFavouriteFood: string | null = null;
    let customerLastOrderFood: string | null = null;
    if (b.customerId) {
      const bTime = new Date(b.billedAt).getTime();
      const priorBills = (customerBillsMap.get(b.customerId) ?? []).filter((hb) => {
        const hbTime = new Date(hb.billedAt).getTime();
        return hbTime < bTime || (hbTime === bTime && hb.id < b.id);
      });
      const summary = summarizeFoodHistoryFromBills(priorBills);
      customerFavouriteFood = summary.favouriteFood;
      customerLastOrderFood = summary.lastOrderedFood;
    }

    const resolvedOrderType =
      (b.orderId ? orderTypeMap.get(b.orderId) : undefined) ??
      (b.tableId != null
        ? 'dine_in'
        : /delivery/i.test(b.tableName || '')
        ? 'delivery'
        : 'takeaway');

    return {
      ...b,
      orderType: resolvedOrderType,
      customerPointsBalance:
        b.customerId != null ? (customerBalanceMap.get(b.customerId) ?? null) : null,
      customerFavouriteFood,
      customerLastOrderFood,
      items: itemsMap.get(b.id) ?? [],
      payments: paymentsMap.get(b.id) ?? [],
    };
  });
}

apiRouter.get('/bills', async (req: AuthRequest, res: Response) => {
  try {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 100)));
    const { shape } = await getBillSelectShape();
    const rows = await withTransientRetry(() =>
      db
        .select(shape)
        .from(bills)
        .orderBy(desc(bills.billedAt), desc(bills.id))
        .limit(limit)
    );
    res.json(await hydrateBills(rows.map(normalizeBillRow)));
  } catch (error) {
    console.error('Get bills error:', error);
    res.status(500).json({ error: 'Failed to fetch bills' });
  }
});

apiRouter.post('/bills', async (req: AuthRequest, res: Response) => {
  try {
    const cafeSettings = await getSettingsRow();
    const {
      tableId,
      orderId,
      orderType,
      customerId,
      customerName,
      customerPhone,
      items,
      selectedOfferId,
      manualDiscount = 0,
      discountAmount = 0,
      additionalCharges = 0,
      paymentMethod,
      cashAmount = 0,
      upiAmount = 0,
      cardAmount = 0,
      notes = '',
      employeeId,
      employeeName,
      sendToLaptopPrinter = false,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required to generate a bill' });
    }

    const extraCharges = Math.max(0, round2(Number(additionalCharges || 0)));
    const taxEnabled = cafeSettings?.taxEnabled ?? true;
    let subtotal = 0;
    let itemDiscountSum = 0;
    let rawTaxAfterItemDisc = 0;
    let rawTaxBeforeDisc = 0;

    const preparedItems = items
      .filter((i: any) => i && typeof i.productName === 'string' && Number(i.quantity) > 0)
      .map((i: any) => {
        const qty = Math.max(1, Math.floor(Number(i.quantity)));
        const price = Math.max(0, round2(Number(i.unitPrice || 0)));
        const rate = taxEnabled ? Math.max(0, round2(Number(i.taxRate ?? cafeSettings?.defaultTaxRate ?? 5))) : 0;
        const parsedNotes = parseLegacyItemDiscount(typeof i.notes === 'string' ? i.notes : '');
        const rawItemDisc =
          i.discountAmount !== undefined && i.discountAmount !== null
            ? Number(i.discountAmount)
            : parsedNotes.itemDiscount;
        const lineSub = round2(price * qty);
        const itemDisc = Math.min(lineSub, Math.max(0, round2(rawItemDisc || 0)));
        const netLine = Math.max(0, round2(lineSub - itemDisc));
        const lineTax = round2(netLine * (rate / 100));
        subtotal += lineSub;
        itemDiscountSum += itemDisc;
        rawTaxAfterItemDisc += netLine * (rate / 100);
        rawTaxBeforeDisc += lineSub * (rate / 100);
        return {
          productId: typeof i.productId === 'number' ? i.productId : null,
          productName: String(i.productName).trim(),
          quantity: qty,
          unitPrice: price.toFixed(2),
          discountAmount: itemDisc.toFixed(2),
          taxRate: rate.toFixed(2),
          taxAmount: lineTax.toFixed(2),
          lineTotal: round2(netLine + lineTax).toFixed(2),
          notes:
            i.discountAmount !== undefined && i.discountAmount !== null
              ? typeof i.notes === 'string'
                ? i.notes.trim()
                : ''
              : parsedNotes.notes,
        };
      });

    if (preparedItems.length === 0) {
      return res.status(400).json({ error: 'Bill must contain valid items' });
    }

    subtotal = round2(subtotal);
    itemDiscountSum = round2(itemDiscountSum);
    const requestedDiscount = Math.max(0, round2(Number(discountAmount || 0)));
    const cappedDiscount = Math.min(subtotal, Math.max(itemDiscountSum, requestedDiscount));
    const billLevelDiscount = Math.max(0, round2(cappedDiscount - itemDiscountSum));

    if (cappedDiscount > 0 && req.actor?.role !== 'admin' && !req.actor?.permissions?.canDiscount) {
      return res.status(403).json({ error: 'You do not have permission to apply discounts' });
    }

    const validMethods = ['cash', 'upi', 'card', 'split', 'credit'];
    if (!validMethods.includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid payment method' });
    }

    const candidateEmpId =
      typeof employeeId === 'number' && Number.isInteger(employeeId) && employeeId > 0
        ? employeeId
        : req.actor?.employeeId ?? null;
    let billEmpId: number | null = null;
    let billEmpName = req.actor?.name || 'Staff';
    if (candidateEmpId) {
      try {
        const empLookup = await db
          .select({ id: employees.id, name: employees.name })
          .from(employees)
          .where(eq(employees.id, candidateEmpId))
          .limit(1);
        if (empLookup[0]) {
          billEmpId = empLookup[0].id;
          billEmpName = empLookup[0].name;
        }
      } catch {
        billEmpId = null;
      }
    }
    if (!billEmpId && typeof employeeName === 'string' && employeeName.trim()) {
      billEmpName = employeeName.trim();
    }

    let resolvedTableId: number | null = null;
    let tableName =
      orderType === 'delivery'
        ? 'Delivery'
        : orderType === 'takeaway'
        ? 'Takeaway'
        : 'Counter / Takeaway';
    if (tableId) {
      const tblShape = await getCafeTableSelectShape();
      const [tbl]: any[] = await db
        .select(tblShape)
        .from(cafeTables)
        .where(eq(cafeTables.id, Number(tableId)))
        .limit(1);
      if (tbl) {
        resolvedTableId = tbl.id;
        tableName = tbl.name;
      }
    }

    const prefix = cafeSettings?.billPrefix || 'KC';
    const datePart = getTodayIST().replace(/-/g, '');
    const maxRows = await withTransientRetry(() =>
      db.select({ maxId: sql<number>`coalesce(max(${bills.id}), 0)::int` }).from(bills)
    );
    const nextSeq = (maxRows[0]?.maxId ?? 0) + 1;
    const seq = String(nextSeq).padStart(4, '0');
    const billNumber = `${prefix}-${datePart}-${seq}-${Math.floor(10 + Math.random() * 89)}`;

    const cleanName = typeof customerName === 'string' ? customerName.trim() : '';
    const cleanPhone = typeof customerPhone === 'string' ? customerPhone.trim() : '';
    const loyaltyEnabled = cafeSettings?.loyaltyEnabled ?? true;
    const loyaltyPointsPerBill = Math.max(0, Math.floor(Number(cafeSettings?.loyaltyPointsPerBill ?? 5)));
    const loyaltyMinBillAmount = Math.max(0, Number(cafeSettings?.loyaltyMinBillAmount ?? 150));

    const [{ shape: billSelectShape, hasCustId: hasBillCustId, hasLoyaltyCols: hasBillLoyaltyCols, hasAdditionalCharges: hasBillAdditionalCharges }, customerCols, loyaltyTxCols, orderCols, tableCols] =
      await Promise.all([
        getBillSelectShape(),
        getTableColumns('customers'),
        getTableColumns('loyalty_transactions'),
        getTableColumns('orders'),
        getTableColumns('cafe_tables'),
      ]);

    const requestedOrderId = orderId && Number(orderId) > 0 ? Number(orderId) : null;

    const createdBill = await withTransientRetry(() =>
      db.transaction(async (tx) => {
        // Lock table and/or order to prevent double billing from concurrent clicks
        let validOrderId: number | null = null;
        if (resolvedTableId) {
          const lockTblRes: any = await tx.execute(
            sql`SELECT id, current_order_id FROM cafe_tables WHERE id = ${resolvedTableId} FOR UPDATE`
          );
          const lockedTbl = lockTblRes?.rows?.[0];
          if (!requestedOrderId && lockedTbl?.current_order_id) {
            validOrderId = Number(lockedTbl.current_order_id);
          }
        }
        if (requestedOrderId) {
          validOrderId = requestedOrderId;
        }
        if (validOrderId) {
          const lockOrdRes: any = await tx.execute(
            sql`SELECT id, status, bill_id FROM orders WHERE id = ${validOrderId} FOR UPDATE`
          );
          const lockedOrd = lockOrdRes?.rows?.[0];
          if (!lockedOrd) {
            validOrderId = null;
          } else if (lockedOrd.status === 'completed' || lockedOrd.bill_id) {
            const err: any = new Error('This order has already been billed and settled.');
            err.status = 409;
            throw err;
          }
        }

        const targetCustomer =
          customerCols.size > 0
            ? await resolveCustomerInTx(tx, {
                customerId: typeof customerId === 'number' ? customerId : null,
                customerName: cleanName,
                customerPhone: cleanPhone,
              })
            : null;

        const redeemPts = 0;
        const loyaltyDiscount = 0;

        const afterItemDisc = Math.max(0, round2(subtotal - itemDiscountSum));
        const taxAmount =
          itemDiscountSum > 0
            ? round2(
                rawTaxAfterItemDisc *
                  (afterItemDisc > 0 ? Math.max(0, afterItemDisc - billLevelDiscount) / afterItemDisc : 1)
              )
            : round2(rawTaxBeforeDisc * (subtotal > 0 ? Math.max(0, subtotal - cappedDiscount) / subtotal : 1));
        const cgstAmount = round2(taxAmount / 2);
        const sgstAmount = round2(taxAmount - cgstAmount);
        const totalAmount = round2(Math.max(0, subtotal - cappedDiscount + taxAmount + extraCharges));

        let cashPaid = 0;
        let upiPaid = 0;
        let cardPaid = 0;

        if (paymentMethod === 'cash') {
          cashPaid =
            cashAmount !== undefined && cashAmount !== null && Number(cashAmount) >= 0
              ? Math.min(totalAmount, round2(Number(cashAmount)))
              : totalAmount;
        } else if (paymentMethod === 'upi') {
          upiPaid =
            upiAmount !== undefined && upiAmount !== null && Number(upiAmount) >= 0
              ? Math.min(totalAmount, round2(Number(upiAmount)))
              : totalAmount;
        } else if (paymentMethod === 'card') {
          cardPaid =
            cardAmount !== undefined && cardAmount !== null && Number(cardAmount) >= 0
              ? Math.min(totalAmount, round2(Number(cardAmount)))
              : totalAmount;
        } else if (paymentMethod === 'split') {
          cashPaid = Math.max(0, round2(Number(cashAmount || 0)));
          upiPaid = Math.max(0, round2(Number(upiAmount || 0)));
          cardPaid = Math.max(0, round2(Number(cardAmount || 0)));
          if (round2(cashPaid + upiPaid + cardPaid) > totalAmount + 0.01) {
            const err: any = new Error('Split payment total cannot exceed Grand Total');
            err.status = 400;
            throw err;
          }
        } else if (paymentMethod === 'credit') {
          cashPaid = 0;
          upiPaid = 0;
          cardPaid = 0;
        }

        const paidAmount = round2(cashPaid + upiPaid + cardPaid);
        const outstandingAmount = Math.max(0, round2(totalAmount - paidAmount));
        const paymentStatus =
          outstandingAmount <= 0.01 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

        const earnedPoints =
          loyaltyEnabled &&
          targetCustomer &&
          totalAmount > 0 &&
          totalAmount >= loyaltyMinBillAmount &&
          loyaltyPointsPerBill > 0
            ? loyaltyPointsPerBill
            : 0;

        const billEntries: Array<[string, any]> = [
          ['bill_number', billNumber],
          ['order_id', validOrderId],
          ['table_id', resolvedTableId],
          ['table_name', tableName],
          ['customer_name', cleanName || targetCustomer?.name || ''],
          ['customer_phone', cleanPhone || targetCustomer?.phone || ''],
          ['employee_id', billEmpId],
          ['employee_name', billEmpName],
          ['subtotal', subtotal.toFixed(2)],
          ['discount_amount', cappedDiscount.toFixed(2)],
          ['tax_amount', taxAmount.toFixed(2)],
          ['total_amount', totalAmount.toFixed(2)],
          ['paid_amount', paidAmount.toFixed(2)],
          ['outstanding_amount', outstandingAmount.toFixed(2)],
          ['refund_amount', '0.00'],
          ['payment_method', paymentMethod],
          ['payment_status', paymentStatus],
          ['notes', typeof notes === 'string' ? notes.trim() : ''],
          ['billed_at', new Date()],
        ];
        if (hasBillCustId) {
          billEntries.push(['customer_id', targetCustomer?.id ?? null]);
        }
        if (hasBillAdditionalCharges) {
          billEntries.push(['additional_charges', extraCharges.toFixed(2)]);
        }
        if (hasBillLoyaltyCols) {
          billEntries.push(['loyalty_discount_amount', loyaltyDiscount.toFixed(2)]);
          billEntries.push(['loyalty_points_earned', earnedPoints]);
          billEntries.push(['loyalty_points_redeemed', redeemPts]);
        }

        const insertedBillId = await insertRowReturningId(tx, 'bills', billEntries);
        const [rawInsertedBill] = await tx
          .select(billSelectShape)
          .from(bills)
          .where(eq(bills.id, insertedBillId))
          .limit(1);
        const insertedBill = normalizeBillRow(rawInsertedBill);

        await tx.insert(billItems).values(
          preparedItems.map((it) => ({
            billId: insertedBill.id,
            ...it,
          }))
        );

        if (cashPaid > 0) {
          await tx.insert(payments).values({
            billId: insertedBill.id,
            amount: cashPaid.toFixed(2),
            method: 'cash',
            collectedByEmployeeId: billEmpId,
            collectedByName: billEmpName,
            notes: 'Bill settlement (Cash)',
          });
        }

        if (upiPaid > 0) {
          await tx.insert(payments).values({
            billId: insertedBill.id,
            amount: upiPaid.toFixed(2),
            method: 'upi',
            collectedByEmployeeId: billEmpId,
            collectedByName: billEmpName,
            notes: 'Bill settlement (UPI)',
          });
        }

        if (cardPaid > 0) {
          await tx.insert(payments).values({
            billId: insertedBill.id,
            amount: cardPaid.toFixed(2),
            method: 'card',
            collectedByEmployeeId: billEmpId,
            collectedByName: billEmpName,
            notes: 'Bill settlement (Card)',
          });
        }

        const prodCols = await getTableColumns('products');
        if (prodCols.has('track_inventory') && prodCols.has('stock_quantity')) {
          const qtyByProd = new Map<number, number>();
          for (const it of preparedItems) {
            if (it.productId) {
              qtyByProd.set(it.productId, (qtyByProd.get(it.productId) ?? 0) + it.quantity);
            }
          }
          for (const [pid, qtySold] of qtyByProd.entries()) {
            await tx.execute(
              sql`UPDATE products SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 0) - ${qtySold}) WHERE id = ${pid} AND track_inventory = true`
            );
          }
        }

        if (targetCustomer) {
          const nextBalance = Math.max(0, targetCustomer.pointsBalance - redeemPts + earnedPoints);
          await tx
            .update(customers)
            .set({
              pointsBalance: nextBalance,
              lifetimePointsEarned: targetCustomer.lifetimePointsEarned + earnedPoints,
              lifetimePointsRedeemed: targetCustomer.lifetimePointsRedeemed + redeemPts,
              totalSpent: round2(Number(targetCustomer.totalSpent) + totalAmount).toFixed(2),
              visitsCount: targetCustomer.visitsCount + 1,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, targetCustomer.id));

          if (loyaltyTxCols.size > 0 && redeemPts > 0) {
            await tx.insert(loyaltyTransactions).values({
              customerId: targetCustomer.id,
              billId: insertedBill.id,
              type: 'redeem',
              points: -redeemPts,
              amountValue: loyaltyDiscount.toFixed(2),
              description: `Redeemed ${redeemPts} pts on Bill ${billNumber}`,
              employeeName: billEmpName,
            });
          }

          if (loyaltyTxCols.size > 0 && earnedPoints > 0) {
            await tx.insert(loyaltyTransactions).values({
              customerId: targetCustomer.id,
              billId: insertedBill.id,
              type: 'earn',
              points: earnedPoints,
              amountValue: totalAmount.toFixed(2),
              description: `Earned ${earnedPoints} pts on Bill ${billNumber}`,
              employeeName: billEmpName,
            });
          }
        }

        if (validOrderId) {
          const now = new Date();
          const orderDoneSet: Record<string, any> = {
            status: 'completed',
            customerId: targetCustomer?.id ?? null,
            customerName: cleanName || targetCustomer?.name || '',
            customerPhone: cleanPhone || targetCustomer?.phone || '',
            selectedOfferId:
              typeof selectedOfferId === 'number' && selectedOfferId > 0 ? selectedOfferId : null,
            manualDiscount: Math.max(0, round2(Number(manualDiscount || 0))).toFixed(2),
            itemDiscountAmount: itemDiscountSum.toFixed(2),
            billDiscountAmount: billLevelDiscount.toFixed(2),
            discountAmount: cappedDiscount.toFixed(2),
            additionalCharges: extraCharges.toFixed(2),
            subtotal: subtotal.toFixed(2),
            cgstAmount: cgstAmount.toFixed(2),
            sgstAmount: sgstAmount.toFixed(2),
            taxAmount: taxAmount.toFixed(2),
            totalAmount: totalAmount.toFixed(2),
            paymentMethod,
            paymentStatus,
            billId: insertedBill.id,
            billNumber: insertedBill.billNumber,
          };
          if (orderCols.size === 0 || orderCols.has('updated_at')) {
            orderDoneSet.updatedAt = now;
          }
          await tx
            .update(orders)
            .set(orderDoneSet)
            .where(eq(orders.id, validOrderId));
        }

        if (resolvedTableId) {
          const tableDoneSet: Record<string, any> = {
            status: 'available',
            currentOrderId: null,
          };
          if (tableCols.size === 0 || tableCols.has('updated_at')) {
            tableDoneSet.updatedAt = new Date();
          }
          await tx
            .update(cafeTables)
            .set(tableDoneSet)
            .where(eq(cafeTables.id, resolvedTableId));
        }

        return insertedBill;
      })
    );

    const [hydrated] = await hydrateBills([createdBill]);

    broadcastSync(['bills', 'tables', 'orders', 'loyalty', 'menu'], billEmpName);
    if (sendToLaptopPrinter) {
      broadcastSync(['bills'], billEmpName, {
        type: 'print:bill',
        billId: createdBill.id,
        billNumber: createdBill.billNumber,
      });
    }

    res.status(201).json(hydrated);
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 409) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Create bill error:', error);
    const info = extractErrorCode(error);
    if (info.isTransientConn) {
      return res.status(503).json({
        error: 'Database is waking up. Please tap Save Bill again in a moment.',
      });
    }
    const suffix = info.code ? ` (${info.code})` : '';
    res.status(500).json({ error: `Failed to generate bill${suffix}` });
  }
});

apiRouter.post('/bills/:id/payments', async (req: AuthRequest, res: Response) => {
  try {
    const billId = parsePositiveId(req.params.id);
    if (!billId) return res.status(400).json({ error: 'Invalid bill ID' });

    const {
      amount,
      method,
      paymentMethod,
      cashAmount = 0,
      upiAmount = 0,
      cardAmount = 0,
      reference = '',
      notes = '',
      employeeId,
    } = req.body || {};

    const { shape: billSelectShape } = await getBillSelectShape();
    const [rawBill] = await withTransientRetry(() =>
      db.select(billSelectShape).from(bills).where(eq(bills.id, billId)).limit(1)
    );
    if (!rawBill) return res.status(404).json({ error: 'Bill not found' });
    const bill = normalizeBillRow(rawBill);

    const currentOutstanding = round2(Number(bill.outstandingAmount));
    if (currentOutstanding <= 0) {
      return res.status(400).json({ error: 'Bill is already fully paid' });
    }

    const mode = paymentMethod || method;
    let cashPay = 0;
    let upiPay = 0;
    let cardPay = 0;

    if (mode === 'split') {
      cashPay = Math.max(0, round2(Number(cashAmount || 0)));
      upiPay = Math.max(0, round2(Number(upiAmount || 0)));
      cardPay = Math.max(0, round2(Number(cardAmount || 0)));
    } else if (mode === 'cash') {
      cashPay = round2(Number(amount !== undefined && amount !== '' ? amount : cashAmount || 0));
    } else if (mode === 'upi') {
      upiPay = round2(Number(amount !== undefined && amount !== '' ? amount : upiAmount || 0));
    } else if (mode === 'card') {
      cardPay = round2(Number(amount !== undefined && amount !== '' ? amount : cardAmount || 0));
    } else {
      return res.status(400).json({ error: 'Payment method must be cash, upi, card, or split' });
    }

    const payAmt = round2(cashPay + upiPay + cardPay);
    if (payAmt <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }
    if (payAmt > currentOutstanding + 0.01) {
      return res.status(400).json({ error: 'Payment exceeds remaining outstanding amount' });
    }

    const candidateCollectorId =
      typeof employeeId === 'number' && employeeId > 0
        ? employeeId
        : req.actor?.employeeId ?? null;
    let collectorId: number | null = null;
    let collectorName = req.actor?.name || 'Staff';
    if (candidateCollectorId) {
      try {
        const [emp] = await db
          .select({ id: employees.id, name: employees.name })
          .from(employees)
          .where(eq(employees.id, candidateCollectorId))
          .limit(1);
        if (emp) {
          collectorId = emp.id;
          collectorName = emp.name;
        }
      } catch {
        collectorId = null;
      }
    }

    await withTransientRetry(() =>
      db.transaction(async (tx) => {
        if (cashPay > 0) {
          await tx.insert(payments).values({
            billId: bill.id,
            amount: cashPay.toFixed(2),
            method: 'cash',
            reference: typeof reference === 'string' ? reference.trim() : '',
            collectedByEmployeeId: collectorId,
            collectedByName: collectorName,
            notes: typeof notes === 'string' && notes.trim() ? notes.trim() : 'Bill settlement (Cash)',
          });
        }

        if (upiPay > 0) {
          await tx.insert(payments).values({
            billId: bill.id,
            amount: upiPay.toFixed(2),
            method: 'upi',
            reference: typeof reference === 'string' ? reference.trim() : '',
            collectedByEmployeeId: collectorId,
            collectedByName: collectorName,
            notes: typeof notes === 'string' && notes.trim() ? notes.trim() : 'Bill settlement (UPI)',
          });
        }

        if (cardPay > 0) {
          await tx.insert(payments).values({
            billId: bill.id,
            amount: cardPay.toFixed(2),
            method: 'card',
            reference: typeof reference === 'string' ? reference.trim() : '',
            collectedByEmployeeId: collectorId,
            collectedByName: collectorName,
            notes: typeof notes === 'string' && notes.trim() ? notes.trim() : 'Bill settlement (Card)',
          });
        }

        const prevPaid = round2(Number(bill.paidAmount));
        const newPaid = round2(prevPaid + payAmt);
        const netDue = Math.max(0, round2(Number(bill.totalAmount) - Number(bill.refundAmount) - newPaid));
        const newStatus = netDue <= 0.01 ? 'paid' : 'partial';

        const activeMethods = [cashPay > 0 ? 'cash' : null, upiPay > 0 ? 'upi' : null, cardPay > 0 ? 'card' : null].filter(Boolean);
        const settledMethod = activeMethods.length > 1 ? 'split' : (activeMethods[0] as string) || 'cash';
        const nextPaymentMethod =
          prevPaid <= 0.01 && newStatus === 'paid'
            ? settledMethod
            : bill.paymentMethod !== settledMethod && prevPaid > 0.01
            ? 'split'
            : bill.paymentMethod;

        await tx
          .update(bills)
          .set({
            paidAmount: newPaid.toFixed(2),
            outstandingAmount: netDue.toFixed(2),
            paymentStatus: newStatus,
            paymentMethod: nextPaymentMethod,
          })
          .where(eq(bills.id, bill.id));

        if (bill.orderId) {
          await tx
            .update(orders)
            .set({
              paymentStatus: newStatus,
              paymentMethod: nextPaymentMethod,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, bill.orderId));
        }
      })
    );

    const [rawUpdated] = await db
      .select(billSelectShape)
      .from(bills)
      .where(eq(bills.id, billId))
      .limit(1);
    const [hydrated] = await hydrateBills([normalizeBillRow(rawUpdated)]);
    broadcastSync(['bills'], collectorName);
    res.json(hydrated);
  } catch (error: any) {
    console.error('Record bill payment error:', error);
    const info = extractErrorCode(error);
    if (info.isTransientConn) {
      return res.status(503).json({
        error: 'Database is waking up. Please tap Complete Payment again in a moment.',
      });
    }
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

apiRouter.post('/bills/:id/refund', requirePermission('canDeleteBills'), async (req: AuthRequest, res: Response) => {
  try {
    const billId = parsePositiveId(req.params.id);
    if (!billId) return res.status(400).json({ error: 'Invalid bill ID' });
    const refundAmt = round2(Number(req.body?.refundAmount || 0));
    if (refundAmt < 0) return res.status(400).json({ error: 'Invalid refund amount' });

    const { shape: billSelectShape } = await getBillSelectShape();
    const [rawBill] = await db.select(billSelectShape).from(bills).where(eq(bills.id, billId)).limit(1);
    if (!rawBill) return res.status(404).json({ error: 'Bill not found' });
    const bill = normalizeBillRow(rawBill);
    if (refundAmt > Number(bill.totalAmount)) {
      return res.status(400).json({ error: 'Refund cannot exceed bill total' });
    }

    const outstanding = Math.max(0, round2(Number(bill.totalAmount) - refundAmt - Number(bill.paidAmount)));
    const paymentStatus = outstanding <= 0.01 ? 'paid' : Number(bill.paidAmount) > 0 ? 'partial' : 'unpaid';

    await db
      .update(bills)
      .set({
        refundAmount: refundAmt.toFixed(2),
        outstandingAmount: outstanding.toFixed(2),
        paymentStatus,
      })
      .where(eq(bills.id, billId));

    const [rawUpdated] = await db
      .select(billSelectShape)
      .from(bills)
      .where(eq(bills.id, billId))
      .limit(1);
    const [hydrated] = await hydrateBills([normalizeBillRow(rawUpdated)]);
    broadcastSync(['bills'], req.actor?.name);
    res.json(hydrated);
  } catch (error) {
    console.error('Refund bill error:', error);
    res.status(500).json({ error: 'Failed to update refund' });
  }
});

apiRouter.delete('/bills/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const billId = parsePositiveId(req.params.id);
    if (!billId) return res.status(400).json({ error: 'Invalid bill ID' });

    const [{ shape: billSelectShape }, customerCols, loyaltyTxCols] = await Promise.all([
      getBillSelectShape(),
      getTableColumns('customers'),
      getTableColumns('loyalty_transactions'),
    ]);

    await db.transaction(async (tx) => {
      const [rawBill] = await tx
        .select(billSelectShape)
        .from(bills)
        .where(eq(bills.id, billId))
        .limit(1);
      const bill = rawBill ? normalizeBillRow(rawBill) : null;
      if (bill?.customerId && customerCols.size > 0) {
        const [cust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, bill.customerId))
          .limit(1);
        if (cust) {
          const reversedBalance = Math.max(
            0,
            cust.pointsBalance - bill.loyaltyPointsEarned + bill.loyaltyPointsRedeemed
          );
          await tx
            .update(customers)
            .set({
              pointsBalance: reversedBalance,
              lifetimePointsEarned: Math.max(0, cust.lifetimePointsEarned - bill.loyaltyPointsEarned),
              lifetimePointsRedeemed: Math.max(0, cust.lifetimePointsRedeemed - bill.loyaltyPointsRedeemed),
              totalSpent: Math.max(0, round2(Number(cust.totalSpent) - Number(bill.totalAmount))).toFixed(2),
              visitsCount: Math.max(0, cust.visitsCount - 1),
              updatedAt: new Date(),
            })
            .where(eq(customers.id, cust.id));
        }
        if (loyaltyTxCols.size > 0) {
          await tx.delete(loyaltyTransactions).where(eq(loyaltyTransactions.billId, billId));
        }
      }
      await tx.delete(bills).where(eq(bills.id, billId));
    });

    broadcastSync(['bills', 'loyalty'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete bill error:', error);
    res.status(500).json({ error: 'Failed to delete bill' });
  }
});

// ============================================================
// DAILY REPORTS
// ============================================================
apiRouter.get('/reports/daily', async (req: AuthRequest, res: Response) => {
  try {
    const selectedDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayIST();

    const { shape: billSelectShape } = await getBillSelectShape();
    const rawBills = await db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt));
    const allBills = rawBills.map(normalizeBillRow);
    const allPayments = await db.select().from(payments).orderBy(desc(payments.paidAt));

    const billById = new Map(allBills.map((b) => [b.id, b]));

    const dateBills = allBills.filter((b) => toISTDateKey(b.billedAt) === selectedDate);
    const datePayments = allPayments.filter((p) => toISTDateKey(p.paidAt) === selectedDate);

    const upiCollections = datePayments
      .filter((p) => p.method === 'upi')
      .map((p) => {
        const b = billById.get(p.billId);
        return {
          id: p.id,
          billId: p.billId,
          billNumber: b?.billNumber || `#${p.billId}`,
          paidAt: p.paidAt,
          tableName: b?.tableName || 'Counter',
          employeeName: p.collectedByName || b?.employeeName || 'Staff',
          amount: Number(p.amount),
          notes: p.notes || '',
        };
      });

    const cashCollections = datePayments
      .filter((p) => p.method === 'cash')
      .map((p) => {
        const b = billById.get(p.billId);
        return {
          id: p.id,
          billId: p.billId,
          billNumber: b?.billNumber || `#${p.billId}`,
          paidAt: p.paidAt,
          tableName: b?.tableName || 'Counter',
          employeeName: p.collectedByName || b?.employeeName || 'Staff',
          amount: Number(p.amount),
          notes: p.notes || '',
        };
      });

    const cardCollections = datePayments
      .filter((p) => p.method === 'card')
      .map((p) => {
        const b = billById.get(p.billId);
        return {
          id: p.id,
          billId: p.billId,
          billNumber: b?.billNumber || `#${p.billId}`,
          paidAt: p.paidAt,
          tableName: b?.tableName || 'Counter',
          employeeName: p.collectedByName || b?.employeeName || 'Staff',
          amount: Number(p.amount),
          notes: p.notes || '',
        };
      });

    const totalCashReceived = round2(cashCollections.reduce((s, r) => s + r.amount, 0));
    const totalUpiReceived = round2(upiCollections.reduce((s, r) => s + r.amount, 0));
    const totalCardReceived = round2(cardCollections.reduce((s, r) => s + r.amount, 0));
    const totalSales = round2(dateBills.reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0));
    const totalDiscounts = round2(dateBills.reduce((s, b) => s + Number(b.discountAmount), 0));
    const totalRefunds = round2(dateBills.reduce((s, b) => s + Number(b.refundAmount), 0));

    res.json({
      date: selectedDate,
      upiCollections,
      cashCollections,
      cardCollections,
      bills: await hydrateBills(dateBills),
      totals: {
        cashReceived: totalCashReceived,
        upiReceived: totalUpiReceived,
        cardReceived: totalCardReceived,
        totalCollected: round2(totalCashReceived + totalUpiReceived + totalCardReceived),
        totalSales,
        totalBills: dateBills.length,
        totalDiscounts,
        totalRefunds,
      },
    });
  } catch (error) {
    console.error('Daily report error:', error);
    res.status(500).json({ error: 'Failed to load daily report' });
  }
});

// ============================================================
// PURCHASES & PURCHASE OUTSTANDING
// ============================================================
async function hydratePurchases(rows: Array<typeof purchases.$inferSelect>) {
  if (rows.length === 0) return [];
  const ids = rows.map((p) => p.id);
  const payRows = await db
    .select()
    .from(purchasePayments)
    .where(inArray(purchasePayments.purchaseId, ids))
    .orderBy(purchasePayments.paidAt);
  const map = new Map<number, Array<typeof purchasePayments.$inferSelect>>();
  for (const pay of payRows) {
    const arr = map.get(pay.purchaseId) ?? [];
    arr.push(pay);
    map.set(pay.purchaseId, arr);
  }
  return rows.map((p) => ({
    ...p,
    payments: map.get(p.id) ?? [],
  }));
}

apiRouter.get('/purchases', async (req: AuthRequest, res: Response) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';
    const conditions = [];
    if (from) conditions.push(gte(purchases.purchaseDate, from));
    if (to) conditions.push(lte(purchases.purchaseDate, to));

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(purchases)
            .where(and(...conditions))
            .orderBy(desc(purchases.purchaseDate), desc(purchases.id))
        : await db
            .select()
            .from(purchases)
            .orderBy(desc(purchases.purchaseDate), desc(purchases.id));

    res.json(await hydratePurchases(rows));
  } catch (error) {
    console.error('Get purchases error:', error);
    res.status(500).json({ error: 'Failed to load purchases' });
  }
});

apiRouter.post('/purchases', async (req: AuthRequest, res: Response) => {
  try {
    const {
      purchaseDate,
      itemName,
      description = '',
      quantity = 1,
      unit = 'pcs',
      totalAmount,
      paidAmount = 0,
      paymentMethod = 'cash',
      notes = '',
    } = req.body || {};

    if (!itemName || typeof itemName !== 'string' || !itemName.trim()) {
      return res.status(400).json({ error: 'Item/product name is required' });
    }
    const total = round2(Number(totalAmount || 0));
    const paid = Math.min(total, Math.max(0, round2(Number(paidAmount || 0))));
    if (total <= 0) return res.status(400).json({ error: 'Purchase amount must be greater than 0' });

    const remaining = Math.max(0, round2(total - paid));
    const status = remaining <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    const dateVal =
      typeof purchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)
        ? purchaseDate
        : getTodayIST();

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(purchases)
        .values({
          purchaseDate: dateVal,
          itemName: itemName.trim(),
          description: typeof description === 'string' ? description.trim() : '',
          quantity: round2(Math.max(0.01, Number(quantity || 1))).toFixed(2),
          unit: typeof unit === 'string' && unit.trim() ? unit.trim() : 'pcs',
          totalAmount: total.toFixed(2),
          paidAmount: paid.toFixed(2),
          remainingAmount: remaining.toFixed(2),
          paymentMethod: String(paymentMethod || 'cash'),
          paymentStatus: status,
          notes: typeof notes === 'string' ? notes.trim() : '',
          recordedByName: req.actor?.name || 'Admin',
        })
        .returning();

      if (paid > 0) {
        await tx.insert(purchasePayments).values({
          purchaseId: inserted.id,
          amount: paid.toFixed(2),
          method: paymentMethod === 'credit' ? 'cash' : String(paymentMethod || 'cash'),
          notes: 'Initial purchase payment',
          recordedByName: req.actor?.name || 'Admin',
        });
      }

      return inserted;
    });

    const [hydrated] = await hydratePurchases([created]);
    broadcastSync(['purchases'], req.actor?.name);
    res.status(201).json(hydrated);
  } catch (error) {
    console.error('Create purchase error:', error);
    res.status(500).json({ error: 'Failed to record purchase' });
  }
});

apiRouter.put('/purchases/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid purchase ID' });
    const {
      purchaseDate,
      itemName,
      description = '',
      quantity = 1,
      unit = 'pcs',
      totalAmount,
      paidAmount,
      paymentMethod = 'cash',
      notes = '',
    } = req.body || {};

    if (!itemName || typeof itemName !== 'string' || !itemName.trim()) {
      return res.status(400).json({ error: 'Item/product name is required' });
    }
    const total = round2(Number(totalAmount || 0));
    if (total <= 0) return res.status(400).json({ error: 'Purchase amount must be greater than 0' });

    const [existing] = await db.select().from(purchases).where(eq(purchases.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Purchase not found' });

    const paid =
      paidAmount !== undefined
        ? Math.min(total, Math.max(0, round2(Number(paidAmount))))
        : Math.min(total, Number(existing.paidAmount));
    const remaining = Math.max(0, round2(total - paid));
    const status = remaining <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

    const updated = await db
      .update(purchases)
      .set({
        purchaseDate:
          typeof purchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)
            ? purchaseDate
            : existing.purchaseDate,
        itemName: itemName.trim(),
        description: typeof description === 'string' ? description.trim() : '',
        quantity: round2(Math.max(0.01, Number(quantity || 1))).toFixed(2),
        unit: typeof unit === 'string' && unit.trim() ? unit.trim() : 'pcs',
        totalAmount: total.toFixed(2),
        paidAmount: paid.toFixed(2),
        remainingAmount: remaining.toFixed(2),
        paymentMethod: String(paymentMethod || existing.paymentMethod),
        paymentStatus: status,
        notes: typeof notes === 'string' ? notes.trim() : '',
      })
      .where(eq(purchases.id, id))
      .returning();

    const [hydrated] = await hydratePurchases([updated[0]]);
    broadcastSync(['purchases'], req.actor?.name);
    res.json(hydrated);
  } catch (error) {
    console.error('Update purchase error:', error);
    res.status(500).json({ error: 'Failed to update purchase' });
  }
});

apiRouter.delete('/purchases/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid purchase ID' });
    await db.delete(purchases).where(eq(purchases.id, id));
    broadcastSync(['purchases'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete purchase error:', error);
    res.status(500).json({ error: 'Failed to delete purchase' });
  }
});

apiRouter.post('/purchases/:id/payments', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid purchase ID' });

    const { amount, method = 'cash', notes = '' } = req.body || {};
    const payAmt = round2(Number(amount || 0));
    if (payAmt <= 0) return res.status(400).json({ error: 'Payment amount must be greater than 0' });

    const [purchase] = await db.select().from(purchases).where(eq(purchases.id, id)).limit(1);
    if (!purchase) return res.status(404).json({ error: 'Purchase not found' });

    const remaining = Number(purchase.remainingAmount);
    if (remaining <= 0) return res.status(400).json({ error: 'Purchase is already fully paid' });
    if (payAmt > remaining + 0.01) {
      return res.status(400).json({ error: 'Payment exceeds remaining purchase balance' });
    }

    await db.transaction(async (tx) => {
      await tx.insert(purchasePayments).values({
        purchaseId: purchase.id,
        amount: payAmt.toFixed(2),
        method: String(method || 'cash'),
        notes: typeof notes === 'string' ? notes.trim() : 'Outstanding purchase payment',
        recordedByName: req.actor?.name || 'Admin',
      });

      const newPaid = round2(Number(purchase.paidAmount) + payAmt);
      const newRemaining = Math.max(0, round2(Number(purchase.totalAmount) - newPaid));
      const newStatus = newRemaining <= 0.01 ? 'paid' : 'partial';

      await tx
        .update(purchases)
        .set({
          paidAmount: newPaid.toFixed(2),
          remainingAmount: newRemaining.toFixed(2),
          paymentStatus: newStatus,
        })
        .where(eq(purchases.id, purchase.id));
    });

    const [updated] = await db.select().from(purchases).where(eq(purchases.id, id)).limit(1);
    const [hydrated] = await hydratePurchases([updated]);
    broadcastSync(['purchases'], req.actor?.name);
    res.json(hydrated);
  } catch (error) {
    console.error('Purchase payment error:', error);
    res.status(500).json({ error: 'Failed to record purchase payment' });
  }
});

// ============================================================
// SALE & PURCHASE OUTSTANDING (Last 30 Days by Default)
// ============================================================
apiRouter.get('/outstanding/sales', async (req: AuthRequest, res: Response) => {
  try {
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : getDateDaysAgoIST(30);
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : getTodayIST();
    const includeSettled = req.query.includeSettled === 'true';

    const { shape: billSelectShape } = await getBillSelectShape();
    const rawBills = await db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt));
    const allBills = rawBills.map(normalizeBillRow);
    const filtered = allBills.filter((b) => {
      const dk = toISTDateKey(b.billedAt);
      if (dk < from || dk > to) return false;
      if (includeSettled) return true;
      return Number(b.outstandingAmount) > 0.01;
    });

    res.json({
      from,
      to,
      bills: await hydrateBills(filtered),
    });
  } catch (error) {
    console.error('Sale outstanding error:', error);
    res.status(500).json({ error: 'Failed to load sale outstanding' });
  }
});

apiRouter.get('/outstanding/purchases', async (req: AuthRequest, res: Response) => {
  try {
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : getDateDaysAgoIST(30);
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : getTodayIST();
    const includeSettled = req.query.includeSettled === 'true';

    const rows = await db
      .select()
      .from(purchases)
      .where(and(gte(purchases.purchaseDate, from), lte(purchases.purchaseDate, to)))
      .orderBy(desc(purchases.purchaseDate), desc(purchases.id));

    const filtered = includeSettled
      ? rows
      : rows.filter((p) => Number(p.remainingAmount) > 0.01);

    res.json({
      from,
      to,
      purchases: await hydratePurchases(filtered),
    });
  } catch (error) {
    console.error('Purchase outstanding error:', error);
    res.status(500).json({ error: 'Failed to load purchase outstanding' });
  }
});

// ============================================================
// EXPENSES & OTHER INCOME
// ============================================================
apiRouter.get('/expenses', async (req: AuthRequest, res: Response) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';
    const conditions = [];
    if (from) conditions.push(gte(expenses.expenseDate, from));
    if (to) conditions.push(lte(expenses.expenseDate, to));

    const rows =
      conditions.length > 0
        ? await db.select().from(expenses).where(and(...conditions)).orderBy(desc(expenses.expenseDate), desc(expenses.id))
        : await db.select().from(expenses).orderBy(desc(expenses.expenseDate), desc(expenses.id));
    res.json(rows);
  } catch (error) {
    console.error('Get expenses error:', error);
    res.status(500).json({ error: 'Failed to load expenses' });
  }
});

apiRouter.post('/expenses', async (req: AuthRequest, res: Response) => {
  try {
    const { expenseDate, category = 'Operating', title, amount, paymentMethod = 'cash', notes = '' } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Expense title is required' });
    }
    const amt = round2(Number(amount || 0));
    if (amt <= 0) return res.status(400).json({ error: 'Expense amount must be greater than 0' });

    const [created] = await db
      .insert(expenses)
      .values({
        expenseDate:
          typeof expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate)
            ? expenseDate
            : getTodayIST(),
        category: String(category || 'Operating'),
        title: title.trim(),
        amount: amt.toFixed(2),
        paymentMethod: String(paymentMethod || 'cash'),
        notes: typeof notes === 'string' ? notes.trim() : '',
        recordedByName: req.actor?.name || 'Admin',
      })
      .returning();

    broadcastSync(['expenses'], req.actor?.name);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create expense error:', error);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

apiRouter.delete('/expenses/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid expense ID' });
    await db.delete(expenses).where(eq(expenses.id, id));
    broadcastSync(['expenses'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete expense error:', error);
    res.status(500).json({ error: 'Failed to delete expense' });
  }
});

apiRouter.get('/other-incomes', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(otherIncomes).orderBy(desc(otherIncomes.incomeDate), desc(otherIncomes.id));
    res.json(rows);
  } catch (error) {
    console.error('Get other incomes error:', error);
    res.status(500).json({ error: 'Failed to load other income entries' });
  }
});

apiRouter.post('/other-incomes', async (req: AuthRequest, res: Response) => {
  try {
    const { incomeDate, title, amount, paymentMethod = 'cash', notes = '' } = req.body || {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Income title is required' });
    }
    const amt = round2(Number(amount || 0));
    if (amt <= 0) return res.status(400).json({ error: 'Amount must be greater than 0' });

    const [created] = await db
      .insert(otherIncomes)
      .values({
        incomeDate:
          typeof incomeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(incomeDate)
            ? incomeDate
            : getTodayIST(),
        title: title.trim(),
        amount: amt.toFixed(2),
        paymentMethod: String(paymentMethod || 'cash'),
        notes: typeof notes === 'string' ? notes.trim() : '',
        recordedByName: req.actor?.name || 'Admin',
      })
      .returning();

    broadcastSync(['incomes'], req.actor?.name);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create other income error:', error);
    res.status(500).json({ error: 'Failed to record other income' });
  }
});

apiRouter.delete('/other-incomes/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid income ID' });
    await db.delete(otherIncomes).where(eq(otherIncomes.id, id));
    broadcastSync(['incomes'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete other income error:', error);
    res.status(500).json({ error: 'Failed to delete other income' });
  }
});

// ============================================================
// DASHBOARD & FINANCIAL REPORTS (PROFIT / LOSS)
// ============================================================
apiRouter.get('/dashboard', async (_req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const today = getTodayIST();

    const { shape: billSelectShape } = await getBillSelectShape();
    const [rawBills, allPayments, allPurchases, allExpenses, allIncomes, allOrders] = await Promise.all([
      db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt), desc(bills.id)),
      db.select().from(payments),
      db.select().from(purchases).orderBy(desc(purchases.purchaseDate), desc(purchases.id)),
      db.select().from(expenses),
      db.select().from(otherIncomes),
      db.select({ id: orders.id, status: orders.status, createdAt: orders.createdAt }).from(orders),
    ]);
    const allBills = rawBills.map(normalizeBillRow);

    const todayBills = allBills.filter((b) => toISTDateKey(b.billedAt) === today);
    const todayPayments = allPayments.filter((p) => toISTDateKey(p.paidAt) === today);
    const todayPurchases = allPurchases.filter((p) => p.purchaseDate === today);
    const todayExpenses = allExpenses.filter((e) => e.expenseDate === today);
    const todayIncomes = allIncomes.filter((i) => i.incomeDate === today);

    const todaysTotalSales = round2(
      todayBills.reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
    );
    const todaysCashCollection = round2(
      todayPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)
    );
    const todaysUpiCollection = round2(
      todayPayments.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)
    );
    const todaysCardCollection = round2(
      todayPayments.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)
    );
    const totalBillsGenerated = todayBills.length;
    const averageOrderValue = totalBillsGenerated > 0 ? round2(todaysTotalSales / totalBillsGenerated) : 0;

    const pendingOrderStatuses = new Set(['new', 'open', 'preparing', 'ready', 'billing_pending']);
    const pendingOrdersCount = allOrders.filter((o) => pendingOrderStatuses.has(o.status)).length;
    const cancelledOrdersCount = allOrders.filter(
      (o) => o.status === 'cancelled' && toISTDateKey(o.createdAt) === today
    ).length;

    const totalExpensesToday = round2(todayExpenses.reduce((s, e) => s + Number(e.amount), 0));
    const totalPurchasesToday = round2(todayPurchases.reduce((s, p) => s + Number(p.totalAmount), 0));
    const totalOtherIncomeToday = round2(todayIncomes.reduce((s, i) => s + Number(i.amount), 0));

    const pendingSalePayments = round2(
      allBills.reduce((s, b) => s + Number(b.outstandingAmount), 0)
    );
    const pendingPurchasePayments = round2(
      allPurchases.reduce((s, p) => s + Number(p.remainingAmount), 0)
    );
    const todaysEstimatedProfit = round2(
      todaysTotalSales + totalOtherIncomeToday - totalPurchasesToday - totalExpensesToday
    );

    // Daily chart: last 14 days
    const dailyChart: Array<{ label: string; date: string; sales: number; cash: number; upi: number; card: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const dKey = getDateDaysAgoIST(i);
      const daySales = round2(
        allBills
          .filter((b) => toISTDateKey(b.billedAt) === dKey)
          .reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
      );
      const dayCash = round2(
        allPayments
          .filter((p) => toISTDateKey(p.paidAt) === dKey && p.method === 'cash')
          .reduce((s, p) => s + Number(p.amount), 0)
      );
      const dayUpi = round2(
        allPayments
          .filter((p) => toISTDateKey(p.paidAt) === dKey && p.method === 'upi')
          .reduce((s, p) => s + Number(p.amount), 0)
      );
      const dayCard = round2(
        allPayments
          .filter((p) => toISTDateKey(p.paidAt) === dKey && p.method === 'card')
          .reduce((s, p) => s + Number(p.amount), 0)
      );
      dailyChart.push({
        label: dKey.slice(5),
        date: dKey,
        sales: daySales,
        cash: dayCash,
        upi: dayUpi,
        card: dayCard,
      });
    }

    // Weekly chart: last 8 weeks
    const weeklyChart: Array<{ label: string; sales: number }> = [];
    for (let w = 7; w >= 0; w--) {
      const startKey = getDateDaysAgoIST(w * 7 + 6);
      const endKey = getDateDaysAgoIST(w * 7);
      const wSales = round2(
        allBills
          .filter((b) => {
            const dk = toISTDateKey(b.billedAt);
            return dk >= startKey && dk <= endKey;
          })
          .reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
      );
      weeklyChart.push({
        label: `${startKey.slice(5)}`,
        sales: wSales,
      });
    }

    // Monthly chart: last 6 months
    const monthlyChart: Array<{ label: string; month: string; sales: number }> = [];
    const now = new Date();
    for (let m = 5; m >= 0; m--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleString('en-IN', { month: 'short' });
      const mSales = round2(
        allBills
          .filter((b) => toISTDateKey(b.billedAt).startsWith(ym))
          .reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
      );
      monthlyChart.push({ label, month: ym, sales: mSales });
    }

    const thirtyDaysAgo = getDateDaysAgoIST(30);
    const recentPayments = allPayments.filter((p) => toISTDateKey(p.paidAt) >= thirtyDaysAgo);
    const cash30 = round2(
      recentPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)
    );
    const upi30 = round2(
      recentPayments.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)
    );
    const card30 = round2(
      recentPayments.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)
    );

    const recentBillsHydrated = await hydrateBills(allBills.slice(0, 10));

    res.json({
      kpis: {
        todaysTotalSales,
        todaysCashCollection,
        todaysUpiCollection,
        todaysCardCollection,
        totalBillsGenerated,
        averageOrderValue,
        pendingOrdersCount,
        cancelledOrdersCount,
        totalExpensesToday,
        totalPurchasesToday,
        pendingSalePayments,
        pendingPurchasePayments,
        todaysEstimatedProfit,
      },
      charts: {
        daily: dailyChart,
        weekly: weeklyChart,
        monthly: monthlyChart,
        paymentBreakdown30d: {
          cash: cash30,
          upi: upi30,
          card: card30,
          outstanding: pendingSalePayments,
        },
      },
      recentBills: recentBillsHydrated,
      recentPurchases: allPurchases.slice(0, 6),
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard metrics' });
  }
});

apiRouter.get('/reports/financial', async (req: AuthRequest, res: Response) => {
  try {
    const period = typeof req.query.period === 'string' ? req.query.period : 'monthly';
    const today = getTodayIST();
    let from = typeof req.query.from === 'string' ? req.query.from : '';
    let to = typeof req.query.to === 'string' ? req.query.to : today;

    if (!from) {
      if (period === 'daily') from = today;
      else if (period === 'weekly') from = getDateDaysAgoIST(6);
      else if (period === 'monthly') from = `${today.slice(0, 7)}-01`;
      else from = getDateDaysAgoIST(29);
    }

    const { shape: billSelectShape } = await getBillSelectShape();
    const [rawBills, allPayments, allPurchases, allPurchasePayments, allExpenses, allIncomes] =
      await Promise.all([
        db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt), desc(bills.id)),
        db.select().from(payments),
        db.select().from(purchases),
        db.select().from(purchasePayments),
        db.select().from(expenses),
        db.select().from(otherIncomes),
      ]);
    const allBills = rawBills.map(normalizeBillRow);

    const periodBills = allBills.filter((b) => {
      const dk = toISTDateKey(b.billedAt);
      return dk >= from && dk <= to;
    });
    const periodPayments = allPayments.filter((p) => {
      const dk = toISTDateKey(p.paidAt);
      return dk >= from && dk <= to;
    });
    const periodPurchases = allPurchases.filter(
      (p) => p.purchaseDate >= from && p.purchaseDate <= to
    );
    const periodPurchasePayments = allPurchasePayments.filter((pp) => {
      const dk = toISTDateKey(pp.paidAt);
      return dk >= from && dk <= to;
    });
    const periodExpenses = allExpenses.filter(
      (e) => e.expenseDate >= from && e.expenseDate <= to
    );
    const periodIncomes = allIncomes.filter(
      (i) => i.incomeDate >= from && i.incomeDate <= to
    );

    // Accrual / Billed Income (avoiding double counting)
    const billedSales = round2(
      periodBills.reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
    );
    const cashSalesCollected = round2(
      periodPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)
    );
    const upiSalesCollected = round2(
      periodPayments.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)
    );
    const cardSalesCollected = round2(
      periodPayments.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)
    );
    const totalSalesCollected = round2(cashSalesCollected + upiSalesCollected + cardSalesCollected);
    const creditReceivablesInPeriod = round2(
      periodBills.reduce((s, b) => s + Number(b.outstandingAmount), 0)
    );
    const otherIncomeTotal = round2(periodIncomes.reduce((s, i) => s + Number(i.amount), 0));
    const totalIncome = round2(billedSales + otherIncomeTotal);

    // Expenses
    const purchaseExpenses = round2(periodPurchases.reduce((s, p) => s + Number(p.totalAmount), 0));
    const purchasePaid = round2(periodPurchasePayments.reduce((s, pp) => s + Number(pp.amount), 0));
    const purchasePayablesInPeriod = round2(
      periodPurchases.reduce((s, p) => s + Number(p.remainingAmount), 0)
    );
    const operatingExpenses = round2(periodExpenses.reduce((s, e) => s + Number(e.amount), 0));
    const totalExpenses = round2(purchaseExpenses + operatingExpenses);

    // Net Profit = Total Income - Total Expenses
    const netProfit = round2(totalIncome - totalExpenses);
    const netCashFlow = round2(totalSalesCollected + otherIncomeTotal - purchasePaid - operatingExpenses);

    // Build day-by-day series for the selected range
    const dateSet = new Set<string>();
    for (const b of periodBills) dateSet.add(toISTDateKey(b.billedAt));
    for (const p of periodPurchases) dateSet.add(p.purchaseDate);
    for (const e of periodExpenses) dateSet.add(e.expenseDate);
    for (const i of periodIncomes) dateSet.add(i.incomeDate);
    const sortedDates = Array.from(dateSet).sort();

    const series = sortedDates.map((dk) => {
      const daySales = round2(
        periodBills
          .filter((b) => toISTDateKey(b.billedAt) === dk)
          .reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
      );
      const dayInc = round2(
        periodIncomes
          .filter((i) => i.incomeDate === dk)
          .reduce((s, i) => s + Number(i.amount), 0)
      );
      const dayPur = round2(
        periodPurchases
          .filter((p) => p.purchaseDate === dk)
          .reduce((s, p) => s + Number(p.totalAmount), 0)
      );
      const dayExp = round2(
        periodExpenses
          .filter((e) => e.expenseDate === dk)
          .reduce((s, e) => s + Number(e.amount), 0)
      );
      const income = round2(daySales + dayInc);
      const expense = round2(dayPur + dayExp);
      return {
        date: dk,
        income,
        expense,
        profit: round2(income - expense),
      };
    });

    res.json({
      period,
      from,
      to,
      income: {
        totalSales: billedSales,
        cashCollected: cashSalesCollected,
        upiCollected: upiSalesCollected,
        cardCollected: cardSalesCollected,
        totalCollected: totalSalesCollected,
        creditReceivables: creditReceivablesInPeriod,
        otherIncome: otherIncomeTotal,
        totalIncome,
      },
      expenses: {
        purchaseExpenses,
        purchasePaid,
        purchasePayables: purchasePayablesInPeriod,
        operatingExpenses,
        totalExpenses,
      },
      profitLoss: {
        totalIncome,
        totalExpenses,
        netProfit,
        netCashFlow,
      },
      series,
      bills: await hydrateBills(periodBills),
      expensesList: periodExpenses,
      otherIncomesList: periodIncomes,
    });
  } catch (error) {
    console.error('Financial report error:', error);
    res.status(500).json({ error: 'Failed to generate Profit & Loss report' });
  }
});

// ============================================================
// ANALYTICS & DETAILED REPORTS (Product, Category, GST, Payment, Orders)
// ============================================================
apiRouter.get('/reports/analytics', async (req: AuthRequest, res: Response) => {
  try {
    const today = getTodayIST();
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : getDateDaysAgoIST(29);
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : today;

    const { shape: billSelectShape } = await getBillSelectShape();
    const [rawBills, allPayments, allOrders, allProducts, allCategories] = await Promise.all([
      db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt), desc(bills.id)),
      db.select().from(payments),
      db.select().from(orders),
      db.select({ id: products.id, categoryId: products.categoryId, name: products.name }).from(products),
      db.select().from(menuCategories),
    ]);

    const allBills = rawBills.map(normalizeBillRow);
    const periodBills = allBills.filter((b) => {
      const dk = toISTDateKey(b.billedAt);
      return dk >= from && dk <= to;
    });
    const periodPayments = allPayments.filter((p) => {
      const dk = toISTDateKey(p.paidAt);
      return dk >= from && dk <= to;
    });
    const periodOrders = allOrders.filter((o) => {
      const dk = toISTDateKey(o.createdAt);
      return dk >= from && dk <= to;
    });

    const billIds = periodBills.map((b) => b.id);
    const periodBillItems =
      billIds.length > 0
        ? await db.select().from(billItems).where(inArray(billItems.billId, billIds))
        : [];

    const catMap = new Map(allCategories.map((c) => [c.id, c.name]));
    const prodCategoryMap = new Map<number, string>();
    const prodNameCategoryMap = new Map<string, string>();
    for (const p of allProducts) {
      const catName = (p.categoryId ? catMap.get(p.categoryId) : null) || 'Uncategorized';
      prodCategoryMap.set(p.id, catName);
      prodNameCategoryMap.set(p.name.trim().toLowerCase(), catName);
    }

    const productAgg = new Map<
      string,
      { productName: string; categoryName: string; quantity: number; revenue: number; taxAmount: number; billSet: Set<number> }
    >();
    const categoryAgg = new Map<string, { categoryName: string; quantity: number; revenue: number }>();
    const gstAgg = new Map<string, { taxRate: number; taxableAmount: number; taxAmount: number; totalAmount: number }>();

    for (const item of periodBillItems) {
      const baseName = item.productName.split(' (')[0].trim();
      const catName =
        (item.productId ? prodCategoryMap.get(item.productId) : null) ||
        prodNameCategoryMap.get(baseName.toLowerCase()) ||
        'Other';
      const lineSub = round2(Number(item.unitPrice) * item.quantity);
      const lineTax = round2(Number(item.taxAmount));
      const lineTotal = round2(Number(item.lineTotal));

      const pKey = item.productName.trim();
      const curP = productAgg.get(pKey) ?? {
        productName: pKey,
        categoryName: catName,
        quantity: 0,
        revenue: 0,
        taxAmount: 0,
        billSet: new Set<number>(),
      };
      curP.quantity += item.quantity;
      curP.revenue = round2(curP.revenue + lineTotal);
      curP.taxAmount = round2(curP.taxAmount + lineTax);
      curP.billSet.add(item.billId);
      productAgg.set(pKey, curP);

      const curC = categoryAgg.get(catName) ?? { categoryName: catName, quantity: 0, revenue: 0 };
      curC.quantity += item.quantity;
      curC.revenue = round2(curC.revenue + lineTotal);
      categoryAgg.set(catName, curC);

      const rateVal = round2(Number(item.taxRate || 0));
      const rateKey = rateVal.toFixed(2);
      const curG = gstAgg.get(rateKey) ?? {
        taxRate: rateVal,
        taxableAmount: 0,
        taxAmount: 0,
        totalAmount: 0,
      };
      curG.taxableAmount = round2(curG.taxableAmount + lineSub);
      curG.taxAmount = round2(curG.taxAmount + lineTax);
      curG.totalAmount = round2(curG.totalAmount + lineTotal);
      gstAgg.set(rateKey, curG);
    }

    const totalSales = round2(periodBills.reduce((s, b) => s + Number(b.totalAmount), 0));
    const totalRefunds = round2(periodBills.reduce((s, b) => s + Number(b.refundAmount), 0));
    const netSales = round2(totalSales - totalRefunds);
    const totalTax = round2(periodBills.reduce((s, b) => s + Number(b.taxAmount), 0));
    const totalDiscounts = round2(
      periodBills.reduce((s, b) => s + Number(b.discountAmount) + Number(b.loyaltyDiscountAmount || 0), 0)
    );
    const outstandingAmount = round2(periodBills.reduce((s, b) => s + Number(b.outstandingAmount), 0));
    const cashCollected = round2(
      periodPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)
    );
    const upiCollected = round2(
      periodPayments.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)
    );
    const cardCollected = round2(
      periodPayments.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)
    );

    const paymentBreakdown = [
      {
        method: 'cash',
        label: 'Cash',
        amount: cashCollected,
        count: periodPayments.filter((p) => p.method === 'cash').length,
      },
      {
        method: 'upi',
        label: 'UPI / Online',
        amount: upiCollected,
        count: periodPayments.filter((p) => p.method === 'upi').length,
      },
      {
        method: 'card',
        label: 'Card',
        amount: cardCollected,
        count: periodPayments.filter((p) => p.method === 'card').length,
      },
      {
        method: 'credit',
        label: 'Pending / Credit Due',
        amount: outstandingAmount,
        count: periodBills.filter((b) => Number(b.outstandingAmount) > 0.01).length,
      },
    ];

    const dateSet = new Set<string>();
    for (const b of periodBills) dateSet.add(toISTDateKey(b.billedAt));
    for (const p of periodPayments) dateSet.add(toISTDateKey(p.paidAt));
    const dailyTrend = Array.from(dateSet)
      .sort()
      .map((dk) => {
        const dBills = periodBills.filter((b) => toISTDateKey(b.billedAt) === dk);
        const dPays = periodPayments.filter((p) => toISTDateKey(p.paidAt) === dk);
        return {
          date: dk,
          sales: round2(dBills.reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)),
          orders: dBills.length,
          cash: round2(dPays.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)),
          upi: round2(dPays.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)),
          card: round2(dPays.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)),
        };
      });

    res.json({
      from,
      to,
      summary: {
        totalSales,
        netSales,
        totalTax,
        totalDiscounts,
        totalRefunds,
        totalBills: periodBills.length,
        averageOrderValue: periodBills.length > 0 ? round2(netSales / periodBills.length) : 0,
        cashCollected,
        upiCollected,
        cardCollected,
        outstandingAmount,
        totalOrders: periodOrders.length,
        completedOrders: periodOrders.filter((o) => o.status === 'completed').length,
        cancelledOrders: periodOrders.filter((o) => o.status === 'cancelled').length,
      },
      productSales: Array.from(productAgg.values())
        .map((p) => ({
          productName: p.productName,
          categoryName: p.categoryName,
          quantity: p.quantity,
          revenue: p.revenue,
          taxAmount: p.taxAmount,
          orderCount: p.billSet.size,
        }))
        .sort((a, b) => b.revenue - a.revenue),
      categorySales: Array.from(categoryAgg.values()).sort((a, b) => b.revenue - a.revenue),
      paymentBreakdown,
      gstBreakdown: Array.from(gstAgg.values()).sort((a, b) => a.taxRate - b.taxRate),
      dailyTrend,
      orders: periodOrders.slice(0, 100),
    });
  } catch (error) {
    console.error('Analytics report error:', error);
    res.status(500).json({ error: 'Failed to generate analytics report' });
  }
});

// ============================================================
// OFFERS & DISCOUNTS
// ============================================================
apiRouter.get('/offers', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(offers).orderBy(desc(offers.id));
    res.json(rows);
  } catch (error) {
    console.error('Get offers error:', error);
    res.status(500).json({ error: 'Failed to load offers' });
  }
});

apiRouter.post('/offers', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      title,
      code,
      discountType = 'percent',
      discountValue,
      minOrderAmount = 0,
      maxDiscountAmount = 0,
      active = true,
      description = '',
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Offer title is required' });
    }
    if (!code || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Offer code is required' });
    }
    const val = round2(Number(discountValue || 0));
    if (val <= 0) return res.status(400).json({ error: 'Discount value must be greater than 0' });
    if (discountType === 'percent' && val > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%' });
    }

    const [created] = await db
      .insert(offers)
      .values({
        title: title.trim(),
        code: code.trim().toUpperCase(),
        discountType: discountType === 'flat' ? 'flat' : 'percent',
        discountValue: val.toFixed(2),
        minOrderAmount: Math.max(0, round2(Number(minOrderAmount || 0))).toFixed(2),
        maxDiscountAmount: Math.max(0, round2(Number(maxDiscountAmount || 0))).toFixed(2),
        active: active !== false,
        description: typeof description === 'string' ? description.trim() : '',
      })
      .returning();

    broadcastSync(['offers'], req.actor?.name);
    res.status(201).json(created);
  } catch (error: any) {
    console.error('Create offer error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Offer code already exists' });
    }
    res.status(500).json({ error: 'Failed to create offer' });
  }
});

apiRouter.put('/offers/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid offer ID' });

    const [existing] = await db.select().from(offers).where(eq(offers.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Offer not found' });

    const {
      title,
      code,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      active,
      description,
    } = req.body || {};

    const nextType = discountType === 'flat' ? 'flat' : discountType === 'percent' ? 'percent' : existing.discountType;
    const nextVal = discountValue !== undefined ? round2(Number(discountValue)) : Number(existing.discountValue);
    if (nextVal <= 0) return res.status(400).json({ error: 'Discount value must be greater than 0' });
    if (nextType === 'percent' && nextVal > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%' });
    }

    const [updated] = await db
      .update(offers)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim() : existing.title,
        code: typeof code === 'string' && code.trim() ? code.trim().toUpperCase() : existing.code,
        discountType: nextType,
        discountValue: nextVal.toFixed(2),
        minOrderAmount:
          minOrderAmount !== undefined
            ? Math.max(0, round2(Number(minOrderAmount))).toFixed(2)
            : existing.minOrderAmount,
        maxDiscountAmount:
          maxDiscountAmount !== undefined
            ? Math.max(0, round2(Number(maxDiscountAmount))).toFixed(2)
            : existing.maxDiscountAmount,
        active: typeof active === 'boolean' ? active : existing.active,
        description: typeof description === 'string' ? description.trim() : existing.description,
      })
      .where(eq(offers.id, id))
      .returning();

    broadcastSync(['offers'], req.actor?.name);
    res.json(updated);
  } catch (error: any) {
    console.error('Update offer error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Offer code already exists' });
    }
    res.status(500).json({ error: 'Failed to update offer' });
  }
});

apiRouter.delete('/offers/:id', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid offer ID' });
    await db.delete(offers).where(eq(offers.id, id));
    broadcastSync(['offers'], req.actor?.name);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete offer error:', error);
    res.status(500).json({ error: 'Failed to delete offer' });
  }
});

// ============================================================
// EMPLOYEES & EMPLOYEE-WISE BILL TRACKING
// ============================================================
apiRouter.get('/employees', async (_req: AuthRequest, res: Response) => {
  try {
    const empRows = await db.select().from(employees).orderBy(employees.id);
    const sanitized = empRows.map(({ passwordHash, ...rest }) => ({
      ...rest,
      hasPassword: Boolean(passwordHash),
    }));
    res.json(sanitized);
  } catch (error) {
    console.error('Get employees error:', error);
    res.status(500).json({ error: 'Failed to load employees' });
  }
});

apiRouter.post('/employees', requirePermission('canManageEmployees'), async (req: AuthRequest, res: Response) => {
  try {
    const { name, role = 'staff', phone = '', email = '', username, password, pinCode = '', permissions } =
      req.body || {};

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Employee name is required' });
    }
    const cleanRole = role === 'admin' ? 'admin' : 'staff';
    const cleanUsername =
      typeof username === 'string' && username.trim() ? username.trim().toLowerCase() : null;

    let pwdHash: string | null = null;
    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters' });
      }
      pwdHash = hashPassword(password);
    }

    const [created] = await db
      .insert(employees)
      .values({
        name: name.trim(),
        role: cleanRole,
        phone: typeof phone === 'string' ? phone.trim() : '',
        email: typeof email === 'string' ? email.trim() : '',
        username: cleanUsername,
        passwordHash: pwdHash,
        pinCode: typeof pinCode === 'string' ? pinCode.trim() : '',
        active: true,
        permissions:
          cleanRole === 'admin'
            ? defaultAdminPermissions
            : { ...defaultStaffPermissions, ...(permissions || {}) },
      })
      .returning();

    const { passwordHash: _ph, ...safe } = created;
    broadcastSync(['employees'], req.actor?.name);
    res.status(201).json({ ...safe, hasPassword: Boolean(pwdHash) });
  } catch (error: any) {
    console.error('Create employee error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Username already exists' });
    }
    res.status(500).json({ error: 'Failed to add employee' });
  }
});

apiRouter.put('/employees/:id', requirePermission('canManageEmployees'), async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid employee ID' });

    const [existing] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Employee not found' });

    const { name, role, phone, email, username, password, active, permissions } = req.body || {};
    const nextRole = role === 'admin' ? 'admin' : role === 'staff' ? 'staff' : existing.role;

    const updateValues: Partial<typeof employees.$inferInsert> = {
      name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
      role: nextRole,
      phone: typeof phone === 'string' ? phone.trim() : existing.phone,
      email: typeof email === 'string' ? email.trim() : existing.email,
      username:
        username === null || username === ''
          ? null
          : typeof username === 'string'
          ? username.trim().toLowerCase()
          : existing.username,
      active: typeof active === 'boolean' ? active : existing.active,
      permissions:
        nextRole === 'admin'
          ? defaultAdminPermissions
          : permissions
          ? { ...defaultStaffPermissions, ...permissions }
          : existing.permissions,
    };

    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters' });
      }
      updateValues.passwordHash = hashPassword(password);
    }

    const [updated] = await db
      .update(employees)
      .set(updateValues)
      .where(eq(employees.id, id))
      .returning();

    // Also sync role in linked users table
    await db.update(users).set({ role: nextRole }).where(eq(users.employeeId, id));

    const { passwordHash: _ph, ...safe } = updated;
    broadcastSync(['employees'], req.actor?.name);
    res.json({ ...safe, hasPassword: Boolean(updated.passwordHash) });
  } catch (error: any) {
    console.error('Update employee error:', error);
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Username already taken' });
    }
    res.status(500).json({ error: 'Failed to update employee' });
  }
});

apiRouter.get('/reports/employees', async (req: AuthRequest, res: Response) => {
  try {
    const from =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : getDateDaysAgoIST(30);
    const to =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : getTodayIST();

    const { shape: billSelectShape } = await getBillSelectShape();
    const [empRows, rawBills, allPayments] = await Promise.all([
      db.select().from(employees).orderBy(employees.id),
      db.select(billSelectShape).from(bills).orderBy(desc(bills.billedAt)),
      db.select().from(payments),
    ]);
    const allBills = rawBills.map(normalizeBillRow);

    const periodBills = allBills.filter((b) => {
      const dk = toISTDateKey(b.billedAt);
      return dk >= from && dk <= to;
    });
    const periodPayments = allPayments.filter((p) => {
      const dk = toISTDateKey(p.paidAt);
      return dk >= from && dk <= to;
    });

    const summary = empRows.map((emp) => {
      const empBills = periodBills.filter(
        (b) => b.employeeId === emp.id || (!b.employeeId && b.employeeName === emp.name)
      );
      const empPayments = periodPayments.filter(
        (p) =>
          p.collectedByEmployeeId === emp.id ||
          (!p.collectedByEmployeeId && p.collectedByName === emp.name)
      );
      const totalSales = round2(
        empBills.reduce((s, b) => s + Number(b.totalAmount) - Number(b.refundAmount), 0)
      );
      const cashCollected = round2(
        empPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + Number(p.amount), 0)
      );
      const upiCollected = round2(
        empPayments.filter((p) => p.method === 'upi').reduce((s, p) => s + Number(p.amount), 0)
      );
      const cardCollected = round2(
        empPayments.filter((p) => p.method === 'card').reduce((s, p) => s + Number(p.amount), 0)
      );
      return {
        employeeId: emp.id,
        name: emp.name,
        role: emp.role,
        active: emp.active,
        billsGenerated: empBills.length,
        totalSales,
        cashCollected,
        upiCollected,
        cardCollected,
        totalCollected: round2(cashCollected + upiCollected + cardCollected),
      };
    });

    res.json({
      from,
      to,
      summary,
      bills: periodBills.map((b) => ({
        id: b.id,
        billNumber: b.billNumber,
        billedAt: b.billedAt,
        tableName: b.tableName,
        employeeName: b.employeeName,
        totalAmount: Number(b.totalAmount),
        paidAmount: Number(b.paidAmount),
        paymentMethod: b.paymentMethod,
        paymentStatus: b.paymentStatus,
      })),
    });
  } catch (error) {
    console.error('Employee report error:', error);
    res.status(500).json({ error: 'Failed to load employee report' });
  }
});

// ============================================================
// LOYALTY & REWARDS
// ============================================================
apiRouter.get('/loyalty/customers', async (req: AuthRequest, res: Response) => {
  try {
    const cafeSettings = await getSettingsRow();
    const customerCols = await getTableColumns('customers');
    if (customerCols.size === 0) {
      return res.json({
        customers: [],
        stats: { totalMembers: 0, totalPointsBalance: 0, totalEarned: 0, totalRedeemed: 0 },
        config: {
          loyaltyEnabled: cafeSettings?.loyaltyEnabled ?? true,
          loyaltyPointsPerBill: Math.max(0, Math.floor(Number(cafeSettings?.loyaltyPointsPerBill ?? 5))),
          loyaltyMinBillAmount: Number(cafeSettings?.loyaltyMinBillAmount ?? 150),
        },
      });
    }
    const q = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const allCustomers = await withTransientRetry(() =>
      db
        .select()
        .from(customers)
        .orderBy(desc(customers.updatedAt), desc(customers.id))
    );

    let insightsMap = new Map<
      number,
      { favouriteFood: string | null; lastOrderedFood: string | null; lastVisitAt: string | null }
    >();
    try {
      insightsMap = await computeCustomerFoodInsights(allCustomers.map((c) => c.id));
    } catch (insightErr) {
      console.warn('Non-fatal food insights warning in GET /loyalty/customers:', insightErr);
    }

    const enriched = allCustomers.map((c) => {
      const ins = insightsMap.get(c.id);
      return {
        ...c,
        favouriteFood: ins?.favouriteFood ?? null,
        lastOrderedFood: ins?.lastOrderedFood ?? null,
        lastVisitAt: ins?.lastVisitAt ?? null,
      };
    });

    const filtered = q
      ? enriched.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            (c.email || '').toLowerCase().includes(q)
        )
      : enriched;

    const totalMembers = allCustomers.length;
    const totalPointsBalance = allCustomers.reduce((s, c) => s + c.pointsBalance, 0);
    const totalEarned = allCustomers.reduce((s, c) => s + c.lifetimePointsEarned, 0);
    const totalRedeemed = allCustomers.reduce((s, c) => s + c.lifetimePointsRedeemed, 0);

    res.json({
      customers: filtered,
      stats: {
        totalMembers,
        totalPointsBalance,
        totalEarned,
        totalRedeemed,
      },
      config: {
        loyaltyEnabled: cafeSettings?.loyaltyEnabled ?? true,
        loyaltyPointsPerBill: Math.max(0, Math.floor(Number(cafeSettings?.loyaltyPointsPerBill ?? 5))),
        loyaltyMinBillAmount: Number(cafeSettings?.loyaltyMinBillAmount ?? 150),
      },
    });
  } catch (error) {
    console.error('Get loyalty customers error:', error);
    res.status(500).json({ error: 'Failed to load loyalty customers' });
  }
});

// Admin-only Customer Members directory (Regular vs Non-Regular customers)
apiRouter.get('/admin/members', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const allCustomers = await db
      .select()
      .from(customers)
      .orderBy(desc(customers.visitsCount), desc(customers.updatedAt), desc(customers.id));

    const insightsMap = await computeCustomerFoodInsights(allCustomers.map((c) => c.id));

    const members = allCustomers.map((c) => {
      const ins = insightsMap.get(c.id);
      return {
        ...c,
        favouriteFood: ins?.favouriteFood ?? null,
        lastOrderedFood: ins?.lastOrderedFood ?? null,
        lastVisitAt: ins?.lastVisitAt ?? null,
      };
    });

    res.json({
      members,
      defaultRegularMinVisits: 3,
    });
  } catch (error) {
    console.error('Get admin members error:', error);
    res.status(500).json({ error: 'Failed to load customer members' });
  }
});

apiRouter.post('/loyalty/customers', async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const { name, phone, email = '', notes = '' } = req.body || {};
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanPhone) {
      return res.status(400).json({ error: 'Customer phone number is required' });
    }
    if (!cleanName) {
      return res.status(400).json({ error: 'Customer name is required' });
    }

    const [existing] = await db
      .select()
      .from(customers)
      .where(eq(customers.phone, cleanPhone))
      .limit(1);

    let saved: typeof customers.$inferSelect;
    if (existing) {
      const [updated] = await db
        .update(customers)
        .set({
          name: cleanName,
          email: typeof email === 'string' ? email.trim() : existing.email,
          notes: typeof notes === 'string' ? notes.trim() : existing.notes,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, existing.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(customers)
        .values({
          name: cleanName,
          phone: cleanPhone,
          email: typeof email === 'string' ? email.trim() : '',
          notes: typeof notes === 'string' ? notes.trim() : '',
        })
        .returning();
      saved = inserted;
    }

    broadcastSync(['loyalty'], req.actor?.name);
    res.status(existing ? 200 : 201).json(saved);
  } catch (error) {
    console.error('Save loyalty customer error:', error);
    res.status(500).json({ error: 'Failed to save customer profile' });
  }
});

apiRouter.get('/loyalty/customers/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid customer ID' });

    const [customer] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const [txRows, billRows] = await Promise.all([
      db
        .select()
        .from(loyaltyTransactions)
        .where(eq(loyaltyTransactions.customerId, id))
        .orderBy(desc(loyaltyTransactions.createdAt), desc(loyaltyTransactions.id)),
      db
        .select()
        .from(bills)
        .where(eq(bills.customerId, id))
        .orderBy(desc(bills.billedAt), desc(bills.id))
        .limit(50),
    ]);

    res.json({
      customer,
      transactions: txRows,
      bills: billRows,
    });
  } catch (error) {
    console.error('Get loyalty customer detail error:', error);
    res.status(500).json({ error: 'Failed to load customer loyalty history' });
  }
});

apiRouter.post('/loyalty/customers/:id/redeem', async (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid customer ID' });

    const cafeSettings = await getSettingsRow();
    if (!(cafeSettings?.loyaltyEnabled ?? true)) {
      return res.status(400).json({ error: 'Loyalty program is currently disabled' });
    }

    const { points, rewardTitle = 'Cafe Reward', notes = '' } = req.body || {};
    const pts = Math.floor(Number(points || 0));
    if (!Number.isFinite(pts) || pts <= 0) {
      return res.status(400).json({ error: 'Points to redeem must be a positive whole number' });
    }

    const rewardValue = '0.00';
    const title = typeof rewardTitle === 'string' && rewardTitle.trim() ? rewardTitle.trim() : 'Cafe Reward';
    const extraNote = typeof notes === 'string' && notes.trim() ? ` (${notes.trim()})` : '';
    const empName = req.actor?.name || 'Staff';

    const result = await db.transaction(async (tx) => {
      const [customer] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
      if (!customer) {
        const err: any = new Error('Customer not found');
        err.status = 404;
        throw err;
      }
      if (customer.pointsBalance < pts) {
        const err: any = new Error(
          `Insufficient loyalty balance (${customer.pointsBalance} pts available)`
        );
        err.status = 400;
        throw err;
      }

      const [updatedCustomer] = await tx
        .update(customers)
        .set({
          pointsBalance: customer.pointsBalance - pts,
          lifetimePointsRedeemed: customer.lifetimePointsRedeemed + pts,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, id))
        .returning();

      const [insertedTx] = await tx
        .insert(loyaltyTransactions)
        .values({
          customerId: id,
          billId: null,
          type: 'redeem',
          points: -pts,
          amountValue: rewardValue,
          description: `Reward redeemed: ${title}${extraNote}`,
          employeeName: empName,
        })
        .returning();

      return { customer: updatedCustomer, transaction: insertedTx };
    });

    broadcastSync(['loyalty'], empName);
    res.json(result);
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Redeem loyalty points error:', error);
    res.status(500).json({ error: 'Failed to redeem loyalty points' });
  }
});

apiRouter.post('/loyalty/customers/:id/adjust', async (req: AuthRequest, res: Response) => {
  try {
    if (
      req.actor?.role !== 'admin' &&
      !req.actor?.permissions?.canDiscount &&
      !req.actor?.permissions?.canManageSettings
    ) {
      return res.status(403).json({ error: 'You do not have permission to adjust loyalty points' });
    }

    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid customer ID' });

    const { points, reason = '' } = req.body || {};
    const delta = Math.trunc(Number(points || 0));
    if (!Number.isFinite(delta) || delta === 0) {
      return res.status(400).json({ error: 'Adjustment points must be a non-zero whole number' });
    }

    const empName = req.actor?.name || 'Admin';

    const result = await db.transaction(async (tx) => {
      const [customer] = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
      if (!customer) {
        const err: any = new Error('Customer not found');
        err.status = 404;
        throw err;
      }
      const nextBalance = customer.pointsBalance + delta;
      if (nextBalance < 0) {
        const err: any = new Error('Resulting loyalty balance cannot be negative');
        err.status = 400;
        throw err;
      }

      const [updatedCustomer] = await tx
        .update(customers)
        .set({
          pointsBalance: nextBalance,
          lifetimePointsEarned:
            delta > 0 ? customer.lifetimePointsEarned + delta : customer.lifetimePointsEarned,
          lifetimePointsRedeemed:
            delta < 0 ? customer.lifetimePointsRedeemed + Math.abs(delta) : customer.lifetimePointsRedeemed,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, id))
        .returning();

      const [insertedTx] = await tx
        .insert(loyaltyTransactions)
        .values({
          customerId: id,
          billId: null,
          type: 'adjust',
          points: delta,
          amountValue: '0.00',
          description:
            typeof reason === 'string' && reason.trim()
              ? reason.trim()
              : delta > 0
              ? 'Bonus points added'
              : 'Manual points deduction',
          employeeName: empName,
        })
        .returning();

      return { customer: updatedCustomer, transaction: insertedTx };
    });

    broadcastSync(['loyalty'], empName);
    res.json(result);
  } catch (error: any) {
    if (error?.status === 400 || error?.status === 404) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Adjust loyalty points error:', error);
    res.status(500).json({ error: 'Failed to adjust loyalty points' });
  }
});

// ============================================================
// SETTINGS
// ============================================================
apiRouter.get('/settings', async (_req: AuthRequest, res: Response) => {
  try {
    res.json(await getSettingsRow());
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

apiRouter.put('/settings', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const current = await getSettingsRow();
    const sCols = await getTableColumns('settings');
    const b = req.body || {};
    const updateValues: Record<string, any> = {
      cafeName: typeof b.cafeName === 'string' && b.cafeName.trim() ? b.cafeName.trim() : current.cafeName,
      tagline: typeof b.tagline === 'string' ? b.tagline.trim() : current.tagline,
      address: typeof b.address === 'string' ? b.address.trim() : current.address,
      phone: typeof b.phone === 'string' ? b.phone.trim() : current.phone,
      email: typeof b.email === 'string' ? b.email.trim() : current.email,
      gstin: typeof b.gstin === 'string' ? b.gstin.trim() : current.gstin,
      logoUrl: typeof b.logoUrl === 'string' && b.logoUrl.trim() ? b.logoUrl.trim() : current.logoUrl,
      defaultTaxRate:
        b.defaultTaxRate !== undefined
          ? round2(Math.max(0, Number(b.defaultTaxRate))).toFixed(2)
          : current.defaultTaxRate,
      taxEnabled: typeof b.taxEnabled === 'boolean' ? b.taxEnabled : current.taxEnabled,
      taxLabel: typeof b.taxLabel === 'string' && b.taxLabel.trim() ? b.taxLabel.trim() : current.taxLabel,
      printerPaperWidth:
        b.printerPaperWidth === '58mm' || b.printerPaperWidth === 'A4' || b.printerPaperWidth === '80mm'
          ? b.printerPaperWidth
          : current.printerPaperWidth,
      autoPrintOnLaptop:
        typeof b.autoPrintOnLaptop === 'boolean' ? b.autoPrintOnLaptop : current.autoPrintOnLaptop,
      billFooterNote:
        typeof b.billFooterNote === 'string' ? b.billFooterNote.trim() : current.billFooterNote,
      showLogoOnBill:
        typeof b.showLogoOnBill === 'boolean' ? b.showLogoOnBill : current.showLogoOnBill,
      showGstOnBill:
        typeof b.showGstOnBill === 'boolean' ? b.showGstOnBill : current.showGstOnBill,
      billPrefix:
        typeof b.billPrefix === 'string' && b.billPrefix.trim()
          ? b.billPrefix.trim().toUpperCase().slice(0, 6)
          : current.billPrefix,
      updatedAt: new Date(),
    };
    if (sCols.has('fssai_number')) {
      updateValues.fssaiNumber =
        typeof b.fssaiNumber === 'string' ? b.fssaiNumber.trim().slice(0, 40) : current.fssaiNumber;
    }
    if (sCols.has('loyalty_enabled')) {
      updateValues.loyaltyEnabled =
        typeof b.loyaltyEnabled === 'boolean' ? b.loyaltyEnabled : current.loyaltyEnabled;
    }
    if (sCols.has('loyalty_points_per_bill')) {
      updateValues.loyaltyPointsPerBill =
        b.loyaltyPointsPerBill !== undefined
          ? Math.max(0, Math.trunc(Number(b.loyaltyPointsPerBill)))
          : current.loyaltyPointsPerBill;
    }
    if (sCols.has('loyalty_min_bill_amount')) {
      updateValues.loyaltyMinBillAmount =
        b.loyaltyMinBillAmount !== undefined
          ? round2(Math.max(0, Number(b.loyaltyMinBillAmount))).toFixed(2)
          : current.loyaltyMinBillAmount;
    }

    await db.update(settings).set(updateValues).where(eq(settings.id, current.id));
    const updated = await getSettingsRow();

    broadcastSync(['settings', 'loyalty'], req.actor?.name);
    res.json(updated);
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// ============================================================
// DATA BACKUP & RESTORE (JSON Export / Import)
// ============================================================
apiRouter.get('/backup/export', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const [
      settingsRows,
      tableRows,
      categoryRows,
      productRows,
      employeeRows,
      customerRows,
      orderRows,
      orderItemRows,
      billRows,
      billItemRows,
      paymentRows,
      loyaltyTxRows,
      purchaseRows,
      purchasePaymentRows,
      expenseRows,
      otherIncomeRows,
      offerRows,
    ] = await Promise.all([
      db.select().from(settings).orderBy(settings.id),
      db.select().from(cafeTables).orderBy(cafeTables.tableNumber),
      db.select().from(menuCategories).orderBy(menuCategories.id),
      db.select().from(products).orderBy(products.id),
      db.select().from(employees).orderBy(employees.id),
      db.select().from(customers).orderBy(customers.id),
      db.select().from(orders).orderBy(orders.id),
      db.select().from(orderItems).orderBy(orderItems.id),
      db.select().from(bills).orderBy(bills.id),
      db.select().from(billItems).orderBy(billItems.id),
      db.select().from(payments).orderBy(payments.id),
      db.select().from(loyaltyTransactions).orderBy(loyaltyTransactions.id),
      db.select().from(purchases).orderBy(purchases.id),
      db.select().from(purchasePayments).orderBy(purchasePayments.id),
      db.select().from(expenses).orderBy(expenses.id),
      db.select().from(otherIncomes).orderBy(otherIncomes.id),
      db.select().from(offers).orderBy(offers.id),
    ]);

    const safeEmployees = employeeRows.map(({ passwordHash: _ph, ...rest }) => rest);

    res.json({
      app: 'KIAAN CAFE',
      version: 3,
      exportedAt: new Date().toISOString(),
      exportedBy: req.actor?.name || 'Admin',
      data: {
        settings: settingsRows,
        cafeTables: tableRows,
        menuCategories: categoryRows,
        products: productRows,
        employees: safeEmployees,
        customers: customerRows,
        orders: orderRows,
        orderItems: orderItemRows,
        bills: billRows,
        billItems: billItemRows,
        payments: paymentRows,
        loyaltyTransactions: loyaltyTxRows,
        purchases: purchaseRows,
        purchasePayments: purchasePaymentRows,
        expenses: expenseRows,
        otherIncomes: otherIncomeRows,
        offers: offerRows,
      },
    });
  } catch (error) {
    console.error('Backup export error:', error);
    res.status(500).json({ error: 'Failed to export database backup' });
  }
});

apiRouter.post('/backup/restore', requirePermission('canManageSettings'), async (req: AuthRequest, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || payload.app !== 'KIAAN CAFE' || !payload.data || typeof payload.data !== 'object') {
      return res.status(400).json({ error: 'Invalid backup file format. Expected a KIAAN CAFE JSON backup.' });
    }

    const d = payload.data as Record<string, unknown>;
    const requiredArrays = [
      'settings',
      'cafeTables',
      'menuCategories',
      'products',
      'employees',
      'orders',
      'orderItems',
      'bills',
      'billItems',
      'payments',
      'purchases',
      'purchasePayments',
      'expenses',
      'otherIncomes',
    ];

    for (const key of requiredArrays) {
      if (!Array.isArray(d[key])) {
        return res.status(400).json({ error: `Backup file is missing valid "${key}" records.` });
      }
    }

    const toDate = (v: unknown, fallback = new Date()): Date => {
      if (!v) return fallback;
      const dt = new Date(String(v));
      return Number.isNaN(dt.getTime()) ? fallback : dt;
    };

    const backupData = {
      settings: d.settings as any[],
      cafeTables: d.cafeTables as any[],
      menuCategories: d.menuCategories as any[],
      products: d.products as any[],
      employees: d.employees as any[],
      customers: Array.isArray(d.customers) ? (d.customers as any[]) : [],
      orders: d.orders as any[],
      orderItems: d.orderItems as any[],
      bills: d.bills as any[],
      billItems: d.billItems as any[],
      payments: d.payments as any[],
      loyaltyTransactions: Array.isArray(d.loyaltyTransactions) ? (d.loyaltyTransactions as any[]) : [],
      purchases: d.purchases as any[],
      purchasePayments: d.purchasePayments as any[],
      expenses: d.expenses as any[],
      otherIncomes: d.otherIncomes as any[],
      offers: Array.isArray(d.offers) ? (d.offers as any[]) : [],
    };

    await db.transaction(async (tx) => {
      // Preserve existing employee password hashes by id and username
      const existingEmps = await tx.select().from(employees);
      const pwdById = new Map<number, string>();
      const pwdByUsername = new Map<string, string>();
      for (const e of existingEmps) {
        if (e.passwordHash) {
          pwdById.set(e.id, e.passwordHash);
          if (e.username) pwdByUsername.set(e.username.toLowerCase(), e.passwordHash);
        }
      }

      // Temporarily unlink users -> employees FK before replacing employees
      await tx.update(users).set({ employeeId: null });

      // Delete in reverse FK dependency order
      await tx.delete(loyaltyTransactions);
      await tx.delete(billItems);
      await tx.delete(payments);
      await tx.delete(bills);
      await tx.delete(customers);
      await tx.delete(orderItems);
      await tx.delete(orders);
      await tx.delete(products);
      await tx.delete(menuCategories);
      await tx.delete(cafeTables);
      await tx.delete(purchasePayments);
      await tx.delete(purchases);
      await tx.delete(expenses);
      await tx.delete(otherIncomes);
      await tx.delete(offers);
      await tx.delete(settings);
      await tx.delete(employees);

      // Re-insert in forward dependency order
      if (backupData.employees.length > 0) {
        await tx.insert(employees).values(
          backupData.employees.map((e) => {
            const uname = typeof e.username === 'string' && e.username.trim() ? e.username.trim().toLowerCase() : null;
            const preservedHash = pwdById.get(Number(e.id)) ?? (uname ? pwdByUsername.get(uname) : undefined) ?? null;
            return {
              id: Number(e.id),
              name: String(e.name || 'Staff'),
              role: e.role === 'admin' ? 'admin' : 'staff',
              phone: String(e.phone ?? ''),
              email: String(e.email ?? ''),
              username: uname,
              passwordHash: preservedHash,
              pinCode: String(e.pinCode ?? ''),
              active: e.active !== false,
              permissions: e.permissions || (e.role === 'admin' ? defaultAdminPermissions : defaultStaffPermissions),
              createdAt: toDate(e.createdAt),
            };
          })
        );
      }

      // Re-link existing authenticated users to matching restored employee records
      const restoredEmps = await tx.select().from(employees);
      const empByEmail = new Map(
        restoredEmps.filter((e) => e.email).map((e) => [e.email!.toLowerCase(), e])
      );
      const userRows = await tx.select().from(users);
      for (const u of userRows) {
        const match = empByEmail.get(u.email.toLowerCase());
        if (match) {
          await tx
            .update(users)
            .set({ employeeId: match.id, role: match.role })
            .where(eq(users.id, u.id));
        }
      }

      if (backupData.settings.length > 0) {
        const s = backupData.settings[0];
        await tx.insert(settings).values({
          id: Number(s.id),
          cafeName: String(s.cafeName || 'KIAAN CAFE'),
          tagline: String(s.tagline ?? 'A Cozy Kingdom of Flavors'),
          address: String(s.address ?? ''),
          phone: String(s.phone ?? ''),
          email: String(s.email ?? ''),
          gstin: String(s.gstin ?? ''),
          fssaiNumber: String(s.fssaiNumber ?? ''),
          logoUrl: String(s.logoUrl ?? '/src/assets/images/kiaan_logo.png'),
          defaultTaxRate: Number(s.defaultTaxRate ?? 5).toFixed(2),
          taxEnabled: s.taxEnabled !== false,
          taxLabel: String(s.taxLabel ?? 'GST'),
          printerPaperWidth: String(s.printerPaperWidth ?? '80mm'),
          autoPrintOnLaptop: Boolean(s.autoPrintOnLaptop),
          billFooterNote: String(s.billFooterNote ?? 'Kiaan · Warm Bites. Cozy Vibes.'),
          showLogoOnBill: s.showLogoOnBill !== false,
          showGstOnBill: s.showGstOnBill !== false,
          billPrefix: String(s.billPrefix ?? 'KC'),
          loyaltyEnabled: s.loyaltyEnabled !== false,
          loyaltyPointsPerBill: Math.max(0, Math.trunc(Number(s.loyaltyPointsPerBill ?? s.loyaltyPointsPer100 ?? 5))),
          loyaltyMinBillAmount: Number(s.loyaltyMinBillAmount ?? 150).toFixed(2),
          updatedAt: toDate(s.updatedAt),
        });
      }

      if (backupData.customers.length > 0) {
        await tx.insert(customers).values(
          backupData.customers.map((c) => ({
            id: Number(c.id),
            name: String(c.name || 'Guest'),
            phone: String(c.phone || `unknown-${c.id}`),
            email: String(c.email ?? ''),
            pointsBalance: Math.max(0, Math.trunc(Number(c.pointsBalance ?? 0))),
            lifetimePointsEarned: Math.max(0, Math.trunc(Number(c.lifetimePointsEarned ?? 0))),
            lifetimePointsRedeemed: Math.max(0, Math.trunc(Number(c.lifetimePointsRedeemed ?? 0))),
            totalSpent: Number(c.totalSpent ?? 0).toFixed(2),
            visitsCount: Math.max(0, Math.trunc(Number(c.visitsCount ?? 0))),
            notes: String(c.notes ?? ''),
            createdAt: toDate(c.createdAt),
            updatedAt: toDate(c.updatedAt),
          }))
        );
      }

      if (backupData.menuCategories.length > 0) {
        await tx.insert(menuCategories).values(
          backupData.menuCategories.map((c) => ({
            id: Number(c.id),
            name: String(c.name),
            sortOrder: Number(c.sortOrder ?? 0),
            active: c.active !== false,
          }))
        );
      }

      if (backupData.products.length > 0) {
        await tx.insert(products).values(
          backupData.products.map((p) => ({
            id: Number(p.id),
            categoryId: p.categoryId ? Number(p.categoryId) : null,
            name: String(p.name),
            description: String(p.description ?? ''),
            imageUrl: sanitizeImageUrl(p.imageUrl),
            price: Number(p.price ?? 0).toFixed(2),
            taxRate: Number(p.taxRate ?? 5).toFixed(2),
            isVeg: p.isVeg !== false,
            available: p.available !== false,
            variants: sanitizeVariants(p.variants),
            addons: sanitizeAddons(p.addons),
            trackInventory: Boolean(p.trackInventory),
            stockQuantity: Number(p.stockQuantity ?? 0).toFixed(2),
            lowStockThreshold: Number(p.lowStockThreshold ?? 5).toFixed(2),
            unit: String(p.unit || 'pcs'),
            createdAt: toDate(p.createdAt),
          }))
        );
      }

      if (backupData.cafeTables.length > 0) {
        await tx.insert(cafeTables).values(
          backupData.cafeTables.map((t) => ({
            id: Number(t.id),
            tableNumber: Number(t.tableNumber),
            name: String(t.name),
            capacity: Number(t.capacity ?? 4),
            status: String(t.status ?? 'available'),
            currentOrderId: t.currentOrderId ? Number(t.currentOrderId) : null,
            updatedAt: toDate(t.updatedAt),
          }))
        );
      }

      if (backupData.orders.length > 0) {
        await tx.insert(orders).values(
          backupData.orders.map((o) => ({
            id: Number(o.id),
            orderNumber: String(o.orderNumber),
            tableId: o.tableId ? Number(o.tableId) : null,
            orderType: String(o.orderType ?? 'dine_in'),
            employeeId: o.employeeId ? Number(o.employeeId) : null,
            employeeName: String(o.employeeName ?? 'Staff'),
            customerId: o.customerId ? Number(o.customerId) : null,
            customerName: String(o.customerName ?? ''),
            customerPhone: String(o.customerPhone ?? ''),
            selectedOfferId: o.selectedOfferId ? Number(o.selectedOfferId) : null,
            manualDiscount: Number(o.manualDiscount ?? 0).toFixed(2),
            itemDiscountAmount: Number(o.itemDiscountAmount ?? 0).toFixed(2),
            billDiscountAmount: Number(o.billDiscountAmount ?? 0).toFixed(2),
            discountAmount: Number(o.discountAmount ?? 0).toFixed(2),
            additionalCharges: Number(o.additionalCharges ?? 0).toFixed(2),
            subtotal: Number(o.subtotal ?? 0).toFixed(2),
            cgstAmount: Number(o.cgstAmount ?? 0).toFixed(2),
            sgstAmount: Number(o.sgstAmount ?? 0).toFixed(2),
            taxAmount: Number(o.taxAmount ?? 0).toFixed(2),
            totalAmount: Number(o.totalAmount ?? 0).toFixed(2),
            paymentMethod: String(o.paymentMethod ?? 'cash'),
            paymentStatus: String(o.paymentStatus ?? 'unpaid'),
            billId: o.billId ? Number(o.billId) : null,
            billNumber: String(o.billNumber ?? ''),
            kotCount: Math.max(0, Math.trunc(Number(o.kotCount ?? 0))),
            lastKotAt: o.lastKotAt ? toDate(o.lastKotAt) : null,
            status: String(o.status ?? 'open'),
            notes: String(o.notes ?? ''),
            createdAt: toDate(o.createdAt),
            updatedAt: toDate(o.updatedAt),
          }))
        );
      }

      if (backupData.orderItems.length > 0) {
        await tx.insert(orderItems).values(
          backupData.orderItems.map((oi) => ({
            id: Number(oi.id),
            orderId: Number(oi.orderId),
            productId: oi.productId ? Number(oi.productId) : null,
            productName: String(oi.productName),
            unitPrice: Number(oi.unitPrice ?? 0).toFixed(2),
            quantity: Math.max(1, Number(oi.quantity ?? 1)),
            discountAmount: Number(oi.discountAmount ?? 0).toFixed(2),
            taxRate: Number(oi.taxRate ?? 5).toFixed(2),
            variantName: String(oi.variantName ?? ''),
            addonsJson: sanitizeAddons(oi.addonsJson),
            notes: String(oi.notes ?? ''),
            createdAt: toDate(oi.createdAt),
          }))
        );
      }

      if (backupData.bills.length > 0) {
        await tx.insert(bills).values(
          backupData.bills.map((b) => ({
            id: Number(b.id),
            billNumber: String(b.billNumber),
            orderId: b.orderId ? Number(b.orderId) : null,
            tableId: b.tableId ? Number(b.tableId) : null,
            tableName: String(b.tableName ?? 'Counter'),
            customerId: b.customerId ? Number(b.customerId) : null,
            customerName: String(b.customerName ?? ''),
            customerPhone: String(b.customerPhone ?? ''),
            employeeId: b.employeeId ? Number(b.employeeId) : null,
            employeeName: String(b.employeeName ?? 'Staff'),
            subtotal: Number(b.subtotal ?? 0).toFixed(2),
            discountAmount: Number(b.discountAmount ?? 0).toFixed(2),
            loyaltyDiscountAmount: Number(b.loyaltyDiscountAmount ?? 0).toFixed(2),
            loyaltyPointsEarned: Math.max(0, Math.trunc(Number(b.loyaltyPointsEarned ?? 0))),
            loyaltyPointsRedeemed: Math.max(0, Math.trunc(Number(b.loyaltyPointsRedeemed ?? 0))),
            additionalCharges: Number(b.additionalCharges ?? 0).toFixed(2),
            taxAmount: Number(b.taxAmount ?? 0).toFixed(2),
            totalAmount: Number(b.totalAmount ?? 0).toFixed(2),
            paidAmount: Number(b.paidAmount ?? 0).toFixed(2),
            outstandingAmount: Number(b.outstandingAmount ?? 0).toFixed(2),
            refundAmount: Number(b.refundAmount ?? 0).toFixed(2),
            paymentMethod: String(b.paymentMethod ?? 'cash'),
            paymentStatus: String(b.paymentStatus ?? 'paid'),
            notes: String(b.notes ?? ''),
            billedAt: toDate(b.billedAt),
            createdAt: toDate(b.createdAt),
          }))
        );
      }

      if (backupData.billItems.length > 0) {
        await tx.insert(billItems).values(
          backupData.billItems.map((bi) => ({
            id: Number(bi.id),
            billId: Number(bi.billId),
            productId: bi.productId ? Number(bi.productId) : null,
            productName: String(bi.productName),
            quantity: Math.max(1, Number(bi.quantity ?? 1)),
            unitPrice: Number(bi.unitPrice ?? 0).toFixed(2),
            discountAmount: Number(bi.discountAmount ?? 0).toFixed(2),
            taxRate: Number(bi.taxRate ?? 5).toFixed(2),
            taxAmount: Number(bi.taxAmount ?? 0).toFixed(2),
            lineTotal: Number(bi.lineTotal ?? 0).toFixed(2),
            notes: String(bi.notes ?? ''),
          }))
        );
      }

      if (backupData.payments.length > 0) {
        await tx.insert(payments).values(
          backupData.payments.map((p) => ({
            id: Number(p.id),
            billId: Number(p.billId),
            amount: Number(p.amount ?? 0).toFixed(2),
            method: String(p.method ?? 'cash'),
            reference: String(p.reference ?? ''),
            collectedByEmployeeId: p.collectedByEmployeeId ? Number(p.collectedByEmployeeId) : null,
            collectedByName: String(p.collectedByName ?? 'Staff'),
            notes: String(p.notes ?? ''),
            paidAt: toDate(p.paidAt),
          }))
        );
      }

      if (backupData.loyaltyTransactions.length > 0) {
        await tx.insert(loyaltyTransactions).values(
          backupData.loyaltyTransactions.map((lt) => ({
            id: Number(lt.id),
            customerId: Number(lt.customerId),
            billId: lt.billId ? Number(lt.billId) : null,
            type: String(lt.type ?? 'earn'),
            points: Math.trunc(Number(lt.points ?? 0)),
            amountValue: Number(lt.amountValue ?? 0).toFixed(2),
            description: String(lt.description ?? ''),
            employeeName: String(lt.employeeName ?? 'Staff'),
            createdAt: toDate(lt.createdAt),
          }))
        );
      }

      if (backupData.purchases.length > 0) {
        await tx.insert(purchases).values(
          backupData.purchases.map((p) => ({
            id: Number(p.id),
            purchaseDate: String(p.purchaseDate),
            itemName: String(p.itemName),
            description: String(p.description ?? ''),
            quantity: Number(p.quantity ?? 1).toFixed(2),
            unit: String(p.unit ?? 'pcs'),
            totalAmount: Number(p.totalAmount ?? 0).toFixed(2),
            paidAmount: Number(p.paidAmount ?? 0).toFixed(2),
            remainingAmount: Number(p.remainingAmount ?? 0).toFixed(2),
            paymentMethod: String(p.paymentMethod ?? 'cash'),
            paymentStatus: String(p.paymentStatus ?? 'paid'),
            notes: String(p.notes ?? ''),
            recordedByName: String(p.recordedByName ?? 'Admin'),
            createdAt: toDate(p.createdAt),
          }))
        );
      }

      if (backupData.purchasePayments.length > 0) {
        await tx.insert(purchasePayments).values(
          backupData.purchasePayments.map((pp) => ({
            id: Number(pp.id),
            purchaseId: Number(pp.purchaseId),
            amount: Number(pp.amount ?? 0).toFixed(2),
            method: String(pp.method ?? 'cash'),
            notes: String(pp.notes ?? ''),
            recordedByName: String(pp.recordedByName ?? 'Admin'),
            paidAt: toDate(pp.paidAt),
          }))
        );
      }

      if (backupData.expenses.length > 0) {
        await tx.insert(expenses).values(
          backupData.expenses.map((ex) => ({
            id: Number(ex.id),
            expenseDate: String(ex.expenseDate),
            category: String(ex.category ?? 'Operating'),
            title: String(ex.title),
            amount: Number(ex.amount ?? 0).toFixed(2),
            paymentMethod: String(ex.paymentMethod ?? 'cash'),
            notes: String(ex.notes ?? ''),
            recordedByName: String(ex.recordedByName ?? 'Admin'),
            createdAt: toDate(ex.createdAt),
          }))
        );
      }

      if (backupData.otherIncomes.length > 0) {
        await tx.insert(otherIncomes).values(
          backupData.otherIncomes.map((inc) => ({
            id: Number(inc.id),
            incomeDate: String(inc.incomeDate),
            title: String(inc.title),
            amount: Number(inc.amount ?? 0).toFixed(2),
            paymentMethod: String(inc.paymentMethod ?? 'cash'),
            notes: String(inc.notes ?? ''),
            recordedByName: String(inc.recordedByName ?? 'Admin'),
            createdAt: toDate(inc.createdAt),
          }))
        );
      }

      if (backupData.offers.length > 0) {
        await tx.insert(offers).values(
          backupData.offers.map((of) => ({
            id: Number(of.id),
            title: String(of.title || 'Offer'),
            code: String(of.code || `OFFER-${of.id}`).toUpperCase(),
            discountType: of.discountType === 'flat' ? 'flat' : 'percent',
            discountValue: Number(of.discountValue ?? 0).toFixed(2),
            minOrderAmount: Number(of.minOrderAmount ?? 0).toFixed(2),
            maxDiscountAmount: Number(of.maxDiscountAmount ?? 0).toFixed(2),
            active: of.active !== false,
            description: String(of.description ?? ''),
            createdAt: toDate(of.createdAt),
          }))
        );
      }

      // Reset PostgreSQL serial sequences to avoid primary key collisions after restore
      const sequenceTables = [
        'employees',
        'settings',
        'customers',
        'menu_categories',
        'products',
        'cafe_tables',
        'orders',
        'order_items',
        'bills',
        'bill_items',
        'payments',
        'loyalty_transactions',
        'purchases',
        'purchase_payments',
        'expenses',
        'other_incomes',
        'offers',
      ];
      for (const tbl of sequenceTables) {
        await tx.execute(
          sql.raw(
            `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM "${tbl}"), 1), (SELECT COUNT(*) > 0 FROM "${tbl}"))`
          )
        );
      }
    });

    broadcastSync(
      ['tables', 'orders', 'bills', 'purchases', 'expenses', 'incomes', 'menu', 'employees', 'settings', 'loyalty', 'offers'],
      req.actor?.name
    );

    res.json({
      ok: true,
      restoredCounts: {
        bills: backupData.bills.length,
        purchases: backupData.purchases.length,
        expenses: backupData.expenses.length,
        products: backupData.products.length,
        employees: backupData.employees.length,
        customers: backupData.customers.length,
      },
    });
  } catch (error) {
    console.error('Backup restore error:', error);
    res.status(500).json({ error: 'Failed to restore backup. Existing data was not modified.' });
  }
});
