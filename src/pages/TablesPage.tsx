import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  GitMerge,
  Printer,
  Receipt,
  RefreshCw,
  Trash2,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTimeIST, formatINR } from '../lib/format.ts';
import {
  clearOrderBillingMeta,
  parseItemNotesAndDiscount,
} from '../lib/orderMeta.ts';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import type { Bill, CafeTable, Customer, Employee } from '../types.ts';

interface TablesPageProps {
  onProceedToBill?: (table: CafeTable) => void;
  initialNotice?: string | null;
  onConsumeNotice?: () => void;
}

export function TablesPage({ onProceedToBill, initialNotice, onConsumeNotice }: TablesPageProps) {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);

  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'occupied' | 'billing_pending' | 'reserved'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyTableId, setBusyTableId] = useState<number | null>(null);

  // Selected Table Settle / Details Modal
  const [activeTableId, setActiveTableId] = useState<number | null>(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [selectedOfferId, setSelectedOfferId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'split' | 'credit'>('cash');
  const [cashAmount, setCashAmount] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [cardAmount, setCardAmount] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | ''>(actor?.employeeId ?? '');
  const [settling, setSettling] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Transfer & Merge Modals
  const [transferSource, setTransferSource] = useState<CafeTable | null>(null);
  const [transferTargetId, setTransferTargetId] = useState<number | ''>('');
  const [mergeTarget, setMergeTarget] = useState<CafeTable | null>(null);
  const [mergeSourceId, setMergeSourceId] = useState<number | ''>('');
  const [confirmClearId, setConfirmClearId] = useState<number | null>(null);

  // Pending Counter Bill Settle Modal
  const [settlingCounterBill, setSettlingCounterBill] = useState<Bill | null>(null);
  const [counterPayMethod, setCounterPayMethod] = useState<'cash' | 'upi' | 'card' | 'split'>('cash');
  const [counterCashAmt, setCounterCashAmt] = useState('');
  const [counterUpiAmt, setCounterUpiAmt] = useState('');
  const [counterCardAmt, setCounterCardAmt] = useState('');
  const [counterError, setCounterError] = useState<string | null>(null);
  const [counterSettling, setCounterSettling] = useState(false);

  const [activeReceiptBill, setActiveReceiptBill] = useState<Bill | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tblsRes, loyaltyRes, empsRes, billsRes] = await Promise.allSettled([
        apiFetch<CafeTable[]>('/api/tables'),
        apiFetch<{ customers: Customer[] }>('/api/loyalty/customers'),
        apiFetch<Employee[]>('/api/employees'),
        apiFetch<Bill[]>('/api/bills?limit=100'),
      ]);

      if (tblsRes.status === 'fulfilled') {
        setTables(Array.isArray(tblsRes.value) ? tblsRes.value : []);
        setError(null);
      } else {
        setError('Could not load cafe tables.');
      }

      if (loyaltyRes.status === 'fulfilled') {
        setCustomers(Array.isArray(loyaltyRes.value?.customers) ? loyaltyRes.value.customers : []);
      }
      if (empsRes.status === 'fulfilled') {
        const rows = Array.isArray(empsRes.value) ? empsRes.value : [];
        setEmployees(rows.filter((e) => e.active !== false));
      }
      if (billsRes.status === 'fulfilled') {
        const rows = Array.isArray(billsRes.value) ? billsRes.value : [];
        setPendingBills(
          rows.filter(
            (b) => b.tableId == null && b.paymentStatus !== 'paid' && Number(b.outstandingAmount) > 0.01
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion.tables, syncVersion.orders, syncVersion.bills, syncVersion.loyalty]);

  useEffect(() => {
    if (!initialNotice) return;
    setNotice(initialNotice);
    onConsumeNotice?.();
  }, [initialNotice, onConsumeNotice]);

  const activeTable = tables.find((t) => t.id === activeTableId) ?? null;

  const openSettleModal = (table: CafeTable) => {
    const ord = table.currentOrder;
    const itemDiscSum = (ord?.items || []).reduce((sum, it) => {
      const explicitDisc = Number(it.discountAmount || 0);
      return sum + (explicitDisc > 0 ? explicitDisc : parseItemNotesAndDiscount(it.notes).itemDiscount);
    }, 0);
    const savedTotalDisc = Number(ord?.discountAmount || 0);
    const totalSavedDisc =
      Math.round(
        Math.max(
          savedTotalDisc,
          itemDiscSum + Number(ord?.billDiscountAmount ?? ord?.manualDiscount ?? 0)
        ) * 100
      ) / 100;
    const savedExtra = Math.max(0, Math.round(Number(ord?.additionalCharges || 0) * 100) / 100);

    setActiveTableId(table.id);
    setCustomerName(ord?.customerName || '');
    setCustomerPhone(ord?.customerPhone || '');
    setDiscountAmount(totalSavedDisc > 0 ? String(totalSavedDisc) : '0');
    setAdditionalCharges(savedExtra > 0 ? String(savedExtra) : '0');
    setSelectedOfferId(ord?.selectedOfferId ?? null);
    setPaymentMethod(ord?.paymentMethod || 'cash');
    setCashAmount('');
    setUpiAmount('');
    setCardAmount('');
    setModalError(null);
    setConfirmClearId(null);
  };

  const handleToggleReserve = async (table: CafeTable) => {
    setBusyTableId(table.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${table.id}/reserve`, {
        method: 'POST',
        body: JSON.stringify({ reserved: table.status !== 'reserved' }),
      });
      setTables(updated);
      setNotice(
        table.status === 'reserved'
          ? `${table.name} reservation released.`
          : `${table.name} marked as Reserved.`
      );
    } catch (err: any) {
      setError(err.message || 'Failed to update reservation');
    } finally {
      setBusyTableId(null);
    }
  };

  const handleClearTable = async (table: CafeTable) => {
    setBusyTableId(table.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${table.id}/clear`, {
        method: 'POST',
      });
      clearOrderBillingMeta(table.currentOrderId);
      setTables(updated);
      setConfirmClearId(null);
      if (activeTableId === table.id) setActiveTableId(null);
      setNotice(`${table.name} closed and marked Available.`);
    } catch (err: any) {
      setError(err.message || 'Failed to close table');
    } finally {
      setBusyTableId(null);
    }
  };

  const handleTransferSubmit = async () => {
    if (!transferSource || !transferTargetId) return;
    setBusyTableId(transferSource.id);
    setError(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${transferSource.id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ targetTableId: Number(transferTargetId) }),
      });
      setTables(updated);
      setNotice(`Order transferred from ${transferSource.name}.`);
      setTransferSource(null);
      setTransferTargetId('');
    } catch (err: any) {
      setError(err.message || 'Failed to transfer table order');
    } finally {
      setBusyTableId(null);
    }
  };

  const handleMergeSubmit = async () => {
    if (!mergeTarget || !mergeSourceId) return;
    setBusyTableId(mergeTarget.id);
    setError(null);
    try {
      const updated = await apiFetch<CafeTable[]>(`/api/tables/${mergeTarget.id}/merge`, {
        method: 'POST',
        body: JSON.stringify({ sourceTableId: Number(mergeSourceId) }),
      });
      setTables(updated);
      setNotice(`Tables merged into ${mergeTarget.name}.`);
      setMergeTarget(null);
      setMergeSourceId('');
    } catch (err: any) {
      setError(err.message || 'Failed to merge tables');
    } finally {
      setBusyTableId(null);
    }
  };

  const taxEnabled = settings?.taxEnabled ?? true;
  const canDiscount = actor?.role === 'admin' || actor?.permissions?.canDiscount;
  const trimmedPhone = customerPhone.trim();
  const matchedCustomer = trimmedPhone
    ? customers.find((c) => c.phone.trim() === trimmedPhone) ?? null
    : null;

  const activeItems = activeTable?.currentOrder?.items || [];
  const activeSubtotal = activeItems.reduce((s, it) => s + Number(it.unitPrice) * it.quantity, 0);
  const activeItemDiscountSum = activeItems.reduce((sum, it) => {
    const lineSub = Number(it.unitPrice) * it.quantity;
    const explicitDisc = Number(it.discountAmount || 0);
    const lineDisc = explicitDisc > 0 ? explicitDisc : parseItemNotesAndDiscount(it.notes).itemDiscount;
    return sum + Math.min(lineSub, Math.max(0, lineDisc));
  }, 0);
  const parsedDiscount = Math.min(
    activeSubtotal,
    Math.max(activeItemDiscountSum, Math.max(0, Number(discountAmount || 0)))
  );
  const billLevelDisc = Math.max(0, parsedDiscount - activeItemDiscountSum);
  const afterItemDisc = Math.max(0, activeSubtotal - activeItemDiscountSum);
  const rawTaxAfterItemDisc = taxEnabled
    ? activeItems.reduce((s, it) => {
        const lineSub = Number(it.unitPrice) * it.quantity;
        const explicitDisc = Number(it.discountAmount || 0);
        const lineDisc = Math.min(
          lineSub,
          Math.max(0, explicitDisc > 0 ? explicitDisc : parseItemNotesAndDiscount(it.notes).itemDiscount)
        );
        return s + Math.max(0, lineSub - lineDisc) * (Number(it.taxRate) / 100);
      }, 0)
    : 0;
  const discountFactor =
    afterItemDisc > 0 ? Math.max(0, afterItemDisc - billLevelDisc) / afterItemDisc : 1;
  const activeTax = Math.round(rawTaxAfterItemDisc * discountFactor * 100) / 100;
  const activeExtraCharges = Math.max(0, Math.round(Number(additionalCharges || 0) * 100) / 100);
  const activeTotal =
    Math.round(Math.max(0, activeSubtotal - parsedDiscount + activeTax + activeExtraCharges) * 100) /
    100;

  const handleSettleTableBill = async () => {
    if (!activeTable || activeItems.length === 0 || settling) return;
    setModalError(null);
    setSettling(true);
    try {
      const payload: any = {
        tableId: activeTable.id,
        orderId: activeTable.currentOrder?.id ?? null,
        orderType: /^\s*takeaway\b/i.test(activeTable.name) ? 'takeaway' : 'dine_in',
        customerId: matchedCustomer?.id ?? activeTable.currentOrder?.customerId ?? null,
        customerName: customerName.trim() || matchedCustomer?.name || '',
        customerPhone: trimmedPhone,
        items: activeItems.map((it) => {
          const parsed = parseItemNotesAndDiscount(it.notes);
          const explicitDisc = Number(it.discountAmount || 0);
          return {
            productId: it.productId,
            productName: it.productName,
            variantName: it.variantName || '',
            addonsJson: Array.isArray(it.addonsJson) ? it.addonsJson : [],
            unitPrice: Number(it.unitPrice),
            quantity: it.quantity,
            discountAmount: explicitDisc > 0 ? explicitDisc : parsed.itemDiscount,
            taxRate: Number(it.taxRate),
            notes: explicitDisc > 0 ? (it.notes || '') : parsed.notes,
          };
        }),
        selectedOfferId,
        manualDiscount: Math.max(0, Math.round(billLevelDisc * 100) / 100),
        discountAmount: parsedDiscount,
        additionalCharges: activeExtraCharges,
        paymentMethod,
        employeeId: selectedEmployeeId || actor?.employeeId || null,
        notes: activeTable.currentOrder?.notes || '',
      };

      if (paymentMethod === 'cash') {
        payload.cashAmount = cashAmount !== '' ? Number(cashAmount) : activeTotal;
      } else if (paymentMethod === 'upi') {
        payload.upiAmount = upiAmount !== '' ? Number(upiAmount) : activeTotal;
      } else if (paymentMethod === 'card') {
        payload.cardAmount = cardAmount !== '' ? Number(cardAmount) : activeTotal;
      } else if (paymentMethod === 'split') {
        payload.cashAmount = Number(cashAmount || 0);
        payload.upiAmount = Number(upiAmount || 0);
        payload.cardAmount = Number(cardAmount || 0);
      }

      const createdBill = await apiFetch<Bill>('/api/bills', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      clearOrderBillingMeta(activeTable.currentOrder?.id);
      setActiveTableId(null);
      setAutoPrintReceipt(true);
      setActiveReceiptBill(createdBill);
      setNotice(`Bill ${createdBill.billNumber} generated and ${activeTable.name} closed.`);
      await loadData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to generate bill');
    } finally {
      setSettling(false);
    }
  };

  const openSettleCounterBill = (bill: Bill) => {
    const due = Number(bill.outstandingAmount || bill.totalAmount);
    setSettlingCounterBill(bill);
    setCounterPayMethod('cash');
    setCounterCashAmt(due.toFixed(2));
    setCounterUpiAmt('0.00');
    setCounterCardAmt('0.00');
    setCounterError(null);
  };

  const handleSettleCounterBill = async () => {
    if (!settlingCounterBill) return;
    const due = Number(settlingCounterBill.outstandingAmount);
    setCounterError(null);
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
      } else if (counterPayMethod === 'card') {
        payload.amount = counterCardAmt !== '' ? Number(counterCardAmt) : due;
      } else {
        payload.cashAmount = Number(counterCashAmt || 0);
        payload.upiAmount = Number(counterUpiAmt || 0);
        payload.cardAmount = Number(counterCardAmt || 0);
      }

      const settled = await apiFetch<Bill>(`/api/bills/${settlingCounterBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSettlingCounterBill(null);
      setAutoPrintReceipt(true);
      setActiveReceiptBill(settled);
      await loadData();
    } catch (err: any) {
      setCounterError(err.message || 'Failed to settle bill');
    } finally {
      setCounterSettling(false);
    }
  };

  const counts = {
    all: tables.length,
    available: tables.filter((t) => t.status === 'available').length,
    occupied: tables.filter((t) => t.status === 'occupied').length,
    billing_pending: tables.filter((t) => t.status === 'billing_pending').length,
    reserved: tables.filter((t) => t.status === 'reserved').length,
  };

  const filteredTables = tables.filter((t) =>
    statusFilter === 'all' ? true : t.status === statusFilter
  );

  const availableTargets = tables.filter(
    (t) => t.status === 'available' && t.id !== transferSource?.id
  );
  const occupiedSources = tables.filter(
    (t) => Boolean(t.currentOrderId) && t.id !== mergeTarget?.id
  );

  return (
    <div className="space-y-5">
      {/* Top Bar & Status Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All Tables (${counts.all})` },
              { id: 'available', label: `Available (${counts.available})` },
              { id: 'occupied', label: `Occupied (${counts.occupied})` },
              { id: 'billing_pending', label: `Bill Pending (${counts.billing_pending})` },
              { id: 'reserved', label: `Reserved (${counts.reserved})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-espresso text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Floor
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700">
          {notice}
        </div>
      )}

      {/* Visual Tables Grid */}
      {loading && tables.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-lg border border-line bg-surface" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTables.map((table) => {
            const isOccupied = Boolean(table.currentOrder);
            const isBilling = table.status === 'billing_pending';
            const isReserved = table.status === 'reserved';

            const theme = isBilling
              ? {
                  card: 'border-amber-300 bg-amber-50/70',
                  badge: 'text-amber-800',
                  label: 'Bill Pending',
                  Icon: Clock,
                }
              : isOccupied
              ? {
                  card: 'border-brand-border bg-brand-soft/60',
                  badge: 'text-brand',
                  label: 'Occupied',
                  Icon: Utensils,
                }
              : isReserved
              ? {
                  card: 'border-line-strong bg-surface-alt',
                  badge: 'text-ink-soft',
                  label: 'Reserved',
                  Icon: CalendarClock,
                }
              : {
                  card: 'border-emerald-300/80 bg-surface',
                  badge: 'text-emerald-700',
                  label: 'Available',
                  Icon: CheckCircle2,
                };

            const StatusIcon = theme.Icon;
            const totalItems = table.currentOrder?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;

            return (
              <div
                key={table.id}
                role="button"
                tabIndex={0}
                onClick={() => onProceedToBill?.(table)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onProceedToBill?.(table);
                  }
                }}
                className={`flex cursor-pointer flex-col justify-between rounded-lg border p-4 transition-colors hover:border-brand ${theme.card}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-ink">{table.name}</h3>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                        <Users className="h-3 w-3" />{' '}
                        {/^\s*takeaway\b/i.test(table.name)
                          ? 'Takeaway Counter'
                          : `${table.capacity} seats`}
                      </p>
                    </div>
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${theme.badge}`}>
                      <StatusIcon className="h-3.5 w-3.5" />
                      {theme.label}
                    </span>
                  </div>

                  {table.currentOrder ? (
                    <div className="mt-3 rounded-md border border-line bg-surface p-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-ink-soft tabular-nums">
                          {table.currentOrder.orderNumber}
                        </span>
                        <span className="font-mono text-sm font-bold text-ink tabular-nums">
                          {formatINR(table.currentOrder.total)}
                        </span>
                      </div>
                      {(table.currentOrder.customerName || table.currentOrder.customerPhone) && (
                        <p className="mt-1 truncate text-[11px] font-medium text-ink-soft">
                          {table.currentOrder.customerName || 'Guest'}
                          {table.currentOrder.customerPhone ? ` · ${table.currentOrder.customerPhone}` : ''}
                        </p>
                      )}
                      <p className="mt-1 truncate text-[11px] text-muted">
                        {totalItems} {totalItems === 1 ? 'item' : 'items'} ·{' '}
                        {table.currentOrder.items
                          .slice(0, 2)
                          .map((i) => `${i.productName} ×${i.quantity}`)
                          .join(', ')}
                        {table.currentOrder.items.length > 2 ? '…' : ''}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-brand">
                        Click card to open in Billing
                      </p>
                    </div>
                  ) : (
                    <div className="mt-3 rounded-md border border-dashed border-line bg-surface-tint px-3 py-4 text-center text-xs text-muted">
                      {isReserved ? 'Reserved for arriving guest' : 'Click to start new table order'}
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div
                  className="mt-4 space-y-2 border-t border-line/80 pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  {table.currentOrder ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onProceedToBill?.(table)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Open Billing
                        </button>
                        <button
                          type="button"
                          onClick={() => openSettleModal(table)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand px-2.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Generate Bill
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setTransferSource(table);
                            setTransferTargetId('');
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-muted hover:bg-surface hover:text-ink"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          Transfer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMergeTarget(table);
                            setMergeSourceId('');
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-muted hover:bg-surface hover:text-ink"
                        >
                          <GitMerge className="h-3 w-3" />
                          Merge
                        </button>
                        {confirmClearId === table.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyTableId === table.id}
                              onClick={() => void handleClearTable(table)}
                              className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white hover:bg-red-700"
                            >
                              Close
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClearId(null)}
                              className="rounded border border-line bg-surface px-1.5 py-0.5 text-muted"
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmClearId(table.id)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Close Table
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onProceedToBill?.(table)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                      >
                        <Utensils className="h-3.5 w-3.5" />
                        New Order
                      </button>
                      <button
                        type="button"
                        disabled={busyTableId === table.id}
                        onClick={() => void handleToggleReserve(table)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint disabled:opacity-50"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        {isReserved ? 'Unreserve' : 'Reserve'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pending Counter / Takeaway Bills Awaiting Settlement */}
      {pendingBills.length > 0 && (
        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Pending Counter &amp; Takeaway Bills ({pendingBills.length})
              </h3>
              <p className="text-xs text-muted">
                Saved orders awaiting payment settlement
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Bill #</th>
                  <th className="px-3 py-2.5">Time</th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Items</th>
                  <th className="px-3 py-2.5 text-right">Due Amount</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {pendingBills.map((b) => (
                  <tr key={b.id} className="hover:bg-surface-tint">
                    <td className="px-3 py-2.5 font-mono font-semibold text-ink tabular-nums">
                      {b.billNumber}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-muted tabular-nums whitespace-nowrap">
                      {formatDateTimeIST(b.billedAt)}
                    </td>
                    <td className="px-3 py-2.5 text-ink-soft">
                      {b.customerName || b.customerPhone
                        ? `${b.customerName || 'Guest'}${b.customerPhone ? ` · ${b.customerPhone}` : ''}`
                        : 'Walk-in'}
                    </td>
                    <td className="px-3 py-2.5 text-muted">
                      {b.items.map((it) => `${it.productName} ×${it.quantity}`).join(', ')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-700 tabular-nums">
                      {formatINR(b.outstandingAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openSettleCounterBill(b)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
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

      {/* Settle Table Bill Modal */}
      {activeTable && activeTable.currentOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Settle Bill — {activeTable.name}
                </h3>
                <p className="text-xs text-muted">
                  Order {activeTable.currentOrder.orderNumber} · {activeItems.reduce((s, i) => s + i.quantity, 0)} items
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTableId(null)}
                className="rounded-md p-1 text-subtle hover:bg-surface-alt hover:text-ink-soft"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {modalError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {modalError}
                </div>
              )}

              {/* Order Items Summary */}
              <div className="rounded-md border border-line">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold text-muted">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {activeItems.map((it, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium text-ink">
                          {it.productName}
                          {it.notes && <span className="block text-[11px] text-muted">{it.notes}</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(it.unitPrice)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          {formatINR(Number(it.unitPrice) * it.quantity)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Customer & Staff & Discount */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Customer Phone</label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhone(val);
                      const exact = customers.find((c) => c.phone.trim() === val.trim());
                      if (exact && !customerName.trim()) setCustomerName(exact.name);
                    }}
                    placeholder="Optional 10-digit phone"
                    className="w-full rounded-md border border-line px-3 py-2 font-mono text-xs outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Customer Name</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Guest name"
                    className="w-full rounded-md border border-line px-3 py-2 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Billed By</label>
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs"
                  >
                    <option value="">{actor?.name}</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
                      </option>
                    ))}
                  </select>
                </div>
                {canDiscount && (
                  <div>
                    <label className="mb-1 block font-semibold text-ink-soft">Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      max={activeSubtotal}
                      step="0.01"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="w-full rounded-md border border-line px-3 py-2 font-mono text-xs tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                )}
              </div>

              {/* Payment Mode */}
              <div>
                <p className="mb-1.5 font-semibold text-ink-soft">Payment Mode</p>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'cash', label: 'Cash' },
                      { id: 'upi', label: 'UPI' },
                      { id: 'card', label: 'Card' },
                      { id: 'split', label: 'Split' },
                      { id: 'credit', label: 'Due' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(m.id);
                        if (m.id === 'split') {
                          setCashAmount('');
                          setUpiAmount(activeTotal.toFixed(2));
                          setCardAmount('0');
                        }
                      }}
                      className={`rounded-md border py-2 font-semibold transition-colors ${
                        paymentMethod === m.id
                          ? 'border-brand bg-brand text-white'
                          : 'border-line bg-surface text-ink-soft hover:bg-surface-tint'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'split' && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-muted">Cash (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={cashAmount}
                        onChange={(e) => {
                          const c = Number(e.target.value || 0);
                          setCashAmount(e.target.value);
                          setUpiAmount(String(Math.max(0, Math.round((activeTotal - c - Number(cardAmount || 0)) * 100) / 100)));
                        }}
                        className="w-full rounded-md border border-line px-2.5 py-1.5 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-muted">UPI (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={upiAmount}
                        onChange={(e) => setUpiAmount(e.target.value)}
                        className="w-full rounded-md border border-line px-2.5 py-1.5 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-muted">Card (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={cardAmount}
                        onChange={(e) => setCardAmount(e.target.value)}
                        className="w-full rounded-md border border-line px-2.5 py-1.5 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Totals Summary */}
              <div className="space-y-1 rounded-md border border-line bg-surface-tint p-3">
                <div className="flex justify-between text-muted">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(activeSubtotal)}</span>
                </div>
                {parsedDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatINR(parsedDiscount)}</span>
                  </div>
                )}
                {taxEnabled && (
                  <div className="flex justify-between text-muted">
                    <span>{settings?.taxLabel || 'GST'}</span>
                    <span className="font-mono tabular-nums">{formatINR(activeTax)}</span>
                  </div>
                )}
                {activeExtraCharges > 0 && (
                  <div className="flex justify-between text-muted">
                    <span>Extra Charges</span>
                    <span className="font-mono tabular-nums">+{formatINR(activeExtraCharges)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-line pt-2 text-sm font-bold text-ink">
                  <span>Payable Total</span>
                  <span className="font-mono tabular-nums">{formatINR(activeTotal)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-tint px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  const t = activeTable;
                  setActiveTableId(null);
                  onProceedToBill?.(t);
                }}
                className="rounded-md border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-alt"
              >
                Edit Items in POS
              </button>
              <button
                type="button"
                disabled={settling}
                onClick={() => void handleSettleTableBill()}
                className="inline-flex items-center gap-2 rounded-md bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" />
                {settling ? 'Generating Bill...' : 'Complete Payment & Print Bill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Table Modal */}
      {transferSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">
                Transfer Order — {transferSource.name}
              </h3>
              <button
                type="button"
                onClick={() => setTransferSource(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block font-semibold text-ink-soft">
                Select Available Target Table
              </label>
              <select
                value={transferTargetId}
                onChange={(e) => setTransferTargetId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-md border border-line bg-surface px-3 py-2"
              >
                <option value="">Choose table...</option>
                {availableTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({/^\s*takeaway\b/i.test(t.name) ? 'Takeaway' : `${t.capacity} seats`})
                  </option>
                ))}
              </select>
              {availableTargets.length === 0 && (
                <p className="text-[11px] text-amber-700">No empty tables available right now.</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferSource(null)}
                  className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!transferTargetId || busyTableId === transferSource.id}
                  onClick={() => void handleTransferSubmit()}
                  className="rounded-md bg-brand px-4 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  Transfer Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Merge Tables Modal */}
      {mergeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">
                Merge Table into {mergeTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setMergeTarget(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <p className="text-muted">
                Move all items from another active table into <strong>{mergeTarget.name}</strong> and mark the other table available.
              </p>
              <select
                value={mergeSourceId}
                onChange={(e) => setMergeSourceId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-md border border-line bg-surface px-3 py-2"
              >
                <option value="">Select occupied table to merge...</option>
                {occupiedSources.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({formatINR(t.currentOrder?.total ?? 0)})
                  </option>
                ))}
              </select>
              {occupiedSources.length === 0 && (
                <p className="text-[11px] text-amber-700">No other occupied tables to merge.</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMergeTarget(null)}
                  className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!mergeSourceId || busyTableId === mergeTarget.id}
                  onClick={() => void handleMergeSubmit()}
                  className="rounded-md bg-brand px-4 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  Merge Tables
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settle Pending Counter Bill Modal */}
      {settlingCounterBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Settle Bill {settlingCounterBill.billNumber}
                </h3>
                <p className="text-xs text-muted">
                  Balance Due:{' '}
                  <span className="font-mono font-bold text-ink tabular-nums">
                    {formatINR(settlingCounterBill.outstandingAmount)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingCounterBill(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              {counterError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {counterError}
                </div>
              )}

              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'cash', label: 'Cash' },
                    { id: 'upi', label: 'UPI' },
                    { id: 'card', label: 'Card' },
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
                        setCounterUpiAmt('0');
                        setCounterCardAmt('0');
                      } else if (m.id === 'upi') {
                        setCounterCashAmt('0');
                        setCounterUpiAmt(due.toFixed(2));
                        setCounterCardAmt('0');
                      } else if (m.id === 'card') {
                        setCounterCashAmt('0');
                        setCounterUpiAmt('0');
                        setCounterCardAmt(due.toFixed(2));
                      } else {
                        setCounterCashAmt('');
                        setCounterUpiAmt(due.toFixed(2));
                        setCounterCardAmt('0');
                      }
                    }}
                    className={`rounded-md border py-2 font-semibold ${
                      counterPayMethod === m.id
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface text-ink-soft hover:bg-surface-tint'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {counterPayMethod === 'split' ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-muted">Cash (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={counterCashAmt}
                      onChange={(e) => {
                        const due = Number(settlingCounterBill.outstandingAmount);
                        const c = Number(e.target.value || 0);
                        setCounterCashAmt(e.target.value);
                        setCounterUpiAmt(String(Math.max(0, Math.round((due - c - Number(counterCardAmt || 0)) * 100) / 100)));
                      }}
                      className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted">UPI (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={counterUpiAmt}
                      onChange={(e) => setCounterUpiAmt(e.target.value)}
                      className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted">Card (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={counterCardAmt}
                      onChange={(e) => setCounterCardAmt(e.target.value)}
                      className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">
                    Amount Received (₹)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={Number(settlingCounterBill.outstandingAmount)}
                    step="0.01"
                    value={
                      counterPayMethod === 'cash'
                        ? counterCashAmt
                        : counterPayMethod === 'upi'
                        ? counterUpiAmt
                        : counterCardAmt
                    }
                    onChange={(e) => {
                      if (counterPayMethod === 'cash') setCounterCashAmt(e.target.value);
                      else if (counterPayMethod === 'upi') setCounterUpiAmt(e.target.value);
                      else setCounterCardAmt(e.target.value);
                    }}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono tabular-nums"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={counterSettling}
                onClick={() => void handleSettleCounterBill()}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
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
