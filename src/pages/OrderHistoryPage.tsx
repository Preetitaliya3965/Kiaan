import React, { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  CheckCircle2,
  Eye,
  IndianRupee,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import { triggerThermalPrint } from '../lib/printPortal.ts';
import {
  formatDateIST,
  formatDateTimeIST,
  formatINR,
  getDateDaysAgoIST,
  getTodayIST,
} from '../lib/format.ts';
import type { Bill } from '../types.ts';

export function OrderHistoryPage() {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const canRefund = isAdmin || actor?.permissions?.canDeleteBills;

  const [tab, setTab] = useState<'bills' | 'receivables'>('bills');

  // All Bills tab
  const [bills, setBills] = useState<Bill[]>([]);
  const [loadingBills, setLoadingBills] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'upi' | 'card' | 'split' | 'credit'>('all');

  // Receivables tab
  const [from, setFrom] = useState(getDateDaysAgoIST(30));
  const [to, setTo] = useState(getTodayIST());
  const [includeSettled, setIncludeSettled] = useState(false);
  const [receivables, setReceivables] = useState<Bill[]>([]);
  const [loadingReceivables, setLoadingReceivables] = useState(false);

  // Modals
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [payMethod, setPayMethod] = useState<'cash' | 'upi' | 'card' | 'split'>('cash');
  const [payAmount, setPayAmount] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [splitUpi, setSplitUpi] = useState('');
  const [splitCard, setSplitCard] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const [refundBill, setRefundBill] = useState<Bill | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBills = useCallback(async () => {
    setLoadingBills(true);
    try {
      const rows = await apiFetch<Bill[]>('/api/bills?limit=200');
      setBills(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load order history');
    } finally {
      setLoadingBills(false);
    }
  }, [apiFetch]);

  const loadReceivables = useCallback(async () => {
    setLoadingReceivables(true);
    try {
      const res = await apiFetch<{ bills: Bill[] }>(
        `/api/outstanding/sales?from=${from}&to=${to}&includeSettled=${includeSettled}`
      );
      setReceivables(Array.isArray(res?.bills) ? res.bills : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load receivables');
    } finally {
      setLoadingReceivables(false);
    }
  }, [apiFetch, from, to, includeSettled]);

  useEffect(() => {
    loadBills();
  }, [loadBills, syncVersion.bills]);

  useEffect(() => {
    if (tab === 'receivables') loadReceivables();
  }, [tab, loadReceivables, syncVersion.bills]);

  const openPaymentModal = (bill: Bill) => {
    const due = Number(bill.outstandingAmount).toFixed(2);
    setPayingBill(bill);
    setPayMethod('cash');
    setPayAmount(due);
    setSplitCash('');
    setSplitUpi(due);
    setSplitCard('0');
    setPayNotes('');
    setPayError(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    setSubmittingPay(true);
    setPayError(null);
    try {
      const payload: any = {
        paymentMethod: payMethod,
        notes: payNotes.trim(),
      };
      if (payMethod === 'split') {
        payload.cashAmount = Number(splitCash || 0);
        payload.upiAmount = Number(splitUpi || 0);
        payload.cardAmount = Number(splitCard || 0);
      } else {
        payload.amount = Number(payAmount || 0);
      }
      const updated = await apiFetch<Bill>(`/api/bills/${payingBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setPayingBill(null);
      setNotice(`Payment recorded for ${updated.billNumber}.`);
      await Promise.all([loadBills(), tab === 'receivables' ? loadReceivables() : Promise.resolve()]);
    } catch (err: any) {
      setPayError(err.message || 'Failed to record payment');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundBill) return;
    setRefundSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<Bill>(`/api/bills/${refundBill.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ refundAmount: Number(refundAmount || 0) }),
      });
      setRefundBill(null);
      setNotice(`Refund updated for ${updated.billNumber}.`);
      await loadBills();
    } catch (err: any) {
      setError(err.message || 'Failed to process refund');
    } finally {
      setRefundSaving(false);
    }
  };

  const handleDeleteBill = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/bills/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice('Bill deleted.');
      await loadBills();
    } catch (err: any) {
      setError(err.message || 'Failed to delete bill');
    }
  };

  const filteredBills = bills.filter((b) => {
    if (statusFilter !== 'all' && b.paymentStatus !== statusFilter) return false;
    if (methodFilter !== 'all' && b.paymentMethod !== methodFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        b.billNumber.toLowerCase().includes(q) ||
        (b.tableName || '').toLowerCase().includes(q) ||
        (b.customerName || '').toLowerCase().includes(q) ||
        (b.customerPhone || '').toLowerCase().includes(q) ||
        b.employeeName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalPendingReceivables = receivables.reduce((s, b) => s + Number(b.outstandingAmount), 0);

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'bills'
                ? 'bg-espresso text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
            }`}
          >
            All Bills ({bills.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('receivables')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'receivables'
                ? 'bg-espresso text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
            }`}
          >
            Pending Receivables
          </button>
        </div>

        <button
          type="button"
          onClick={() => void (tab === 'bills' ? loadBills() : loadReceivables())}
          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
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

      {tab === 'bills' ? (
        <div className="rounded-lg border border-line bg-surface p-5">
          {/* Search & Filters */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bill #, customer, phone, table, staff..."
                className="w-full rounded-md border border-line py-2 pl-8 pr-3 text-xs outline-none focus:border-brand"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-soft"
              >
                <option value="all">All Status</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid / Credit</option>
              </select>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as any)}
                className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-soft"
              >
                <option value="all">All Payment Modes</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="split">Split</option>
                <option value="credit">Credit / Due</option>
              </select>
            </div>
          </div>

          {loadingBills ? (
            <div className="h-48 animate-pulse rounded-md bg-surface-alt" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Bill #</th>
                    <th className="px-3 py-2.5">Date &amp; Time</th>
                    <th className="px-3 py-2.5">Table / Type</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Staff</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5 text-right">Due</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredBills.map((b) => (
                    <tr key={b.id} className="hover:bg-surface-tint">
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink tabular-nums">
                        {b.billNumber}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-muted tabular-nums whitespace-nowrap">
                        {formatDateTimeIST(b.billedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-ink-soft">{b.tableName || 'Counter'}</td>
                      <td className="px-3 py-2.5 text-ink-soft">
                        {b.customerName || 'Walk-in'}
                        {b.customerPhone && (
                          <span className="block font-mono text-[11px] text-subtle">
                            {b.customerPhone}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-muted">{b.employeeName}</td>
                      <td className="px-3 py-2.5 font-medium uppercase text-muted">
                        {b.paymentMethod}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink tabular-nums">
                        {formatINR(b.totalAmount)}
                        {Number(b.refundAmount) > 0 && (
                          <span className="block text-[10px] font-normal text-red-600">
                            -{formatINR(b.refundAmount)} ref
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {Number(b.outstandingAmount) > 0.01 ? (
                          <span className="font-bold text-amber-700">
                            {formatINR(b.outstandingAmount)}
                          </span>
                        ) : (
                          <span className="text-subtle">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 capitalize">
                        <span
                          className={`font-semibold ${
                            b.paymentStatus === 'paid'
                              ? 'text-emerald-700'
                              : b.paymentStatus === 'partial'
                              ? 'text-amber-700'
                              : 'text-red-600'
                          }`}
                        >
                          {b.paymentStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAutoPrint(false);
                              setPrintNotice(null);
                              setReceiptBill(b);
                            }}
                            className="rounded border border-line bg-surface p-1.5 text-ink-soft hover:bg-surface-alt"
                            title="View Receipt"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              flushSync(() => {
                                setAutoPrint(false);
                                setPrintNotice(null);
                                setReceiptBill(b);
                              });
                              triggerThermalPrint(settings?.printerPaperWidth, (reason) => {
                                setPrintNotice(reason);
                              });
                            }}
                            className="rounded border border-line bg-surface p-1.5 text-ink-soft hover:bg-surface-alt"
                            title="Print Receipt"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {Number(b.outstandingAmount) > 0.01 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(b)}
                              className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-hover"
                            >
                              <IndianRupee className="h-3 w-3" />
                              Collect
                            </button>
                          )}
                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundBill(b);
                                setRefundAmount(String(Number(b.refundAmount || 0)));
                              }}
                              className="rounded border border-line bg-surface p-1.5 text-amber-700 hover:bg-amber-50"
                              title="Issue Refund"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isAdmin &&
                            (confirmDeleteId === b.id ? (
                              <span className="ml-1 inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBill(b.id)}
                                  className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded border border-line px-1.5 py-1 text-[10px]"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(b.id)}
                                className="rounded p-1.5 text-red-600 hover:bg-red-50"
                                title="Delete Bill"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredBills.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-muted">
                        No bills match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Customer Receivables (Credit &amp; Partial Bills)
              </h3>
              <p className="text-xs text-muted">
                Total Pending:{' '}
                <span className="font-mono font-bold text-amber-700 tabular-nums">
                  {formatINR(totalPendingReceivables)}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-md border border-line px-2.5 py-1.5 font-mono"
              />
              <span className="text-subtle">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-md border border-line px-2.5 py-1.5 font-mono"
              />
              <label className="ml-2 flex items-center gap-1.5 font-medium text-ink-soft">
                <input
                  type="checkbox"
                  checked={includeSettled}
                  onChange={(e) => setIncludeSettled(e.target.checked)}
                  className="accent-brand"
                />
                Show Settled
              </label>
            </div>
          </div>

          {loadingReceivables ? (
            <div className="h-44 animate-pulse rounded-md bg-surface-alt" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Bill #</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Customer / Table</th>
                    <th className="px-3 py-2.5 text-right">Bill Total</th>
                    <th className="px-3 py-2.5 text-right">Paid</th>
                    <th className="px-3 py-2.5 text-right">Outstanding</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {receivables.map((b) => (
                    <tr key={b.id} className="hover:bg-surface-tint">
                      <td className="px-3 py-2.5 font-mono font-semibold tabular-nums">{b.billNumber}</td>
                      <td className="px-3 py-2.5 font-mono text-muted tabular-nums whitespace-nowrap">
                        {formatDateIST(b.billedAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-ink">{b.customerName || 'Walk-in Guest'}</p>
                        <p className="text-[11px] text-muted">{b.tableName}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                        {formatINR(b.totalAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {formatINR(b.paidAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-700 tabular-nums">
                        {formatINR(b.outstandingAmount)}
                      </td>
                      <td className="px-3 py-2.5 capitalize">
                        <span
                          className={`font-semibold ${
                            b.paymentStatus === 'paid'
                              ? 'text-emerald-700'
                              : b.paymentStatus === 'partial'
                              ? 'text-amber-700'
                              : 'text-red-600'
                          }`}
                        >
                          {b.paymentStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setAutoPrint(false);
                            setReceiptBill(b);
                          }}
                          className="rounded border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:bg-surface-alt"
                        >
                          View
                        </button>
                        {Number(b.outstandingAmount) > 0.01 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(b)}
                            className="ml-1.5 inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-hover"
                          >
                            <IndianRupee className="h-3 w-3" />
                            Collect
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {receivables.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-muted">
                        No pending customer bills in this date range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Collect Balance Modal */}
      {payingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Collect Payment — {payingBill.billNumber}
                </h3>
                <p className="text-xs text-muted">
                  Remaining Due:{' '}
                  <span className="font-mono font-bold text-amber-700 tabular-nums">
                    {formatINR(payingBill.outstandingAmount)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingBill(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {payError && (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {payError}
              </div>
            )}

            <form onSubmit={handleRecordPayment} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-4 gap-2">
                {(['cash', 'upi', 'card', 'split'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setPayMethod(m);
                      const due = Number(payingBill.outstandingAmount).toFixed(2);
                      if (m === 'split') {
                        setSplitCash('');
                        setSplitUpi(due);
                        setSplitCard('0');
                      } else {
                        setPayAmount(due);
                      }
                    }}
                    className={`rounded-md border py-2 font-semibold uppercase ${
                      payMethod === m
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface text-ink-soft hover:bg-surface-tint'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {payMethod === 'split' ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-muted">Cash (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={splitCash}
                      onChange={(e) => {
                        const due = Number(payingBill.outstandingAmount);
                        const c = Number(e.target.value || 0);
                        setSplitCash(e.target.value);
                        setSplitUpi(String(Math.max(0, Math.round((due - c - Number(splitCard || 0)) * 100) / 100)));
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
                      value={splitUpi}
                      onChange={(e) => setSplitUpi(e.target.value)}
                      className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted">Card (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={splitCard}
                      onChange={(e) => setSplitCard(e.target.value)}
                      className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Amount Received (₹)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="0.01"
                      max={Number(payingBill.outstandingAmount)}
                      step="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full rounded-md border border-line px-3 py-2 font-mono font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setPayAmount(Number(payingBill.outstandingAmount).toFixed(2))}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-tint px-3 py-2 font-semibold text-ink-soft hover:bg-surface-alt whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Full Due
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Notes / Reference</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional reference"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingBill(null)}
                  className="rounded-md border border-line px-4 py-2 font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  {submittingPay ? 'Saving...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">
                Issue Refund — {refundBill.billNumber}
              </h3>
              <button
                type="button"
                onClick={() => setRefundBill(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRefundSubmit} className="mt-4 space-y-3 text-xs">
              <p className="text-muted">
                Bill Total: <strong className="font-mono text-ink">{formatINR(refundBill.totalAmount)}</strong>
              </p>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Refund Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  max={Number(refundBill.totalAmount)}
                  step="0.01"
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2 font-mono tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundBill(null)}
                  className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundSaving}
                  className="rounded-md bg-amber-600 px-4 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {refundSaving ? 'Saving...' : 'Apply Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {receiptBill && settings && (
        <BillReceiptModal
          bill={receiptBill}
          settings={settings}
          autoPrint={autoPrint}
          initialPrintNotice={printNotice}
          onClose={() => {
            setReceiptBill(null);
            setAutoPrint(false);
            setPrintNotice(null);
          }}
        />
      )}
    </div>
  );
}
