import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, Eye, IndianRupee } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import {
  formatDateIST,
  formatDateTimeIST,
  formatINR,
  getDateDaysAgoIST,
  getTodayIST,
} from '../lib/format.ts';
import type { Bill } from '../types.ts';

export function SaleOutstandingPage() {
  const { apiFetch, settings, syncVersion } = useAuth();
  const [from, setFrom] = useState(getDateDaysAgoIST(30));
  const [to, setTo] = useState(getTodayIST());
  const [includeSettled, setIncludeSettled] = useState(false);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'upi'>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ bills: Bill[] }>(
        `/api/outstanding/sales?from=${from}&to=${to}&includeSettled=${includeSettled}`
      );
      setBills(res.bills);
    } catch (err) {
      console.error('Load sale outstanding failed:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, from, to, includeSettled]);

  useEffect(() => {
    loadBills();
  }, [loadBills, syncVersion.bills]);

  const openPaymentModal = (bill: Bill, full = false) => {
    setPayingBill(bill);
    setPayAmount(
      full ? String(Number(bill.outstandingAmount).toFixed(2)) : String(Number(bill.outstandingAmount).toFixed(2))
    );
    setPayMethod('cash');
    setPayNotes('');
    setError(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBill) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/bills/${payingBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          notes: payNotes,
        }),
      });
      setPayingBill(null);
      await loadBills();
    } catch (err: any) {
      setError(err.message || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPending = bills.reduce((s, b) => s + Number(b.outstandingAmount), 0);

  return (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-[#1F140E]">
            Sale Outstanding (Customer Receivables)
          </h2>
          <p className="text-xs text-[#6E4B37]">
            Default view: Last 30 days · Total Pending:{' '}
            <span className="font-mono font-bold text-[#C2410C] tabular-nums">
              {formatINR(totalPending)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
          />
          <span className="text-[#6E4B37]">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
          />
          <label className="ml-2 flex items-center gap-1.5 font-medium text-[#3B2314]">
            <input
              type="checkbox"
              checked={includeSettled}
              onChange={(e) => setIncludeSettled(e.target.checked)}
              className="accent-[#3B2314]"
            />
            Show Paid
          </label>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
        {loading ? (
          <div className="h-44 animate-pulse rounded-lg bg-[#EFE7D8]" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2.5 pr-3">Bill #</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Guest / Table</th>
                  <th className="py-2.5 pr-3 text-right">Bill Total</th>
                  <th className="py-2.5 pr-3 text-right">Paid</th>
                  <th className="py-2.5 pr-3 text-right">Outstanding</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7D8]">
                {bills.map((b) => (
                  <tr key={b.id} className="hover:bg-[#EFE7D8]/40">
                    <td className="py-3 pr-3 font-mono font-semibold tabular-nums">
                      {b.billNumber}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                      {formatDateIST(b.billedAt)}
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-medium text-[#1F140E]">
                        {b.customerName || 'Walk-in Guest'}
                      </p>
                      <p className="text-[11px] text-[#6E4B37]">{b.tableName}</p>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums">
                      {formatINR(b.totalAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {formatINR(b.paidAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-bold text-[#C2410C] tabular-nums">
                      {formatINR(b.outstandingAmount)}
                    </td>
                    <td className="py-3 pr-3 capitalize">
                      <span
                        className={`font-semibold ${
                          b.paymentStatus === 'paid'
                            ? 'text-[#15803D]'
                            : b.paymentStatus === 'partial'
                            ? 'text-[#C2410C]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {b.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setReceiptBill(b)}
                        className="inline-flex items-center gap-1 rounded border border-[#C7B69D] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                      >
                        <Eye className="h-3 w-3" />
                        Details
                      </button>
                      {Number(b.outstandingAmount) > 0 && (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(b, true)}
                          className="ml-1.5 inline-flex items-center gap-1 rounded bg-[#3B2314] px-2.5 py-1 text-[11px] font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                        >
                          <IndianRupee className="h-3 w-3" />
                          Collect
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {bills.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#6E4B37]">
                      No pending customer bills in this date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Collect Payment Modal */}
      {payingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6 shadow-xl">
            <h3 className="font-serif text-lg font-bold text-[#1F140E]">
              Record Payment — {payingBill.billNumber}
            </h3>
            <p className="mt-1 text-xs text-[#6E4B37]">
              Remaining Balance:{' '}
              <span className="font-mono font-bold text-[#C2410C] tabular-nums">
                {formatINR(payingBill.outstandingAmount)}
              </span>
            </p>

            {payingBill.payments && payingBill.payments.length > 0 && (
              <div className="mt-3 rounded-lg border border-[#E2D6C3] bg-[#EFE7D8]/60 p-3 text-[11px]">
                <p className="mb-1 font-semibold text-[#3B2314]">Payment History</p>
                {payingBill.payments.map((p) => (
                  <div key={p.id} className="flex justify-between text-[#5C4435]">
                    <span>
                      {formatDateTimeIST(p.paidAt)} · {p.method.toUpperCase()} ({p.collectedByName})
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatINR(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <form onSubmit={handleRecordPayment} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  Amount Received (₹)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0.01"
                    max={Number(payingBill.outstandingAmount)}
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-sm font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount(String(Number(payingBill.outstandingAmount).toFixed(2)))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C7B69D] bg-[#EFE7D8] px-3 py-2 font-semibold text-[#3B2314] whitespace-nowrap"
                  >
                    <CheckCircle className="h-3.5 w-3.5" />
                    Full Due
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  Collection Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('cash')}
                    className={`rounded-lg border py-2 font-semibold ${
                      payMethod === 'cash'
                        ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2]'
                        : 'border-[#D4C4AC] bg-white text-[#3B2314]'
                    }`}
                  >
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod('upi')}
                    className={`rounded-lg border py-2 font-semibold ${
                      payMethod === 'upi'
                        ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2]'
                        : 'border-[#D4C4AC] bg-white text-[#3B2314]'
                    }`}
                  >
                    UPI
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  Notes / Reference
                </label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional UPI ref or note"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingBill(null)}
                  className="rounded-lg border border-[#C7B69D] px-4 py-2 font-semibold text-[#3B2314]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#3B2314] px-4 py-2 font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                >
                  {submitting ? 'Saving...' : 'Save Payment'}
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
          onClose={() => setReceiptBill(null)}
        />
      )}
    </div>
  );
}
