import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Award,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatDateTimeIST, formatINR, formatTimeIST } from '../lib/format.ts';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import type {
  Bill,
  CafeTable,
  Customer,
  Employee,
  MenuCategory,
  OrderItem,
  Product,
} from '../types.ts';

interface TablesPageProps {
  onProceedToBill?: (table: CafeTable) => void;
}

export function TablesPage(_props: TablesPageProps) {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // When selectedTableId is non-null, TablesPage switches to the dedicated Table View
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [showMenuCatalog, setShowMenuCatalog] = useState(false);

  const [draftItems, setDraftItems] = useState<OrderItem[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [activeCategory, setActiveCategory] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [transferTargetId, setTransferTargetId] = useState<number | ''>('');
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [billError, setBillError] = useState<string | null>(null);

  // Payment & Loyalty state shown at the bottom of the selected table page
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'split' | 'credit'>('cash');
  const [cashAmount, setCashAmount] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | ''>(
    actor?.employeeId ?? ''
  );
  const [settlingBill, setSettlingBill] = useState(false);
  const [activeReceiptBill, setActiveReceiptBill] = useState<Bill | null>(null);
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);
  const [settlingCounterBill, setSettlingCounterBill] = useState<Bill | null>(null);
  const [counterPayMethod, setCounterPayMethod] = useState<'cash' | 'upi' | 'split'>('cash');
  const [counterCashAmt, setCounterCashAmt] = useState('');
  const [counterUpiAmt, setCounterUpiAmt] = useState('');
  const [counterSettleError, setCounterSettleError] = useState<string | null>(null);
  const [counterSettling, setCounterSettling] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [tblsRes, menuRes, loyaltyRes, empsRes, billsRes] = await Promise.allSettled([
        apiFetch<CafeTable[]>('/api/tables'),
        apiFetch<{ categories: MenuCategory[]; products: Product[] }>('/api/menu'),
        apiFetch<{ customers: Customer[] }>('/api/loyalty/customers'),
        apiFetch<Employee[]>('/api/employees'),
        apiFetch<Bill[]>('/api/bills?limit=100'),
      ]);

      const failures: string[] = [];

      if (tblsRes.status === 'fulfilled') {
        setTables(Array.isArray(tblsRes.value) ? tblsRes.value : []);
      } else {
        failures.push('tables');
      }

      if (menuRes.status === 'fulfilled') {
        const cats = Array.isArray(menuRes.value?.categories) ? menuRes.value.categories : [];
        const prods = Array.isArray(menuRes.value?.products) ? menuRes.value.products : [];
        setCategories(cats);
        setProducts(prods.filter((p) => p.available !== false));
      } else {
        failures.push('menu');
      }

      if (loyaltyRes.status === 'fulfilled') {
        setCustomers(
          Array.isArray(loyaltyRes.value?.customers) ? loyaltyRes.value.customers : []
        );
      }

      if (empsRes.status === 'fulfilled') {
        const empRows = Array.isArray(empsRes.value) ? empsRes.value : [];
        setEmployees(empRows.filter((e) => e.active !== false));
      }

      if (billsRes.status === 'fulfilled') {
        const billRows = Array.isArray(billsRes.value) ? billsRes.value : [];
        setPendingBills(
          billRows.filter(
            (b) =>
              b.tableId == null &&
              b.paymentStatus !== 'paid' &&
              Number(b.outstandingAmount) > 0.01
          )
        );
      }

      if (failures.length > 0) {
        setLoadError(`Could not load ${failures.join(' and ')}. Please tap Retry.`);
      } else {
        setLoadError(null);
      }
    } finally {
      setLoadingData(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [
    loadData,
    syncVersion.tables,
    syncVersion.orders,
    syncVersion.menu,
    syncVersion.loyalty,
    syncVersion.bills,
  ]);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? null;

  const openTable = (table: CafeTable) => {
    const items =
      table.currentOrder?.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        taxRate: it.taxRate,
        notes: it.notes || '',
      })) ?? [];
    setSelectedTableId(table.id);
    setDraftItems(items);
    setOrderNotes(table.currentOrder?.notes || '');
    setShowMenuCatalog(items.length === 0);
    setTransferTargetId('');
    setFeedback(null);
    setBillError(null);
    setCustomerName(table.currentOrder?.customerName || '');
    setCustomerPhone(table.currentOrder?.customerPhone || '');
    setDiscountAmount('0');
    setPaymentMethod('cash');
    setCashAmount('');
    setUpiAmount('');
  };

  const closeTableView = () => {
    setSelectedTableId(null);
    setFeedback(null);
    setBillError(null);
  };

  // Sync incoming remote updates for selected table
  useEffect(() => {
    if (!selectedTable) return;
    if (selectedTable.currentOrder) {
      setDraftItems(
        selectedTable.currentOrder.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unitPrice: it.unitPrice,
          quantity: it.quantity,
          taxRate: it.taxRate,
          notes: it.notes || '',
        }))
      );
      setOrderNotes(selectedTable.currentOrder.notes || '');
      if (selectedTable.currentOrder.customerName) {
        setCustomerName(selectedTable.currentOrder.customerName);
      }
      if (selectedTable.currentOrder.customerPhone) {
        setCustomerPhone(selectedTable.currentOrder.customerPhone);
      }
    } else if (selectedTable.status === 'available') {
      setDraftItems([]);
      setOrderNotes('');
    }
  }, [selectedTable?.updatedAt, selectedTable?.currentOrderId]);

  const addProduct = (product: Product) => {
    setDraftItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && !i.notes);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          quantity: 1,
          taxRate: product.taxRate,
          notes: '',
        },
      ];
    });
  };

  const updateQty = (idx: number, delta: number) => {
    setDraftItems((prev) => {
      const next = [...prev];
      const q = next[idx].quantity + delta;
      if (q <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...next[idx], quantity: q };
      }
      return next;
    });
  };

  const removeItem = (idx: number) => {
    setDraftItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const taxEnabled = settings?.taxEnabled ?? true;
  const loyaltyEnabled = settings?.loyaltyEnabled ?? true;
  const loyaltyPointsPerBill = Math.max(0, Math.floor(Number(settings?.loyaltyPointsPerBill ?? 5)));
  const loyaltyMinBillAmount = Math.max(0, Number(settings?.loyaltyMinBillAmount ?? 150));
  const canDiscount = actor?.role === 'admin' || actor?.permissions?.canDiscount;

  const trimmedPhone = customerPhone.trim();
  const matchedCustomer = trimmedPhone
    ? customers.find((c) => c.phone.trim() === trimmedPhone) ?? null
    : null;

  const customerSuggestions =
    !matchedCustomer && (trimmedPhone.length >= 2 || customerName.trim().length >= 2)
      ? customers
          .filter((c) => {
            const qPhone = trimmedPhone.toLowerCase();
            const qName = customerName.trim().toLowerCase();
            return (
              (qPhone && c.phone.toLowerCase().includes(qPhone)) ||
              (qName && c.name.toLowerCase().includes(qName))
            );
          })
          .slice(0, 3)
      : [];

  const subtotal = draftItems.reduce(
    (s, i) => s + Number(i.unitPrice) * i.quantity,
    0
  );
  const parsedDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount || 0)));

  const discountFactor =
    subtotal > 0 ? Math.max(0, subtotal - parsedDiscount) / subtotal : 1;
  const rawTax = taxEnabled
    ? draftItems.reduce(
        (s, i) => s + Number(i.unitPrice) * i.quantity * (Number(i.taxRate) / 100),
        0
      )
    : 0;
  const taxAmount = Math.round(rawTax * discountFactor * 100) / 100;
  const grandTotal = Math.round(Math.max(0, subtotal - parsedDiscount + taxAmount) * 100) / 100;
  const estimatedEarnedPoints =
    loyaltyEnabled &&
    (matchedCustomer || trimmedPhone) &&
    grandTotal > 0 &&
    grandTotal >= loyaltyMinBillAmount &&
    loyaltyPointsPerBill > 0
      ? loyaltyPointsPerBill
      : 0;

  const saveOrder = async (targetStatus: 'occupied' | 'billing_pending') => {
    if (!selectedTable) return;
    setSaving(true);
    setFeedback(null);
    setBillError(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${selectedTable.id}/order`, {
        method: 'POST',
        body: JSON.stringify({
          items: draftItems,
          status: targetStatus,
          notes: orderNotes,
          customerName: customerName.trim(),
          customerPhone: trimmedPhone,
        }),
      });
      setTables(updated);
      setFeedback(
        draftItems.length === 0
          ? `${selectedTable.name} cleared and marked Available.`
          : `Order saved to ${selectedTable.name}.`
      );
    } catch (err: any) {
      setBillError(err.message || 'Failed to save order');
    } finally {
      setSaving(false);
    }
  };

  const handleTransfer = async () => {
    if (!selectedTable || !transferTargetId) return;
    setSaving(true);
    setBillError(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${selectedTable.id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ targetTableId: Number(transferTargetId) }),
      });
      setTables(updated);
      setSelectedTableId(Number(transferTargetId));
      setTransferTargetId('');
      setFeedback('Table order transferred successfully.');
    } catch (err: any) {
      setBillError(err.message || 'Transfer failed');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintDraftBill = async () => {
    if (!selectedTable || draftItems.length === 0) return;
    await saveOrder('billing_pending');
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleCompleteAndPrintBill = async () => {
    if (!selectedTable || draftItems.length === 0) return;
    setBillError(null);
    setSettlingBill(true);

    try {
      const payload: any = {
        tableId: selectedTable.id,
        orderId: selectedTable.currentOrder?.id ?? null,
        customerId: matchedCustomer?.id ?? null,
        customerName: customerName.trim() || matchedCustomer?.name || '',
        customerPhone: trimmedPhone,
        items: draftItems.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unitPrice: Number(it.unitPrice),
          quantity: it.quantity,
          taxRate: Number(it.taxRate),
          notes: it.notes || '',
        })),
        discountAmount: parsedDiscount,
        paymentMethod,
        employeeId: selectedEmployeeId || actor?.employeeId || null,
        notes: orderNotes.trim(),
      };

      if (paymentMethod === 'cash') {
        payload.cashAmount = cashAmount !== '' ? Number(cashAmount) : grandTotal;
      } else if (paymentMethod === 'upi') {
        payload.upiAmount = upiAmount !== '' ? Number(upiAmount) : grandTotal;
      } else if (paymentMethod === 'split') {
        payload.cashAmount = Number(cashAmount || 0);
        payload.upiAmount = Number(upiAmount || 0);
      }

      const createdBill = await apiFetch<Bill>('/api/bills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setDraftItems([]);
      setOrderNotes('');
      setActiveReceiptBill(createdBill);
      await loadData();
    } catch (err: any) {
      setBillError(err.message || 'Failed to generate bill');
    } finally {
      setSettlingBill(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    if (activeCategory !== 'all' && p.categoryId !== activeCategory) return false;
    if (search.trim() && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const availableTargets = tables.filter(
    (t) => t.status === 'available' && t.id !== selectedTable?.id
  );

  const selectedServerName =
    employees.find((e) => e.id === Number(selectedEmployeeId))?.name ||
    selectedTable?.currentOrder?.employeeName ||
    actor?.name ||
    'Staff';

  const openSettleCounterBill = (bill: Bill) => {
    const due = Number(bill.outstandingAmount || bill.totalAmount);
    setSettlingCounterBill(bill);
    setCounterPayMethod('cash');
    setCounterCashAmt(due.toFixed(2));
    setCounterUpiAmt('0.00');
    setCounterSettleError(null);
  };

  const handleSettleCounterBill = async () => {
    if (!settlingCounterBill) return;
    const due = Number(settlingCounterBill.outstandingAmount);
    setCounterSettleError(null);
    setCounterSettling(true);
    try {
      const payload: any = {
        paymentMethod: counterPayMethod,
        employeeId: actor?.employeeId || null,
        notes: 'Settled from Tables section',
      };
      if (counterPayMethod === 'cash') {
        payload.amount = counterCashAmt !== '' ? Number(counterCashAmt) : due;
      } else if (counterPayMethod === 'upi') {
        payload.amount = counterUpiAmt !== '' ? Number(counterUpiAmt) : due;
      } else {
        payload.cashAmount = Number(counterCashAmt || 0);
        payload.upiAmount = Number(counterUpiAmt || 0);
      }

      const settled = await apiFetch<Bill>(`/api/bills/${settlingCounterBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSettlingCounterBill(null);
      setActiveReceiptBill(settled);
      await loadData();
    } catch (err: any) {
      setCounterSettleError(err.message || 'Failed to settle bill');
    } finally {
      setCounterSettling(false);
    }
  };

  // ============================================================
  // VIEW 1: 7 TABLES OVERVIEW
  // ============================================================
  if (!selectedTable) {
    return (
      <div className="space-y-6">
        {/* Status Legend */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-3.5">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#1F140E]">
              Cafe Floor — 7 Dining Tables
            </h2>
            <p className="text-xs text-[#6E4B37]">
              Click any table to open its bill items, payment method, and print options
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Available
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#B91C1C]">
              <Utensils className="h-3.5 w-3.5" /> Occupied
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#C2410C]">
              <Clock className="h-3.5 w-3.5" /> Billing Pending
            </span>
          </div>
        </div>

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C]/30 bg-white px-3 py-1 font-semibold text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Retry
            </button>
          </div>
        )}

        {/* 7 Table Cards */}
        {loadingData && tables.length === 0 ? (
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] py-12 text-center text-xs text-[#6E4B37]">
            Loading cafe tables...
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {tables.map((table) => {
            const statusStyle =
              table.status === 'available'
                ? {
                    card: 'border-[#15803D]/40 bg-[#ECFDF3]',
                    text: 'text-[#15803D]',
                    label: 'Available',
                    Icon: CheckCircle2,
                  }
                : table.status === 'billing_pending'
                ? {
                    card: 'border-[#C2410C]/50 bg-[#FFF7ED]',
                    text: 'text-[#C2410C]',
                    label: 'Billing Pending',
                    Icon: Clock,
                  }
                : {
                    card: 'border-[#B91C1C]/45 bg-[#FEF2F2]',
                    text: 'text-[#B91C1C]',
                    label: 'Occupied',
                    Icon: Utensils,
                  };

            const StatusIcon = statusStyle.Icon;

            return (
              <button
                key={table.id}
                type="button"
                onClick={() => openTable(table)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all hover:shadow-md ${statusStyle.card}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-serif text-lg font-bold text-[#1F140E]">
                    {table.name}
                  </span>
                  <StatusIcon className={`h-4 w-4 shrink-0 ${statusStyle.text}`} />
                </div>

                <div className="mt-3 space-y-1">
                  <p className={`text-xs font-semibold ${statusStyle.text}`}>
                    {statusStyle.label}
                  </p>
                  {table.currentOrder ? (
                    <>
                      <p className="font-mono text-sm font-bold text-[#1F140E] tabular-nums">
                        {formatINR(table.currentOrder.total)}
                      </p>
                      <p className="text-[11px] text-[#5C4435]">
                        {table.currentOrder.items.reduce((s, i) => s + i.quantity, 0)} items · Open Bill
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] text-[#5C4435]">Tap to open table</p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        )}

        {/* Pending Counter / Takeaway Bills saved from POS/Billing */}
        {pendingBills.length > 0 && (
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-base font-bold text-[#1F140E]">
                  Pending Bills to Settle ({pendingBills.length})
                </h3>
                <p className="text-[11px] text-[#6E4B37]">
                  Counter / takeaway bills saved from POS/Billing awaiting payment settlement
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                    <th className="py-2 pr-3">Bill #</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Items</th>
                    <th className="py-2 pr-3 text-right">Due Amount</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7D8]">
                  {pendingBills.map((b) => (
                    <tr key={b.id} className="hover:bg-[#EFE7D8]/40">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#1F140E] tabular-nums">
                        {b.billNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                        {formatDateTimeIST(b.billedAt)}
                      </td>
                      <td className="py-2.5 pr-3">
                        {b.customerName || b.customerPhone
                          ? `${b.customerName || 'Guest'}${b.customerPhone ? ` · ${b.customerPhone}` : ''}`
                          : 'Walk-in'}
                      </td>
                      <td className="py-2.5 pr-3 text-[#5C4435]">
                        {b.items.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold text-[#C2410C] tabular-nums">
                        {formatINR(b.outstandingAmount)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSettleCounterBill(b)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-3 py-1.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Settle Bill
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal to Settle Pending Counter / Takeaway Bill */}
        {settlingCounterBill && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/60 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 shadow-2xl">
              <div className="flex items-start justify-between border-b border-[#E2D6C3] pb-3">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#1F140E]">
                    Settle Bill {settlingCounterBill.billNumber}
                  </h3>
                  <p className="text-xs text-[#6E4B37]">
                    Balance Due:{' '}
                    <span className="font-mono font-bold text-[#1F140E] tabular-nums">
                      {formatINR(settlingCounterBill.outstandingAmount)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettlingCounterBill(null)}
                  className="rounded-lg p-1 text-[#5C4435] hover:bg-[#EFE7D8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                {counterSettleError && (
                  <div className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {counterSettleError}
                  </div>
                )}

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#3B2314]">Payment Method</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'cash', label: 'Cash' },
                        { id: 'upi', label: 'UPI' },
                        { id: 'split', label: 'Split' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          const due = Number(settlingCounterBill.outstandingAmount);
                          setCounterPayMethod(m.id);
                          if (m.id === 'cash') {
                            setCounterCashAmt(due.toFixed(2));
                            setCounterUpiAmt('0.00');
                          } else if (m.id === 'upi') {
                            setCounterCashAmt('0.00');
                            setCounterUpiAmt(due.toFixed(2));
                          } else {
                            setCounterCashAmt('');
                            setCounterUpiAmt(due.toFixed(2));
                          }
                        }}
                        className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                          counterPayMethod === m.id
                            ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2]'
                            : 'border-[#D4C4AC] bg-white text-[#3B2314] hover:bg-[#EFE7D8]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {counterPayMethod === 'split' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                        Cash Amount (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={counterCashAmt}
                        onChange={(e) => {
                          const due = Number(settlingCounterBill.outstandingAmount);
                          const c = Number(e.target.value || 0);
                          setCounterCashAmt(e.target.value);
                          setCounterUpiAmt(
                            String(Math.max(0, Math.round((due - c) * 100) / 100))
                          );
                        }}
                        className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                        UPI Amount (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={counterUpiAmt}
                        onChange={(e) => setCounterUpiAmt(e.target.value)}
                        className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                      Amount Received (₹)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      max={Number(settlingCounterBill.outstandingAmount)}
                      step="0.01"
                      value={counterPayMethod === 'cash' ? counterCashAmt : counterUpiAmt}
                      onChange={(e) =>
                        counterPayMethod === 'cash'
                          ? setCounterCashAmt(e.target.value)
                          : setCounterUpiAmt(e.target.value)
                      }
                      className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={counterSettling}
                  onClick={handleSettleCounterBill}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2.5 text-sm font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] disabled:opacity-50"
                >
                  <Printer className="h-4 w-4" />
                  {counterSettling ? 'Settling...' : 'Complete Payment & Print Bill'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeReceiptBill && settings && (
          <BillReceiptModal
            bill={activeReceiptBill}
            settings={settings}
            onClose={() => setActiveReceiptBill(null)}
          />
        )}
      </div>
    );
  }

  // ============================================================
  // VIEW 2: DEDICATED SELECTED TABLE PAGE (ITEMS + PAYMENT AT BOTTOM)
  // ============================================================
  const tableStatusBadge =
    selectedTable.status === 'available'
      ? { text: 'Available', cls: 'text-[#15803D]' }
      : selectedTable.status === 'billing_pending'
      ? { text: 'Billing Pending', cls: 'text-[#C2410C]' }
      : { text: 'Occupied', cls: 'text-[#B91C1C]' };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Top Navigation Bar for Selected Table */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={closeTableView}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-[#EFE7D8] px-3 py-1.5 text-xs font-semibold text-[#3B2314] transition-colors hover:bg-[#E2D6C3]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Tables
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-serif text-xl font-bold text-[#1F140E]">
                {selectedTable.name}
              </h2>
              <span className={`text-xs font-semibold ${tableStatusBadge.cls}`}>
                · {tableStatusBadge.text}
              </span>
            </div>
            <p className="text-[11px] text-[#6E4B37]">
              {selectedTable.currentOrder
                ? `Order ${selectedTable.currentOrder.orderNumber} · Served by ${selectedServerName}`
                : 'No items added yet'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Table Transfer */}
          {selectedTable.currentOrder && availableTargets.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={transferTargetId}
                onChange={(e) =>
                  setTransferTargetId(e.target.value ? Number(e.target.value) : '')
                }
                className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 text-xs text-[#1F140E]"
              >
                <option value="">Transfer to...</option>
                {availableTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              {transferTargetId && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleTransfer}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] px-2.5 py-1.5 text-xs font-semibold text-[#FCF9F2]"
                >
                  <ArrowRightLeft className="h-3 w-3" />
                  Move
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowMenuCatalog((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
          >
            <Plus className="h-3.5 w-3.5" />
            {showMenuCatalog ? 'Hide Menu' : 'Add Items'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#15803D]/30 bg-[#ECFDF3] px-4 py-2.5 text-xs font-medium text-[#15803D]">
          {feedback}
        </div>
      )}

      {billError && (
        <div className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
          {billError}
        </div>
      )}

      {/* Optional Inline Menu Catalog (Expandable or Auto-open when table is empty) */}
      {showMenuCatalog && (
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-serif text-base font-bold text-[#1F140E]">
              Add Items to {selectedTable.name}
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8A6A56]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search menu..."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1F140E] outline-none focus:border-[#3B2314]"
              />
            </div>
          </div>

          <div className="mb-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeCategory === 'all'
                  ? 'bg-[#3B2314] text-[#FCF9F2]'
                  : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
              }`}
            >
              All Items
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  activeCategory === cat.id
                    ? 'bg-[#3B2314] text-[#FCF9F2]'
                    : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {loadingData && products.length === 0 ? (
              <div className="col-span-full py-8 text-center text-xs text-[#6E4B37]">
                Loading menu items...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="col-span-full space-y-2 py-8 text-center text-xs text-[#6E4B37]">
                <p>
                  {products.length === 0
                    ? 'Menu items could not be loaded.'
                    : 'No menu items match your filter.'}
                </p>
                {products.length === 0 && (
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3 py-1.5 font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Menu
                  </button>
                )}
              </div>
            ) : (
              filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduct(p)}
                  className="flex items-center justify-between rounded-lg border border-[#E2D6C3] bg-white p-2.5 text-left transition-colors hover:border-[#3B2314]"
                >
                  <span className="truncate pr-2 text-xs font-semibold text-[#1F140E]">
                    {p.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#3B2314] tabular-nums">
                    {formatINR(p.price)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Bill Items Card */}
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D6C3] pb-3">
          <h3 className="font-serif text-lg font-bold text-[#1F140E]">
            {selectedTable.name} — Bill Items ({draftItems.reduce((s, i) => s + i.quantity, 0)})
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#6E4B37]">Billed By:</span>
            <select
              value={selectedEmployeeId}
              onChange={(e) =>
                setSelectedEmployeeId(e.target.value ? Number(e.target.value) : '')
              }
              className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 text-xs text-[#1F140E]"
            >
              <option value="">{actor?.name}</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {draftItems.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#6E4B37]">
            No items on {selectedTable.name} yet. Add items above or save items from POS / Billing.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3 text-right">Rate</th>
                  <th className="py-2 pr-3 text-center">Quantity</th>
                  <th className="py-2 pr-3 text-right">Tax</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7D8]">
                {draftItems.map((item, idx) => {
                  const lineSub = Number(item.unitPrice) * item.quantity;
                  const lineTax = taxEnabled ? lineSub * (Number(item.taxRate) / 100) : 0;
                  return (
                    <tr key={`${item.productId ?? item.productName}-${idx}`}>
                      <td className="py-3 pr-3">
                        <p className="text-sm font-semibold text-[#1F140E]">{item.productName}</p>
                        {item.notes && (
                          <p className="text-[11px] italic text-[#6E4B37]">Note: {item.notes}</p>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#5C4435]">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQty(idx, -1)}
                            className="rounded border border-[#D4C4AC] bg-white p-1 text-[#3B2314] hover:bg-[#EFE7D8]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(idx, 1)}
                            className="rounded border border-[#D4C4AC] bg-white p-1 text-[#3B2314] hover:bg-[#EFE7D8]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#6E4B37]">
                        {taxEnabled ? formatINR(lineTax) : '—'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums text-[#1F140E]">
                        {formatINR(lineSub + lineTax)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="rounded p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Table order note (optional)"
            className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs text-[#1F140E] outline-none focus:border-[#3B2314] sm:max-w-md"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => saveOrder('occupied')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B2314] bg-[#EFE7D8] px-4 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#E2D6C3] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Item Updates
          </button>
        </div>
      </div>

      {/* Bottom Section: Guest Loyalty, Totals & Payment Method */}
      {draftItems.length > 0 && (
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Guest, Loyalty & Discount */}
            <div className="space-y-3 text-xs lg:col-span-6">
              <p className="font-serif text-base font-bold text-[#1F140E]">
                Customer Details &amp; Loyalty
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#5C4435]">
                    Contact Number
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhone(val);
                      const exact = customers.find((c) => c.phone.trim() === val.trim());
                      if (exact && !customerName.trim()) {
                        setCustomerName(exact.name);
                      }
                    }}
                    placeholder="e.g. 9876543210"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs outline-none focus:border-[#3B2314]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#5C4435]">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Aarav Mehta"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs outline-none focus:border-[#3B2314]"
                  />
                </div>
              </div>

              {customerSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customerSuggestions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCustomerPhone(c.phone);
                        setCustomerName(c.name);
                      }}
                      className="rounded border border-[#D4C4AC] bg-[#EFE7D8] px-2.5 py-1 text-[11px] font-medium text-[#3B2314] hover:bg-[#E2D6C3]"
                    >
                      {c.name} · <span className="font-mono">{c.phone}</span> ({c.pointsBalance} pts)
                    </button>
                  ))}
                </div>
              )}

              {matchedCustomer && (
                <div className="space-y-1.5 rounded-lg border border-[#C7B69D] bg-[#EFE7D8]/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#3B2314]">
                      <Award className="h-3.5 w-3.5 text-[#6E4B37]" />
                      {matchedCustomer.name}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          matchedCustomer.visitsCount >= 3
                            ? 'bg-[#ECFDF3] text-[#15803D]'
                            : 'bg-white text-[#6E4B37]'
                        }`}
                      >
                        {matchedCustomer.visitsCount >= 3 ? 'Regular' : 'Non-Regular'} ({matchedCustomer.visitsCount} visits)
                      </span>
                    </span>
                    {loyaltyEnabled && (
                      <span className="font-mono text-[11px] font-semibold text-[#3B2314] tabular-nums">
                        {matchedCustomer.pointsBalance} pts
                        {grandTotal >= loyaltyMinBillAmount && loyaltyPointsPerBill > 0
                          ? ` (+${loyaltyPointsPerBill} pts)`
                          : ''}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-1 border-t border-[#D4C4AC]/70 pt-1.5 text-[11px] text-[#5C4435] sm:grid-cols-2">
                    <p>
                      <span className="font-semibold text-[#3B2314]">Favourite Food:</span>{' '}
                      {matchedCustomer.favouriteFood || 'First Visit'}
                    </p>
                    <p>
                      <span className="font-semibold text-[#3B2314]">Last Ordered:</span>{' '}
                      {matchedCustomer.lastOrderedFood || 'First Visit'}
                    </p>
                  </div>
                </div>
              )}

              {canDiscount && (
                <div className="flex items-center justify-between pt-1">
                  <span className="font-medium text-[#5C4435]">Manual Discount (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-28 rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                  />
                </div>
              )}
            </div>

            {/* Bill Totals Summary */}
            <div className="flex flex-col justify-center rounded-lg bg-[#EFE7D8]/70 p-4 text-xs lg:col-span-6">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[#5C4435]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                </div>
                {parsedDiscount > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatINR(parsedDiscount)}</span>
                  </div>
                )}
                {taxEnabled && (
                  <div className="flex justify-between text-[#5C4435]">
                    <span>{settings?.taxLabel || 'GST'}</span>
                    <span className="font-mono tabular-nums">{formatINR(taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#D4C4AC] pt-2 text-lg font-bold text-[#1F140E]">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">{formatINR(grandTotal)}</span>
                </div>
                {estimatedEarnedPoints > 0 && (
                  <div className="flex justify-between pt-0.5 text-[11px] font-medium text-[#15803D]">
                    <span>Loyalty Points Earned</span>
                    <span className="font-mono font-semibold tabular-nums">
                      +{estimatedEarnedPoints} pts
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Payment Method Directly at the Bottom */}
          <div className="border-t border-[#E2D6C3] pt-4">
            <p className="mb-2 text-sm font-bold text-[#1F140E]">Payment Method</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'cash', label: 'Cash' },
                  { id: 'upi', label: 'UPI' },
                  { id: 'split', label: 'Split (Cash + UPI)' },
                  { id: 'credit', label: 'Credit / Pay Later' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`rounded-lg border py-2.5 text-xs font-semibold transition-colors ${
                    paymentMethod === m.id
                      ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2]'
                      : 'border-[#D4C4AC] bg-white text-[#3B2314] hover:bg-[#EFE7D8]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {paymentMethod === 'split' && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                    Cash Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashAmount}
                    onChange={(e) => {
                      const c = Number(e.target.value || 0);
                      setCashAmount(e.target.value);
                      setUpiAmount(String(Math.max(0, Math.round((grandTotal - c) * 100) / 100)));
                    }}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                    UPI Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={upiAmount}
                    onChange={(e) => setUpiAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>
            )}

            {(paymentMethod === 'cash' || paymentMethod === 'upi') && (
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-medium text-[#5C4435]">
                  Amount Received (leave blank for full {formatINR(grandTotal)})
                </label>
                <input
                  type="number"
                  min="0"
                  max={grandTotal}
                  step="0.01"
                  value={paymentMethod === 'cash' ? cashAmount : upiAmount}
                  onChange={(e) =>
                    paymentMethod === 'cash'
                      ? setCashAmount(e.target.value)
                      : setUpiAmount(e.target.value)
                  }
                  placeholder={`Full amount: ${grandTotal.toFixed(2)}`}
                  className="w-full max-w-xs rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={settlingBill}
                onClick={handleCompleteAndPrintBill}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-5 py-3 text-sm font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                {settlingBill
                  ? 'Completing Bill...'
                  : `Complete Payment (${formatINR(grandTotal)}) & Print Bill`}
              </button>
              <button
                type="button"
                disabled={saving || settlingBill}
                onClick={handlePrintDraftBill}
                className="flex items-center justify-center gap-2 rounded-lg border border-[#C7B69D] bg-white px-4 py-3 text-xs font-semibold text-[#3B2314] transition-colors hover:bg-[#EFE7D8] disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Check (Billing Pending)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Thermal Check Template for Print Check button (when settled receipt modal is not open) */}
      {!activeReceiptBill && settings && (
        <div className="hidden print:block">
          <div
            id="printable-bill"
            data-paper-width={settings.printerPaperWidth || '80mm'}
            className="mx-auto w-full max-w-[320px] bg-white p-4 text-[#1F140E]"
          >
            <div className="text-center">
              {settings.showLogoOnBill && settings.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt={settings.cafeName}
                  referrerPolicy="no-referrer"
                  className="mx-auto mb-2 h-12 w-auto max-w-[180px] rounded-md object-contain"
                />
              )}
              <h4 className="font-serif text-lg font-bold">{settings.cafeName}</h4>
              <p className="text-[10px] font-medium text-[#5C4435]">
                {settings.tagline || 'A Cozy Kingdom of Flavors'}
              </p>
              {settings.address && <p className="mt-0.5 text-[10px]">{settings.address}</p>}
              {settings.phone && <p className="text-[10px]">Ph: {settings.phone}</p>}
            </div>
            <div className="my-2 border-t border-dashed border-[#000]" />
            <div className="space-y-0.5 text-xs">
              <div className="flex justify-between">
                <span>Table:</span>
                <span className="font-bold">{selectedTable.name}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>
                  {formatDateIST(new Date().toISOString())}, {formatTimeIST(new Date().toISOString())}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Server:</span>
                <span>{selectedServerName}</span>
              </div>
              {(customerName.trim() || matchedCustomer?.name) && (
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-medium">{customerName.trim() || matchedCustomer?.name}</span>
                </div>
              )}
              {trimmedPhone && (
                <div className="flex justify-between">
                  <span>Contact:</span>
                  <span className="font-mono">{trimmedPhone}</span>
                </div>
              )}
            </div>
            <div className="my-2 border-t border-dashed border-[#000]" />
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#000] text-[11px]">
                  <th className="pb-1 text-left">Item</th>
                  <th className="pb-1 text-right">Qty</th>
                  <th className="pb-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {draftItems.map((it, idx) => (
                  <tr key={`${it.productId ?? it.productName}-${idx}`}>
                    <td className="py-1 pr-2">{it.productName}</td>
                    <td className="py-1 text-right font-mono">{it.quantity}</td>
                    <td className="py-1 text-right font-mono">
                      {(Number(it.unitPrice) * it.quantity).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="my-2 border-t border-dashed border-[#000]" />
            <div className="space-y-0.5 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatINR(subtotal)}</span>
              </div>
              {taxEnabled && (
                <div className="flex justify-between">
                  <span>{settings.taxLabel || 'GST'}</span>
                  <span>{formatINR(taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#000] pt-1 font-bold">
                <span>Total</span>
                <span>{formatINR(grandTotal)}</span>
              </div>
            </div>
            {(matchedCustomer || trimmedPhone || customerName.trim()) && (
              <>
                <div className="my-2 border-t border-dashed border-[#000]" />
                <div className="space-y-0.5 text-[10px]">
                  <p className="font-bold">Customer Taste History</p>
                  <div className="flex justify-between gap-2">
                    <span>Favourite Food:</span>
                    <span className="text-right font-medium">
                      {matchedCustomer?.favouriteFood || 'First Visit'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Last Ordered:</span>
                    <span className="text-right font-medium">
                      {matchedCustomer?.lastOrderedFood || 'First Visit'}
                    </span>
                  </div>
                </div>
              </>
            )}
            <div className="my-2 border-t border-dashed border-[#000]" />
            <p className="text-center text-[10px]">
              {settings.billFooterNote || 'Kiaan · Warm Bites. Cozy Vibes.'}
            </p>
          </div>
        </div>
      )}

      {/* Official Settled Bill Receipt Modal (Print & PDF) */}
      {activeReceiptBill && settings && (
        <BillReceiptModal
          bill={activeReceiptBill}
          settings={settings}
          onClose={() => {
            setActiveReceiptBill(null);
            setSelectedTableId(null);
          }}
        />
      )}
    </div>
  );
}
