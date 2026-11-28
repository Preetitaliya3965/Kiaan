export type NavSection =
  | 'dashboard'
  | 'tables'
  | 'pos'
  | 'daily_reports'
  | 'purchase'
  | 'sale_outstanding'
  | 'purchase_outstanding'
  | 'financial_reports'
  | 'loyalty'
  | 'employees'
  | 'members'
  | 'menu'
  | 'print_settings'
  | 'settings';

export interface EmployeePermissions {
  canDiscount: boolean;
  canDeleteBills: boolean;
  canManagePurchases: boolean;
  canViewReports: boolean;
  canManageSettings: boolean;
  canManageEmployees: boolean;
}

export interface Actor {
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'staff';
  employeeId: number | null;
  permissions: EmployeePermissions;
  authType: 'firebase' | 'staff_token';
}

export interface CafeSettings {
  id: number;
  cafeName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  logoUrl: string;
  defaultTaxRate: string;
  taxEnabled: boolean;
  taxLabel: string;
  printerPaperWidth: string;
  autoPrintOnLaptop: boolean;
  billFooterNote: string;
  showLogoOnBill: boolean;
  showGstOnBill: boolean;
  billPrefix: string;
  loyaltyEnabled: boolean;
  loyaltyPointsPerBill: number;
  loyaltyMinBillAmount: string;
}

export interface MenuCategory {
  id: number;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface Product {
  id: number;
  categoryId: number | null;
  name: string;
  description: string;
  price: string;
  taxRate: string;
  isVeg: boolean;
  available: boolean;
}

export interface OrderItem {
  id?: number;
  productId: number | null;
  productName: string;
  unitPrice: string;
  quantity: number;
  taxRate: string;
  notes: string;
}

export interface ActiveOrder {
  id: number;
  orderNumber: string;
  tableId: number | null;
  orderType: string;
  employeeId: number | null;
  employeeName: string;
  customerName?: string;
  customerPhone?: string;
  status: string;
  notes: string;
  items: OrderItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  createdAt: string;
  updatedAt: string;
}

export interface CafeTable {
  id: number;
  tableNumber: number;
  name: string;
  capacity: number;
  status: 'available' | 'occupied' | 'billing_pending';
  currentOrderId: number | null;
  currentOrder: ActiveOrder | null;
  updatedAt: string;
}

export interface BillItem {
  id: number;
  billId: number;
  productId: number | null;
  productName: string;
  quantity: number;
  unitPrice: string;
  taxRate: string;
  taxAmount: string;
  lineTotal: string;
  notes: string;
}

export interface PaymentRecord {
  id: number;
  billId: number;
  amount: string;
  method: 'cash' | 'upi';
  reference: string;
  collectedByEmployeeId: number | null;
  collectedByName: string;
  notes: string;
  paidAt: string;
}

export interface Bill {
  id: number;
  billNumber: string;
  orderId: number | null;
  tableId: number | null;
  tableName: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  employeeId: number | null;
  employeeName: string;
  subtotal: string;
  discountAmount: string;
  loyaltyDiscountAmount: string;
  loyaltyPointsEarned: number;
  loyaltyPointsRedeemed: number;
  customerPointsBalance?: number | null;
  customerFavouriteFood?: string | null;
  customerLastOrderFood?: string | null;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  outstandingAmount: string;
  refundAmount: string;
  paymentMethod: 'cash' | 'upi' | 'split' | 'credit';
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  notes: string;
  billedAt: string;
  items: BillItem[];
  payments: PaymentRecord[];
}

export interface PurchasePayment {
  id: number;
  purchaseId: number;
  amount: string;
  method: string;
  notes: string;
  recordedByName: string;
  paidAt: string;
}

export interface Purchase {
  id: number;
  purchaseDate: string;
  itemName: string;
  description: string;
  quantity: string;
  unit: string;
  totalAmount: string;
  paidAmount: string;
  remainingAmount: string;
  paymentMethod: string;
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  notes: string;
  recordedByName: string;
  createdAt: string;
  payments: PurchasePayment[];
}

export interface Expense {
  id: number;
  expenseDate: string;
  category: string;
  title: string;
  amount: string;
  paymentMethod: string;
  notes: string;
  recordedByName: string;
  createdAt: string;
}

export interface OtherIncome {
  id: number;
  incomeDate: string;
  title: string;
  amount: string;
  paymentMethod: string;
  notes: string;
  recordedByName: string;
  createdAt: string;
}

export interface Employee {
  id: number;
  name: string;
  role: 'admin' | 'staff';
  phone: string;
  email: string;
  username: string | null;
  hasPassword: boolean;
  pinCode: string;
  active: boolean;
  permissions: EmployeePermissions;
  createdAt: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  email: string;
  pointsBalance: number;
  lifetimePointsEarned: number;
  lifetimePointsRedeemed: number;
  totalSpent: string;
  visitsCount: number;
  notes: string;
  favouriteFood?: string | null;
  lastOrderedFood?: string | null;
  lastVisitAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyTransaction {
  id: number;
  customerId: number;
  billId: number | null;
  type: 'earn' | 'redeem' | 'adjust';
  points: number;
  amountValue: string;
  description: string;
  employeeName: string;
  createdAt: string;
}
