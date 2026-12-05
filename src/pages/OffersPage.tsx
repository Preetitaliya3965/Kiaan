import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR } from '../lib/format.ts';
import type { Offer } from '../types.ts';

export function OffersPage() {
  const { actor, apiFetch, syncVersion } = useAuth();
  const canManage = actor?.role === 'admin' || actor?.permissions?.canManageSettings;

  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('0');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiFetch<Offer[]>('/api/offers');
      setOffers(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load offers');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadOffers();
  }, [loadOffers, syncVersion.offers]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCode('');
    setDiscountType('percent');
    setDiscountValue('');
    setMinOrderAmount('0');
    setMaxDiscountAmount('0');
    setDescription('');
    setActive(true);
  };

  const handleEdit = (offer: Offer) => {
    setEditingId(offer.id);
    setTitle(offer.title);
    setCode(offer.code);
    setDiscountType(offer.discountType);
    setDiscountValue(String(Number(offer.discountValue)));
    setMinOrderAmount(String(Number(offer.minOrderAmount || 0)));
    setMaxDiscountAmount(String(Number(offer.maxDiscountAmount || 0)));
    setDescription(offer.description || '');
    setActive(offer.active);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        title: title.trim(),
        code: code.trim().toUpperCase(),
        discountType,
        discountValue: Number(discountValue),
        minOrderAmount: Number(minOrderAmount || 0),
        maxDiscountAmount: Number(maxDiscountAmount || 0),
        description: description.trim(),
        active,
      };
      if (editingId) {
        await apiFetch(`/api/offers/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setNotice(`Offer "${body.code}" updated.`);
      } else {
        await apiFetch('/api/offers', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setNotice(`Offer "${body.code}" created.`);
      }
      resetForm();
      await loadOffers();
    } catch (err: any) {
      setError(err.message || 'Failed to save offer');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (offer: Offer) => {
    try {
      await apiFetch(`/api/offers/${offer.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !offer.active }),
      });
      await loadOffers();
    } catch (err: any) {
      setError(err.message || 'Failed to update offer status');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/offers/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      setNotice('Offer deleted.');
      await loadOffers();
    } catch (err: any) {
      setError(err.message || 'Failed to delete offer');
    }
  };

  return (
    <div className="space-y-5">
      {!canManage && (
        <div className="rounded-lg border border-line bg-surface-tint px-4 py-2.5 text-xs font-medium text-ink-soft">
          Read-only view. Active promo offers below are available for one-click selection in POS Billing.
        </div>
      )}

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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {canManage && (
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-line bg-surface p-5 lg:col-span-5"
          >
            <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-brand" />
                <h3 className="text-sm font-bold text-ink">
                  {editingId ? 'Edit Offer / Promo' : 'Create Offer / Discount Rule'}
                </h3>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded p-1 text-subtle hover:bg-surface-alt"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Offer Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Weekend Coffee 10% Off"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Promo Code *</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="KIAAN10"
                    className="w-full rounded-md border border-line px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as 'percent' | 'flat')}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">
                    {discountType === 'percent' ? 'Percent (%)' : 'Flat (₹)'} *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={discountType === 'percent' ? 100 : undefined}
                    step="0.01"
                    required
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Min Bill (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Max Cap (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maxDiscountAmount}
                    onChange={(e) => setMaxDiscountAmount(e.target.value)}
                    placeholder="0 = none"
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Notes / Terms</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional short note for cashiers"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>

              <label className="flex items-center gap-2 font-medium text-ink-soft">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-brand"
                />
                Offer Active on POS Billing Screen
              </label>

              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : editingId ? 'Update Offer' : 'Create Offer'}
              </button>
            </div>
          </form>
        )}

        <div className={`rounded-lg border border-line bg-surface p-5 ${canManage ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          <h3 className="mb-4 text-sm font-bold text-ink">
            Discount &amp; Promo Rules ({offers.length})
          </h3>
          {loading ? (
            <div className="h-44 animate-pulse rounded-md bg-surface-alt" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Code</th>
                    <th className="px-3 py-2.5">Offer</th>
                    <th className="px-3 py-2.5 text-right">Discount</th>
                    <th className="px-3 py-2.5 text-right">Min Order</th>
                    <th className="px-3 py-2.5">Status</th>
                    {canManage && <th className="px-3 py-2.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {offers.map((o) => (
                    <tr key={o.id} className="hover:bg-surface-tint">
                      <td className="px-3 py-2.5 font-mono font-bold text-brand">{o.code}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-ink">{o.title}</p>
                        {o.description && <p className="text-[11px] text-muted">{o.description}</p>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-ink">
                        {o.discountType === 'percent'
                          ? `${Number(o.discountValue)}%`
                          : formatINR(o.discountValue)}
                        {Number(o.maxDiscountAmount) > 0 && o.discountType === 'percent' && (
                          <span className="block text-[10px] font-normal text-subtle">
                            Max {formatINR(o.maxDiscountAmount)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted">
                        {Number(o.minOrderAmount) > 0 ? formatINR(o.minOrderAmount) : 'None'}
                      </td>
                      <td className="px-3 py-2.5">
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => void toggleActive(o)}
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              o.active ? 'bg-emerald-50 text-emerald-700' : 'bg-surface-alt text-muted'
                            }`}
                          >
                            {o.active ? 'Active' : 'Paused'}
                          </button>
                        ) : (
                          <span className={o.active ? 'text-emerald-700 font-semibold' : 'text-muted'}>
                            {o.active ? 'Active' : 'Paused'}
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEdit(o)}
                            className="rounded p-1.5 text-ink-soft hover:bg-surface-alt"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {confirmDeleteId === o.id ? (
                            <span className="ml-1 inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(o.id)}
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
                              onClick={() => setConfirmDeleteId(o.id)}
                              className="ml-1 rounded p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {offers.length === 0 && (
                    <tr>
                      <td colSpan={canManage ? 6 : 5} className="py-10 text-center text-muted">
                        No promo offers configured yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
