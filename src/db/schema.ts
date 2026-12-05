import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface EmployeePermissions {
  canDiscount: boolean;
  canDeleteBills: boolean;
  canManagePurchases: boolean;
  canViewReports: boolean;
  canManageSettings: boolean;
  canManageEmployees: boolean;
}

export const defaultStaffPermissions: EmployeePermissions = {
  canDiscount: true,
  canDeleteBills: false,
  canManagePurchases: false,
  canViewReports: false,
  canManageSettings: false,
  canManageEmployees: false,
};

export const defaultAdminPermissions: EmployeePermissions = {
  canDiscount: true,
  canDeleteBills: true,
  canManagePurchases: true,
  canViewReports: true,
  canManageSettings: true,
  canManageEmployees: true,
};

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  role: text('role').notNull().default('staff'), // 'admin' | 'staff'
  phone: text('phone').default(''),
  email: text('email').default(''),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  pinCode: text('pin_code').default(''),
  active: boolean('active').notNull().default(true),
  permissions: jsonb('permissions').$type<EmployeePermissions>().notNull().default(defaultStaffPermissions),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').default(''),
  role: text('role').notNull().default('staff'), // 'admin' | 'staff'
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const staffSessions = pgTable('staff_sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cafeTables = pgTable('cafe_tables', {
  id: serial('id').primaryKey(),
  tableNumber: integer('table_number').notNull().unique(),
  name: text('name').notNull(),
  capacity: integer('capacity').notNull().default(4),
  status: text('status').notNull().default('available'), // 'available' | 'occupied' | 'billing_pending'
  currentOrderId: integer('current_order_id'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const menuCategories = pgTable('menu_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export interface ProductVariant {
  name: string;
  price: number;
}

export interface ProductAddon {
  name: string;
  price: number;
}

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id').references(() => menuCategories.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  shortCode: text('short_code').notNull().default(''),
  description: text('description').default(''),
  imageUrl: text('image_url').default(''),
  price: numeric('price', { precision: 12, scale: 2 }).notNull(),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull().default('5.00'),
  isVeg: boolean('is_veg').notNull().default(true),
  isFavorite: boolean('is_favorite').notNull().default(false),
  available: boolean('available').notNull().default(true),
  variants: jsonb('variants').$type<ProductVariant[]>().notNull().default([]),
  addons: jsonb('addons').$type<ProductAddon[]>().notNull().default([]),
  trackInventory: boolean('track_inventory').notNull().default(false),
  stockQuantity: numeric('stock_quantity', { precision: 12, scale: 2 }).notNull().default('0.00'),
  lowStockThreshold: numeric('low_stock_threshold', { precision: 12, scale: 2 }).notNull().default('5.00'),
  unit: text('unit').notNull().default('pcs'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const offers = pgTable('offers', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'flat'
  discountValue: numeric('discount_value', { precision: 12, scale: 2 }).notNull().default('0.00'),
  minOrderAmount: numeric('min_order_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  maxDiscountAmount: numeric('max_discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  active: boolean('active').notNull().default(true),
  description: text('description').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  tableId: integer('table_id').references(() => cafeTables.id, { onDelete: 'set null' }),
  orderType: text('order_type').notNull().default('dine_in'), // 'dine_in' | 'takeaway' | 'delivery'
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  employeeName: text('employee_name').notNull().default('Staff'),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').default(''),
  customerPhone: text('customer_phone').default(''),
  selectedOfferId: integer('selected_offer_id').references(() => offers.id, { onDelete: 'set null' }),
  manualDiscount: numeric('manual_discount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  itemDiscountAmount: numeric('item_discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  billDiscountAmount: numeric('bill_discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  additionalCharges: numeric('additional_charges', { precision: 12, scale: 2 }).notNull().default('0.00'),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull().default('0.00'),
  cgstAmount: numeric('cgst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  sgstAmount: numeric('sgst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  paymentMethod: text('payment_method').notNull().default('cash'),
  paymentStatus: text('payment_status').notNull().default('unpaid'), // 'unpaid' | 'partial' | 'paid'
  billId: integer('bill_id'),
  billNumber: text('bill_number').default(''),
  kotCount: integer('kot_count').notNull().default(0),
  lastKotAt: timestamp('last_kot_at'),
  status: text('status').notNull().default('open'), // 'open' | 'new' | 'preparing' | 'ready' | 'served' | 'billing_pending' | 'hold' | 'completed' | 'cancelled'
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  quantity: integer('quantity').notNull().default(1),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull().default('5.00'),
  variantName: text('variant_name').default(''),
  addonsJson: jsonb('addons_json').$type<ProductAddon[]>().notNull().default([]),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull().unique(),
  email: text('email').default(''),
  pointsBalance: integer('points_balance').notNull().default(0),
  lifetimePointsEarned: integer('lifetime_points_earned').notNull().default(0),
  lifetimePointsRedeemed: integer('lifetime_points_redeemed').notNull().default(0),
  totalSpent: numeric('total_spent', { precision: 12, scale: 2 }).notNull().default('0.00'),
  visitsCount: integer('visits_count').notNull().default(0),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bills = pgTable('bills', {
  id: serial('id').primaryKey(),
  billNumber: text('bill_number').notNull().unique(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  tableId: integer('table_id').references(() => cafeTables.id, { onDelete: 'set null' }),
  tableName: text('table_name').default('Counter'),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').default(''),
  customerPhone: text('customer_phone').default(''),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  employeeName: text('employee_name').notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  loyaltyDiscountAmount: numeric('loyalty_discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  loyaltyPointsEarned: integer('loyalty_points_earned').notNull().default(0),
  loyaltyPointsRedeemed: integer('loyalty_points_redeemed').notNull().default(0),
  additionalCharges: numeric('additional_charges', { precision: 12, scale: 2 }).notNull().default('0.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  outstandingAmount: numeric('outstanding_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  refundAmount: numeric('refund_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  paymentMethod: text('payment_method').notNull(), // 'cash' | 'upi' | 'split' | 'credit'
  paymentStatus: text('payment_status').notNull().default('paid'), // 'paid' | 'partial' | 'unpaid'
  notes: text('notes').default(''),
  billedAt: timestamp('billed_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  billId: integer('bill_id').references(() => bills.id, { onDelete: 'set null' }),
  type: text('type').notNull(), // 'earn' | 'redeem' | 'adjust'
  points: integer('points').notNull(),
  amountValue: numeric('amount_value', { precision: 12, scale: 2 }).notNull().default('0.00'),
  description: text('description').default(''),
  employeeName: text('employee_name').default('Staff'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const billItems = pgTable('bill_items', {
  id: serial('id').primaryKey(),
  billId: integer('bill_id')
    .references(() => bills.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id'),
  productName: text('product_name').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).notNull().default('5.00'),
  taxAmount: numeric('tax_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
  notes: text('notes').default(''),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  billId: integer('bill_id')
    .references(() => bills.id, { onDelete: 'cascade' })
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: text('method').notNull(), // 'cash' | 'upi'
  reference: text('reference').default(''),
  collectedByEmployeeId: integer('collected_by_employee_id').references(() => employees.id, { onDelete: 'set null' }),
  collectedByName: text('collected_by_name').notNull(),
  notes: text('notes').default(''),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const purchases = pgTable('purchases', {
  id: serial('id').primaryKey(),
  purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
  itemName: text('item_name').notNull(),
  description: text('description').default(''),
  quantity: numeric('quantity', { precision: 12, scale: 2 }).notNull().default('1.00'),
  unit: text('unit').notNull().default('pcs'),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  remainingAmount: numeric('remaining_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  paymentMethod: text('payment_method').notNull().default('cash'), // 'cash' | 'upi' | 'bank' | 'credit'
  paymentStatus: text('payment_status').notNull().default('paid'), // 'paid' | 'partial' | 'unpaid'
  notes: text('notes').default(''),
  recordedByName: text('recorded_by_name').default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const purchasePayments = pgTable('purchase_payments', {
  id: serial('id').primaryKey(),
  purchaseId: integer('purchase_id')
    .references(() => purchases.id, { onDelete: 'cascade' })
    .notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: text('method').notNull().default('cash'), // 'cash' | 'upi' | 'bank'
  notes: text('notes').default(''),
  recordedByName: text('recorded_by_name').default('Admin'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
  category: text('category').notNull().default('Operating'),
  title: text('title').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMethod: text('payment_method').notNull().default('cash'), // 'cash' | 'upi' | 'bank'
  notes: text('notes').default(''),
  recordedByName: text('recorded_by_name').default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const otherIncomes = pgTable('other_incomes', {
  id: serial('id').primaryKey(),
  incomeDate: text('income_date').notNull(), // YYYY-MM-DD
  title: text('title').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMethod: text('payment_method').notNull().default('cash'),
  notes: text('notes').default(''),
  recordedByName: text('recorded_by_name').default('Admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  cafeName: text('cafe_name').notNull().default('KIAAN CAFE'),
  tagline: text('tagline').notNull().default('A Cozy Kingdom of Flavors'),
  address: text('address').notNull().default('Via Roma Ground Floor, City Center'),
  phone: text('phone').notNull().default('+91 98765 43210'),
  email: text('email').notNull().default('hello@kiaancafe.in'),
  gstin: text('gstin').notNull().default(''),
  fssaiNumber: text('fssai_number').notNull().default(''),
  logoUrl: text('logo_url').notNull().default('/src/assets/images/kiaan_logo.png'),
  defaultTaxRate: numeric('default_tax_rate', { precision: 5, scale: 2 }).notNull().default('5.00'),
  taxEnabled: boolean('tax_enabled').notNull().default(true),
  taxLabel: text('tax_label').notNull().default('GST'),
  printerPaperWidth: text('printer_paper_width').notNull().default('80mm'),
  autoPrintOnLaptop: boolean('auto_print_on_laptop').notNull().default(false),
  billFooterNote: text('bill_footer_note').notNull().default('Kiaan · Warm Bites. Cozy Vibes.'),
  showLogoOnBill: boolean('show_logo_on_bill').notNull().default(true),
  showGstOnBill: boolean('show_gst_on_bill').notNull().default(true),
  billPrefix: text('bill_prefix').notNull().default('KC'),
  loyaltyEnabled: boolean('loyalty_enabled').notNull().default(true),
  loyaltyPointsPerBill: integer('loyalty_points_per_bill').notNull().default(5),
  loyaltyMinBillAmount: numeric('loyalty_min_bill_amount', { precision: 10, scale: 2 }).notNull().default('150.00'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const menuCategoriesRelations = relations(menuCategories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one }) => ({
  category: one(menuCategories, {
    fields: [products.categoryId],
    references: [menuCategories.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  table: one(cafeTables, {
    fields: [orders.tableId],
    references: [cafeTables.id],
  }),
  employee: one(employees, {
    fields: [orders.employeeId],
    references: [employees.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));

export const billsRelations = relations(bills, ({ many }) => ({
  items: many(billItems),
  payments: many(payments),
}));

export const billItemsRelations = relations(billItems, ({ one }) => ({
  bill: one(bills, {
    fields: [billItems.billId],
    references: [bills.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  bill: one(bills, {
    fields: [payments.billId],
    references: [bills.id],
  }),
}));

export const purchasesRelations = relations(purchases, ({ many }) => ({
  payments: many(purchasePayments),
}));

export const purchasePaymentsRelations = relations(purchasePayments, ({ one }) => ({
  purchase: one(purchases, {
    fields: [purchasePayments.purchaseId],
    references: [purchases.id],
  }),
}));
