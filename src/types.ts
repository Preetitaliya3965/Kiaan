export type NavSection =
  | 'billing'
  | 'tables'
  | 'orders'
  | 'purchase'
  | 'configuration'
  | 'reports';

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
  fssaiNumber?: string;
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

export interface ProductVariant {
  name: string;
  price: number;
}

export interface ProductAddon {
  name: string;
  price: number;
}

export interface Product {
  id: number;
  categoryId: number | null;
  name: string;
  shortCode?: string;
  description: string;
  imageUrl?: string;
  price: string;
  taxRate: string;
  isVeg: boolean;
  isFavorite?: boolean;
  available: boolean;
  variants?: ProductVariant[];
  addons?: ProductAddon[];
  trackInventory?: boolean;
  stockQuantity?: string;
  lowStockThreshold?: string;
  unit?: string;
}

export interface Offer {
  id: number;
  title: string;
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: string;
  minOrderAmount: string;
  maxDiscountAmount: string;
  active: boolean;
  description: string;
  createdAt: string;
}

export interface OrderItem {
  id?: number;
  productId: number | null;
  productName: string;
  unitPrice: string;
  quantity: number;
  discountAmount?: string | number;
  taxRate: string;
  variantName?: string;
  addonsJson?: ProductAddon[];
  notes: string;
}

export interface ActiveOrder {
  id: number;
  orderNumber: string;
  tableId: number | null;
  tableNumber?: number | null;
  tableName?: string;
  orderType: string;
  employeeId: number | null;
  employeeName: string;
  customerId?: number | null;
  customerName?: string;
  customerPhone?: string;
  selectedOfferId?: number | null;
  manualDiscount?: number;
  itemDiscountAmount?: number;
  billDiscountAmount?: number;
  discountAmount?: number;
  additionalCharges?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  paymentMethod?: 'cash' | 'upi' | 'card' | 'split' | 'credit';
  paymentStatus?: 'unpaid' | 'partial' | 'paid';
  billId?: number | null;
  billNumber?: string;
  kotCount?: number;
  lastKotAt?: string | null;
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
  status: 'available' | 'occupied' | 'billing_pending' | 'reserved';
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
  discountAmount?: string;
  taxRate: string;
  taxAmount: string;
  lineTotal: string;
  notes: string;
}

export interface PaymentRecord {
  id: number;
  billId: number;
  amount: string;
  method: 'cash' | 'upi' | 'card';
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
  orderType?: string;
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
  additionalCharges?: string;
  customerPointsBalance?: number | null;
  customerFavouriteFood?: string | null;
  customerLastOrderFood?: string | null;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  outstandingAmount: string;
  refundAmount: string;
  paymentMethod: 'cash' | 'upi' | 'card' | 'split' | 'credit';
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
