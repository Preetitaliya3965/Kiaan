import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Eye,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTimeIST, formatINR } from '../lib/format.ts';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import type { Bill, CafeTable, Customer, Employee, MenuCategory, Product } from '../types.ts';

interface CartLine {
  productId: number | null;
  productName: string;
  unitPrice: number;
  quantity: number;
  taxRate: number;
  notes: string;
}

interface PosBillingPageProps {
  preloadedTable: CafeTable | null;
  onClearPreloadedTable: () => void;
  onGoToTables?: () => void;
}

export function PosBillingPage({
  preloadedTable,
  onClearPreloadedTable,
  onGoToTables,
}: PosBillingPageProps) {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const [tab, setTab] = useState<'new_bill' | 'history'>('new_bill');
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);

  // Active Bill Form State
  const [selectedTableId, setSelectedTableId] = useState<number | ''>('');
  const [activeOrderId, setActiveOrderId] = useState<number | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<number | 'all'>('all');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | ''>(
    actor?.employeeId ?? ''
  );

  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [activeReceiptBill, setActiveReceiptBill] = useState<Bill | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const loadData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [menuRes, tablesRes, empsRes, billsRes, loyaltyRes] = await Promise.allSettled([
        apiFetch<{ categories: MenuCategory[]; products: Product[] }>('/api/menu'),
        apiFetch<CafeTable[]>('/api/tables'),
        apiFetch<Employee[]>('/api/employees'),
        apiFetch<Bill[]>('/api/bills?limit=100'),
        apiFetch<{ customers: Customer[] }>('/api/loyalty/customers'),
      ]);

      const failures: string[] = [];

      if (menuRes.status === 'fulfilled') {
        const cats = Array.isArray(menuRes.value?.categories) ? menuRes.value.categories : [];
        const prods = Array.isArray(menuRes.value?.products) ? menuRes.value.products : [];
        setCategories(cats);
        setProducts(prods.filter((p) => p.available !== false));
      } else {
        failures.push('menu');
      }

      if (tablesRes.status === 'fulfilled') {
        setTables(Array.isArray(tablesRes.value) ? tablesRes.value : []);
      }

      if (empsRes.status === 'fulfilled') {
        const empRows = Array.isArray(empsRes.value) ? empsRes.value : [];
        setEmployees(empRows.filter((e) => e.active !== false));
      }

      if (billsRes.status === 'fulfilled') {
        setBills(Array.isArray(billsRes.value) ? billsRes.value : []);
      } else {
        failures.push('bills');
      }

      if (loyaltyRes.status === 'fulfilled') {
        const custRows = Array.isArray(loyaltyRes.value?.customers)
          ? loyaltyRes.value.customers
          : [];
        setCustomers(custRows);
      }

      if (failures.length > 0) {
        setLoadError(
          `Could not load ${failures.join(' and ')}. Please tap Retry.`
        );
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
    syncVersion.menu,
    syncVersion.tables,
    syncVersion.bills,
    syncVersion.employees,
    syncVersion.loyalty,
  ]);

  // Hydrate when redirected from Tables page
  useEffect(() => {
    if (!preloadedTable) return;
    setTab('new_bill');
    setSelectedTableId(preloadedTable.id);
    setActiveOrderId(preloadedTable.currentOrder?.id ?? null);
    setOrderNotes(preloadedTable.currentOrder?.notes || '');
    if (preloadedTable.currentOrder?.items) {
      setCart(
        preloadedTable.currentOrder.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unitPrice: Number(it.unitPrice),
          quantity: it.quantity,
          taxRate: Number(it.taxRate),
          notes: it.notes || '',
        }))
      );
    }
    onClearPreloadedTable();
  }, [preloadedTable, onClearPreloadedTable]);

  const handleSelectTable = (val: string) => {
    const id = val ? Number(val) : '';
    setSelectedTableId(id);
    setSaveNotice(null);
    if (id) {
      const tbl = tables.find((t) => t.id === id);
      if (tbl?.currentOrder) {
        setActiveOrderId(tbl.currentOrder.id);
        setOrderNotes(tbl.currentOrder.notes || '');
        setCart(
          tbl.currentOrder.items.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            unitPrice: Number(it.unitPrice),
            quantity: it.quantity,
            taxRate: Number(it.taxRate),
            notes: it.notes || '',
          }))
        );
      } else {
        setActiveOrderId(null);
        setOrderNotes('');
      }
    } else {
      setActiveOrderId(null);
      setOrderNotes('');
    }
  };

  const addProduct = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === product.id && !c.notes);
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
          unitPrice: Number(product.price),
          quantity: 1,
          taxRate: Number(product.taxRate),
          notes: '',
        },
      ];
    });
  };

  const updateLineQty = (idx: number, delta: number) => {
    setCart((prev) => {
      const next = [...prev];
      const q = next[idx].quantity + delta;
      if (q <= 0) next.splice(idx, 1);
      else next[idx] = { ...next[idx], quantity: q };
      return next;
    });
  };

  const updateLineNote = (idx: number, note: string) => {
    setCart((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], notes: note };
      return next;
    });
  };

  const loyaltyEnabled = settings?.loyaltyEnabled ?? true;
  const loyaltyPointsPerBill = Math.max(0, Math.floor(Number(settings?.loyaltyPointsPerBill ?? 5)));
  const loyaltyMinBillAmount = Math.max(0, Number(settings?.loyaltyMinBillAmount ?? 150));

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

  const taxEnabled = settings?.taxEnabled ?? true;
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const parsedDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount || 0)));

  const discountFactor =
    subtotal > 0 ? Math.max(0, subtotal - parsedDiscount) / subtotal : 1;
  const rawTax = taxEnabled
    ? cart.reduce((s, l) => s + l.unitPrice * l.quantity * (l.taxRate / 100), 0)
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

  const isTableOrder = Boolean(selectedTableId);
  const selectedTableObj = isTableOrder
    ? tables.find((t) => t.id === selectedTableId) ?? null
    : null;

  const handleSaveEntry = async () => {
    if (cart.length === 0) {
      setError('Add at least one item before saving.');
      return;
    }
    setError(null);
    setSaveNotice(null);
    setSubmitting(true);

    try {
      if (isTableOrder && selectedTableId) {
        const chosenEmp = employees.find((e) => e.id === Number(selectedEmployeeId));
        await apiFetch<CafeTable[]>(`/api/tables/${selectedTableId}/order`, {
          method: 'POST',
          body: JSON.stringify({
            items: cart,
            status: 'occupied',
            notes: orderNotes.trim(),
            customerName: customerName.trim(),
            customerPhone: trimmedPhone,
            employeeId: selectedEmployeeId || actor?.employeeId || null,
            employeeName: chosenEmp?.name || actor?.name || 'Staff',
          }),
        });

        const tblLabel = selectedTableObj?.name || `Table ${selectedTableId}`;
        setCart([]);
        setSelectedTableId('');
        setActiveOrderId(null);
        setOrderNotes('');
        setDiscountAmount('0');
        setSaveNotice(
          `Saved to ${tblLabel}. Settle and print the bill from the Tables section.`
        );
        await loadData();
        return;
      }

      const payload: any = {
        tableId: null,
        orderId: null,
        customerId: matchedCustomer?.id ?? null,
        customerName: customerName.trim() || matchedCustomer?.name || '',
        customerPhone: trimmedPhone,
        items: cart,
        discountAmount: parsedDiscount,
        paymentMethod: 'credit',
        cashAmount: 0,
        upiAmount: 0,
        employeeId: selectedEmployeeId || actor?.employeeId || null,
        sendToLaptopPrinter: false,
      };

      const createdBill = await apiFetch<Bill>('/api/bills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setCart([]);
      setSelectedTableId('');
      setActiveOrderId(null);
      setOrderNotes('');
      setDiscountAmount('0');
      setCustomerName('');
      setCustomerPhone('');
      setSaveNotice(
        `Bill ${createdBill.billNumber} saved. Settle and print it from the Tables section.`
      );
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to save');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    if (activeCat !== 'all' && p.categoryId !== activeCat) return false;
    if (search.trim() && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const filteredBills = bills.filter((b) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      b.billNumber.toLowerCase().includes(q) ||
      (b.customerName || '').toLowerCase().includes(q) ||
      (b.tableName || '').toLowerCase().includes(q) ||
      b.employeeName.toLowerCase().includes(q)
    );
  });

  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<number | null>(null);

  const handleDeleteBill = async (billId: number) => {
    try {
      await apiFetch(`/api/bills/${billId}`, { method: 'DELETE' });
      setConfirmDeleteBillId(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to delete bill');
    }
  };

  const canDiscount = actor?.role === 'admin' || actor?.permissions?.canDiscount;
  const isAdmin = actor?.role === 'admin';

  return (
    <div className="space-y-5">
      {/* POS Top Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#EFE7D8] p-1">
          <button
            type="button"
            onClick={() => setTab('new_bill')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'new_bill'
                ? 'bg-[#FCF9F2] text-[#1F140E] shadow-sm'
                : 'text-[#5C4435] hover:text-[#1F140E]'
            }`}
          >
            New Bill / Counter POS
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'history'
                ? 'bg-[#FCF9F2] text-[#1F140E] shadow-sm'
                : 'text-[#5C4435] hover:text-[#1F140E]'
            }`}
          >
            Previous Bills ({bills.length})
          </button>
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

      {tab === 'new_bill' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Product Catalog */}
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8A6A56]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search coffee, pasta, pizza..."
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-9 pr-3 text-sm text-[#1F140E] outline-none focus:border-[#3B2314]"
                />
              </div>
              <select
                value={selectedTableId}
                onChange={(e) => handleSelectTable(e.target.value)}
                className="rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs font-semibold text-[#1F140E] outline-none focus:border-[#3B2314]"
              >
                <option value="">Counter / Takeaway</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.status.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>

            <div className="mb-4 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveCat('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  activeCat === 'all'
                    ? 'bg-[#3B2314] text-[#FCF9F2]'
                    : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
                }`}
              >
                All
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCat(c.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    activeCat === c.id
                      ? 'bg-[#3B2314] text-[#FCF9F2]'
                      : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="grid max-h-[540px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {loadingData && products.length === 0 ? (
                <div className="col-span-full py-12 text-center text-xs text-[#6E4B37]">
                  Loading menu items...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="col-span-full space-y-2 py-12 text-center text-xs text-[#6E4B37]">
                  <p>
                    {products.length === 0
                      ? 'No menu items available right now.'
                      : 'No menu items match your search or category filter.'}
                  </p>
                  {products.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void loadData()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3 py-1.5 font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reload Menu
                    </button>
                  )}
                </div>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProduct(p)}
                    className="flex items-center justify-between rounded-lg border border-[#E2D6C3] bg-white p-3.5 text-left transition-colors hover:border-[#3B2314] hover:bg-[#FCF9F2]"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-semibold text-[#1F140E]">{p.name}</p>
                      <p className="truncate text-[11px] text-[#6E4B37]">
                        {p.description || 'Menu item'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-[#3B2314] tabular-nums">
                      {formatINR(p.price)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Right: Checkout & Payment */}
          <div className="flex flex-col justify-between rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E2D6C3] pb-3">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#1F140E]">
                    {selectedTableObj ? `${selectedTableObj.name} Items` : 'Current Entry'}
                  </h3>
                  <p className="text-[11px] text-[#6E4B37]">
                    {selectedTableObj
                      ? 'Save items here — settle & print final bill from Tables'
                      : 'Save bill here — settle & print anytime from Tables'}
                  </p>
                </div>
                <select
                  value={selectedEmployeeId}
                  onChange={(e) =>
                    setSelectedEmployeeId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 text-xs text-[#1F140E]"
                >
                  <option value="">Staff: {actor?.name}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      Staff: {emp.name}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <div className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              {saveNotice && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#15803D]/30 bg-[#ECFDF3] px-3 py-2.5 text-xs font-medium text-[#15803D]">
                  <p>{saveNotice}</p>
                  {onGoToTables && (
                    <button
                      type="button"
                      onClick={onGoToTables}
                      className="rounded-md border border-[#15803D]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#15803D] hover:bg-[#F6F1E7]"
                    >
                      Open Tables
                    </button>
                  )}
                </div>
              )}

              {/* Cart Items */}
              {cart.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#6E4B37]">
                  Select items from the menu to start billing.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {cart.map((line, idx) => (
                    <div
                      key={`${line.productId ?? line.productName}-${idx}`}
                      className="rounded-lg border border-[#E2D6C3] bg-white p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#1F140E]">
                            {line.productName}
                          </p>
                          <p className="font-mono text-[11px] text-[#6E4B37] tabular-nums">
                            {formatINR(line.unitPrice)} × {line.quantity} ={' '}
                            {formatINR(line.unitPrice * line.quantity)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateLineQty(idx, -1)}
                            className="rounded border border-[#D4C4AC] p-1 text-[#3B2314] hover:bg-[#EFE7D8]"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateLineQty(idx, 1)}
                            className="rounded border border-[#D4C4AC] p-1 text-[#3B2314] hover:bg-[#EFE7D8]"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                            className="ml-1 p-1 text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={line.notes}
                        onChange={(e) => updateLineNote(idx, e.target.value)}
                        placeholder="Item note (optional)"
                        className="mt-1.5 w-full rounded border border-[#EFE7D8] bg-[#FCF9F2] px-2 py-1 text-[11px] text-[#5C4435] outline-none focus:border-[#C7B69D]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {isTableOrder ? (
                <>
                  <div>
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Table order note (optional)"
                      className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs text-[#1F140E] outline-none focus:border-[#3B2314]"
                    />
                  </div>
                  <div className="space-y-1 rounded-lg bg-[#EFE7D8]/70 p-3 text-xs">
                    <div className="flex justify-between text-[#5C4435]">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                    </div>
                    {taxEnabled && (
                      <div className="flex justify-between text-[#5C4435]">
                        <span>{settings?.taxLabel || 'GST'}</span>
                        <span className="font-mono tabular-nums">{formatINR(rawTax)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-[#D4C4AC] pt-1.5 text-base font-bold text-[#1F140E]">
                      <span>Estimated Total</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(Math.round((subtotal + rawTax) * 100) / 100)}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Guest, Loyalty & Discount (Counter / Takeaway) */}
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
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
                            className="rounded-md border border-[#D4C4AC] bg-[#EFE7D8] px-2.5 py-1 text-[11px] font-medium text-[#3B2314] hover:bg-[#E2D6C3]"
                          >
                            {c.name} · <span className="font-mono">{c.phone}</span> ({c.pointsBalance} pts)
                          </button>
                        ))}
                      </div>
                    )}

                    {matchedCustomer && (
                      <div className="space-y-1 rounded-lg border border-[#C7B69D] bg-[#EFE7D8]/70 p-2.5 text-xs">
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
                              {matchedCustomer.visitsCount >= 3 ? 'Regular' : 'Non-Regular'}
                            </span>
                          </span>
                          {loyaltyEnabled && (
                            <span className="text-[11px] text-[#6E4B37]">
                              {matchedCustomer.pointsBalance} pts
                              {grandTotal >= loyaltyMinBillAmount && loyaltyPointsPerBill > 0
                                ? ` (+${loyaltyPointsPerBill} pts)`
                                : ''}
                            </span>
                          )}
                        </div>
                        {(matchedCustomer.favouriteFood || matchedCustomer.lastOrderedFood) && (
                          <div className="text-[11px] text-[#5C4435]">
                            {matchedCustomer.favouriteFood && (
                              <p>Favourite: {matchedCustomer.favouriteFood}</p>
                            )}
                            {matchedCustomer.lastOrderedFood && (
                              <p>Last Ordered: {matchedCustomer.lastOrderedFood}</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {!matchedCustomer && trimmedPhone.length >= 6 && (
                      <p className="text-[11px] text-[#6E4B37]">
                        {loyaltyEnabled
                          ? grandTotal >= loyaltyMinBillAmount
                            ? `Customer profile will be saved & enrolled in Loyalty (+${estimatedEarnedPoints} pts on this bill).`
                            : `Customer profile will be saved (min bill ₹${loyaltyMinBillAmount} to earn ${loyaltyPointsPerBill} pts).`
                          : 'Customer name and contact number will be saved to the Members directory.'}
                      </p>
                    )}

                    {canDiscount && (
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-xs font-medium text-[#6E4B37] whitespace-nowrap">
                          Manual Discount (₹)
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          className="w-28 rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums outline-none focus:border-[#3B2314]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Totals */}
                  <div className="space-y-1 rounded-lg bg-[#EFE7D8]/70 p-3 text-xs">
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
                    <div className="flex justify-between border-t border-[#D4C4AC] pt-1.5 text-base font-bold text-[#1F140E]">
                      <span>Bill Total</span>
                      <span className="font-mono tabular-nums">{formatINR(grandTotal)}</span>
                    </div>
                    {estimatedEarnedPoints > 0 && (
                      <div className="flex justify-between pt-1 text-[11px] font-medium text-[#6E4B37]">
                        <span>Loyalty Points Earned</span>
                        <span className="font-mono font-semibold text-[#15803D] tabular-nums">
                          +{estimatedEarnedPoints} pts
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleSaveEntry}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-5 py-3 text-sm font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {submitting
                ? 'Saving...'
                : isTableOrder
                ? `Save to ${selectedTableObj?.name || 'Table'}`
                : 'Save Bill'}
            </button>
          </div>
        </div>
      ) : (
        /* Previous Bills History */
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-serif text-lg font-bold text-[#1F140E]">
              Previous Bills
            </h3>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8A6A56]" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search bill #, table, guest, staff..."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-[#3B2314]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2.5 pr-3">Bill #</th>
                  <th className="py-2.5 pr-3">Date &amp; Time</th>
                  <th className="py-2.5 pr-3">Table</th>
                  <th className="py-2.5 pr-3">Employee</th>
                  <th className="py-2.5 pr-3">Mode</th>
                  <th className="py-2.5 pr-3 text-right">Total</th>
                  <th className="py-2.5 pr-3 text-right">Paid</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7D8]">
                {filteredBills.map((b) => (
                  <tr key={b.id} className="hover:bg-[#EFE7D8]/40">
                    <td className="py-3 pr-3 font-mono font-semibold text-[#1F140E] tabular-nums">
                      {b.billNumber}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                      {formatDateTimeIST(b.billedAt)}
                    </td>
                    <td className="py-3 pr-3">{b.tableName}</td>
                    <td className="py-3 pr-3">{b.employeeName}</td>
                    <td className="py-3 pr-3 uppercase">{b.paymentMethod}</td>
                    <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums">
                      {formatINR(b.totalAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {formatINR(b.paidAmount)}
                    </td>
                    <td className="py-3 pr-3 capitalize">
                      <span
                        className={
                          b.paymentStatus === 'paid'
                            ? 'font-semibold text-[#15803D]'
                            : b.paymentStatus === 'partial'
                            ? 'font-semibold text-[#C2410C]'
                            : 'font-semibold text-[#B91C1C]'
                        }
                      >
                        {b.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoPrintReceipt(false);
                          setActiveReceiptBill(b);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#C7B69D] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                      >
                        <Eye className="h-3 w-3" />
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoPrintReceipt(true);
                          setActiveReceiptBill(b);
                        }}
                        className="ml-1.5 inline-flex items-center gap-1 rounded-md bg-[#3B2314] px-2.5 py-1 text-[11px] font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                        title={`Reprint receipt for ${b.billNumber}`}
                      >
                        <Printer className="h-3 w-3" />
                        Print
                      </button>
                      {isAdmin &&
                        (confirmDeleteBillId === b.id ? (
                          <span className="ml-1.5 inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteBill(b.id)}
                              className="rounded-md bg-[#B91C1C] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#991B1B]"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBillId(null)}
                              className="rounded-md border border-[#C7B69D] bg-white px-2 py-1 text-[10px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBillId(b.id)}
                            className="ml-1.5 rounded-md p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                            title="Delete Bill (Admin Only)"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
                {filteredBills.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-[#6E4B37]">
                      {loadingData && bills.length === 0 ? 'Loading bills...' : 'No bills found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReceiptBill && settings && (
        <BillReceiptModal
          bill={activeReceiptBill}
          settings={settings}
          autoPrint={autoPrintReceipt}
          onClose={() => {
            setActiveReceiptBill(null);
            setAutoPrintReceipt(false);
          }}
        />
      )}
    </div>
  );
}
