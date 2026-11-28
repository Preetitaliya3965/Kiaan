import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, IndianRupee } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatDateIST,
  formatDateTimeIST,
  formatINR,
  getDateDaysAgoIST,
  getTodayIST,
} from '../lib/format.ts';
import type { Purchase } from '../types.ts';

export function PurchaseOutstandingPage() {
  const { apiFetch, syncVersion } = useAuth();
  const [from, setFrom] = useState(getDateDaysAgoIST(30));
  const [to, setTo] = useState(getTodayIST());
  const [includeSettled, setIncludeSettled] = useState(false);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);

  const [payingPurchase, setPayingPurchase] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ purchases: Purchase[] }>(
        `/api/outstanding/purchases?from=${from}&to=${to}&includeSettled=${includeSettled}`
      );
      setPurchases(res.purchases);
    } catch (err) {
      console.error('Load purchase outstanding error:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, from, to, includeSettled]);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion.purchases]);

  const openPayModal = (p: Purchase) => {
    setPayingPurchase(p);
    setPayAmount(String(Number(p.remainingAmount).toFixed(2)));
    setPayMethod('cash');
    setPayNotes('');
    setError(null);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPurchase) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/purchases/${payingPurchase.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          notes: payNotes,
        }),
      });
      setPayingPurchase(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to record purchase payment');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPending = purchases.reduce((s, p) => s + Number(p.remainingAmount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-[#1F140E]">
            Purchase Outstanding (Payables)
          </h2>
          <p className="text-xs text-[#6E4B37]">
            Default view: Last 30 days · Total Pending Payables:{' '}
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

      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
        {loading ? (
          <div className="h-44 animate-pulse rounded-lg bg-[#EFE7D8]" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2.5 pr-3">Purchase Date</th>
                  <th className="py-2.5 pr-3">Item Name &amp; Description</th>
                  <th className="py-2.5 pr-3 text-right">Total Amount</th>
                  <th className="py-2.5 pr-3 text-right">Already Paid</th>
                  <th className="py-2.5 pr-3 text-right">Remaining</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7D8]">
                {purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-[#EFE7D8]/40">
                    <td className="py-3 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                      {formatDateIST(p.purchaseDate)}
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#1F140E]">{p.itemName}</p>
                      {p.description && (
                        <p className="text-[11px] text-[#6E4B37]">{p.description}</p>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums">
                      {formatINR(p.totalAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {formatINR(p.paidAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-bold text-[#C2410C] tabular-nums">
                      {formatINR(p.remainingAmount)}
                    </td>
                    <td className="py-3 pr-3 capitalize">
                      <span
                        className={`font-semibold ${
                          p.paymentStatus === 'paid'
                            ? 'text-[#15803D]'
                            : p.paymentStatus === 'partial'
                            ? 'text-[#C2410C]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {Number(p.remainingAmount) > 0 ? (
                        <button
                          type="button"
                          onClick={() => openPayModal(p)}
                          className="inline-flex items-center gap-1 rounded bg-[#3B2314] px-3 py-1.5 text-[11px] font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                        >
                          <IndianRupee className="h-3 w-3" />
                          Pay Balance
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-[#15803D]">
                          Settled
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {purchases.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#6E4B37]">
                      No pending purchase payments in this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payingPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6 shadow-xl">
            <h3 className="font-serif text-lg font-bold text-[#1F140E]">
              Pay Purchase — {payingPurchase.itemName}
            </h3>
            <p className="mt-1 text-xs text-[#6E4B37]">
              Remaining Payable:{' '}
              <span className="font-mono font-bold text-[#C2410C] tabular-nums">
                {formatINR(payingPurchase.remainingAmount)}
              </span>
            </p>

            {payingPurchase.payments && payingPurchase.payments.length > 0 && (
              <div className="mt-3 rounded-lg border border-[#E2D6C3] bg-[#EFE7D8]/60 p-3 text-[11px]">
                <p className="mb-1 font-semibold text-[#3B2314]">Payment History</p>
                {payingPurchase.payments.map((pp) => (
                  <div key={pp.id} className="flex justify-between text-[#5C4435]">
                    <span>
                      {formatDateTimeIST(pp.paidAt)} · {pp.method.toUpperCase()}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatINR(pp.amount)}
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

            <form onSubmit={handlePaySubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  Payment Amount (₹)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0.01"
                    max={Number(payingPurchase.remainingAmount)}
                    step="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-sm font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmount(String(Number(payingPurchase.remainingAmount).toFixed(2)))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C7B69D] bg-[#EFE7D8] px-3 py-2 font-semibold text-[#3B2314] whitespace-nowrap"
                  >
                    <CheckCircle className="h-3.5 w-3.5" />
                    Full Due
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional reference..."
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingPurchase(null)}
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
    </div>
  );
}
