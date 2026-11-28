import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatINR, getTodayIST } from '../lib/format.ts';
import type { Purchase } from '../types.ts';

export function PurchasePage() {
  const { apiFetch, actor, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Simple Purchase Form (No complex party/supplier required)
  const [purchaseDate, setPurchaseDate] = useState(getTodayIST());
  const [itemName, setItemName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('kg');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPurchases = useCallback(async () => {
    try {
      const rows = await apiFetch<Purchase[]>('/api/purchases');
      setPurchases(rows);
    } catch (err) {
      console.error('Load purchases failed:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases, syncVersion.purchases]);

  const parsedTotal = Math.max(0, Number(totalAmount || 0));
  const parsedPaid = Math.min(parsedTotal, Math.max(0, Number(paidAmount || 0)));
  const remainingAmount = Math.max(0, Math.round((parsedTotal - parsedPaid) * 100) / 100);

  const resetForm = () => {
    setEditingId(null);
    setPurchaseDate(getTodayIST());
    setItemName('');
    setDescription('');
    setQuantity('1');
    setUnit('kg');
    setTotalAmount('');
    setPaidAmount('');
    setPaymentMethod('cash');
    setNotes('');
    setError(null);
  };

  const handleEdit = (p: Purchase) => {
    setEditingId(p.id);
    setPurchaseDate(p.purchaseDate);
    setItemName(p.itemName);
    setDescription(p.description || '');
    setQuantity(String(Number(p.quantity)));
    setUnit(p.unit || 'pcs');
    setTotalAmount(String(Number(p.totalAmount)));
    setPaidAmount(String(Number(p.paidAmount)));
    setPaymentMethod(p.paymentMethod);
    setNotes(p.notes || '');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const body = {
        purchaseDate,
        itemName,
        description,
        quantity: Number(quantity || 1),
        unit,
        totalAmount: parsedTotal,
        paidAmount: parsedPaid,
        paymentMethod,
        notes,
      };
      if (editingId) {
        await apiFetch(`/api/purchases/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await apiFetch('/api/purchases', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      resetForm();
      await loadPurchases();
    } catch (err: any) {
      setError(err.message || 'Failed to save purchase');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/purchases/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      await loadPurchases();
    } catch (err: any) {
      setError(err.message || 'Failed to delete purchase');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Simple Purchase Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-5"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#E2D6C3] pb-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#1F140E]">
              {editingId ? 'Edit Purchase Record' : 'Add New Purchase'}
            </h2>
            <p className="text-xs text-[#6E4B37]">
              Direct entry — no supplier account required
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg p-1.5 text-[#5C4435] hover:bg-[#EFE7D8]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            {error}
          </div>
        )}

        <div className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Purchase Date
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank Transfer</option>
                <option value="credit">Credit / Pay Later</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Item / Product Name
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Lavazza Arabica Beans, Whole Milk, Mozzarella"
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Purchase Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional brand or batch details"
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Quantity</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg / ltr / pcs / box"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Purchase Amount (₹)
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                placeholder="5000"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-sm font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Amount Paid (₹)
              </label>
              <input
                type="number"
                min="0"
                max={parsedTotal || undefined}
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="3000"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono text-sm font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Auto-Calculated Remaining Amount */}
          <div className="flex items-center justify-between rounded-lg border border-[#E2D6C3] bg-[#EFE7D8] px-3.5 py-2.5">
            <span className="font-semibold text-[#3B2314]">
              Remaining Amount (Auto-Calculated)
            </span>
            <span
              className={`font-mono text-sm font-bold tabular-nums ${
                remainingAmount > 0 ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {formatINR(remainingAmount)}
            </span>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2.5 text-sm font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {saving
              ? 'Saving...'
              : editingId
              ? 'Update Purchase Record'
              : 'Save Purchase Record'}
          </button>
        </div>
      </form>

      {/* Right: Previous Purchase Records */}
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-lg font-bold text-[#1F140E]">
            Purchase History ({purchases.length})
          </h3>
        </div>

        {loading ? (
          <div className="h-48 animate-pulse rounded-lg bg-[#EFE7D8]" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Item &amp; Qty</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 pr-3 text-right">Paid</th>
                  <th className="py-2 pr-3 text-right">Remaining</th>
                  <th className="py-2 text-right">Actions</th>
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
                      <p className="text-[11px] text-[#6E4B37]">
                        {Number(p.quantity)} {p.unit}
                        {p.description ? ` · ${p.description}` : ''}
                      </p>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums">
                      {formatINR(p.totalAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums">
                      {formatINR(p.paidAmount)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums">
                      <span
                        className={
                          Number(p.remainingAmount) > 0
                            ? 'text-[#C2410C]'
                            : 'text-[#15803D]'
                        }
                      >
                        {formatINR(p.remainingAmount)}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleEdit(p)}
                        className="rounded p-1.5 text-[#3B2314] hover:bg-[#EFE7D8]"
                        title="Edit Purchase"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {isAdmin &&
                        (confirmDeleteId === p.id ? (
                          <span className="ml-1 inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(p.id)}
                              className="rounded bg-[#B91C1C] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#991B1B]"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-[#C7B69D] bg-white px-2 py-1 text-[10px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="ml-1 rounded p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                            title="Delete Purchase (Admin Only)"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
                {purchases.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#6E4B37]">
                      No purchases recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
