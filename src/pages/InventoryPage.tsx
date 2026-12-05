import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  IndianRupee,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatINR, getDateDaysAgoIST, getTodayIST } from '../lib/format.ts';
import type { MenuCategory, Product, Purchase } from '../types.ts';

export function InventoryPage() {
  const { apiFetch, actor, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const canManage =
    isAdmin || actor?.permissions?.canManagePurchases || actor?.permissions?.canManageSettings;

  const [tab, setTab] = useState<'purchases' | 'payables' | 'stock'>(
    canManage ? 'purchases' : 'stock'
  );

  // Product Stock state
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [stockSearch, setStockSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loadingStock, setLoadingStock] = useState(true);
  const [updatingProdId, setUpdatingProdId] = useState<number | null>(null);
  const [editingStockProduct, setEditingStockProduct] = useState<Product | null>(null);
  const [editQty, setEditQty] = useState('0');
  const [editThreshold, setEditThreshold] = useState('5');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editTrack, setEditTrack] = useState(true);

  // Purchases state
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loadingPurchases, setLoadingPurchases] = useState(true);
  const [editingPurchaseId, setEditingPurchaseId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(getTodayIST());
  const [itemName, setItemName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('kg');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [savingPurchase, setSavingPurchase] = useState(false);

  // Payables state
  const [from, setFrom] = useState(getDateDaysAgoIST(30));
  const [to, setTo] = useState(getTodayIST());
  const [includeSettled, setIncludeSettled] = useState(false);
  const [payables, setPayables] = useState<Purchase[]>([]);
  const [payingPurchase, setPayingPurchase] = useState<Purchase | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStock = useCallback(async () => {
    setLoadingStock(true);
    try {
      const res = await apiFetch<{ categories: MenuCategory[]; products: Product[] }>('/api/menu');
      setCategories(Array.isArray(res?.categories) ? res.categories : []);
      setProducts(Array.isArray(res?.products) ? res.products : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load inventory');
    } finally {
      setLoadingStock(false);
    }
  }, [apiFetch]);

  const loadPurchases = useCallback(async () => {
    setLoadingPurchases(true);
    try {
      const rows = await apiFetch<Purchase[]>('/api/purchases');
      setPurchases(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load purchases');
    } finally {
      setLoadingPurchases(false);
    }
  }, [apiFetch]);

  const loadPayables = useCallback(async () => {
    try {
      const res = await apiFetch<{ purchases: Purchase[] }>(
        `/api/outstanding/purchases?from=${from}&to=${to}&includeSettled=${includeSettled}`
      );
      setPayables(Array.isArray(res?.purchases) ? res.purchases : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load payables');
    }
  }, [apiFetch, from, to, includeSettled]);

  useEffect(() => {
    loadStock();
  }, [loadStock, syncVersion.menu]);

  useEffect(() => {
    if (tab === 'purchases') loadPurchases();
    if (tab === 'payables') loadPayables();
  }, [tab, loadPurchases, loadPayables, syncVersion.purchases]);

  const handleAdjustStock = async (prod: Product, delta: number) => {
    setUpdatingProdId(prod.id);
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${prod.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ delta }),
      });
      await loadStock();
    } catch (err: any) {
      setError(err.message || 'Failed to adjust stock');
    } finally {
      setUpdatingProdId(null);
    }
  };

  const handleToggleStockAvail = async (prod: Product) => {
    setUpdatingProdId(prod.id);
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${prod.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ available: !prod.available }),
      });
      await loadStock();
    } catch (err: any) {
      setError(err.message || 'Failed to toggle availability');
    } finally {
      setUpdatingProdId(null);
    }
  };

  const handleSaveCustomStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStockProduct) return;
    setUpdatingProdId(editingStockProduct.id);
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${editingStockProduct.id}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({
          trackInventory: editTrack,
          stockQuantity: Number(editQty || 0),
          lowStockThreshold: Number(editThreshold || 5),
          unit: editUnit.trim() || 'pcs',
        }),
      });
      setEditingStockProduct(null);
      setNotice('Stock updated.');
      await loadStock();
    } catch (err: any) {
      setError(err.message || 'Failed to update stock');
    } finally {
      setUpdatingProdId(null);
    }
  };

  // Purchases CRUD
  const parsedTotal = Math.max(0, Number(totalAmount || 0));
  const parsedPaid = Math.min(parsedTotal, Math.max(0, Number(paidAmount || 0)));
  const remainingAmount = Math.max(0, Math.round((parsedTotal - parsedPaid) * 100) / 100);

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setPurchaseDate(getTodayIST());
    setItemName('');
    setDescription('');
    setQuantity('1');
    setUnit('kg');
    setTotalAmount('');
    setPaidAmount('');
    setPaymentMethod('cash');
    setNotes('');
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingPurchase(true);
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
      if (editingPurchaseId) {
        await apiFetch(`/api/purchases/${editingPurchaseId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setNotice('Purchase updated.');
      } else {
        await apiFetch('/api/purchases', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setNotice('Purchase recorded.');
      }
      resetPurchaseForm();
      await loadPurchases();
    } catch (err: any) {
      setError(err.message || 'Failed to save purchase');
    } finally {
      setSavingPurchase(false);
    }
  };

  const handleDeletePurchase = async (id: number) => {
    try {
      await apiFetch(`/api/purchases/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (editingPurchaseId === id) resetPurchaseForm();
      await loadPurchases();
    } catch (err: any) {
      setError(err.message || 'Failed to delete purchase');
    }
  };

  const handlePayBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPurchase) return;
    setSubmittingPay(true);
    setError(null);
    try {
      await apiFetch(`/api/purchases/${payingPurchase.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmt),
          method: payMethod,
          notes: payNotes,
        }),
      });
      setPayingPurchase(null);
      setNotice('Supplier payment recorded.');
      await loadPayables();
    } catch (err: any) {
      setError(err.message || 'Failed to record payment');
    } finally {
      setSubmittingPay(false);
    }
  };

  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const lowStockCount = products.filter(
    (p) => p.trackInventory && Number(p.stockQuantity ?? 0) <= Number(p.lowStockThreshold ?? 5)
  ).length;
  const filteredStock = products.filter((p) => {
    const isLow =
      p.trackInventory && Number(p.stockQuantity ?? 0) <= Number(p.lowStockThreshold ?? 5);
    if (lowStockOnly && !isLow) return false;
    if (stockSearch.trim()) {
      return p.name.toLowerCase().includes(stockSearch.trim().toLowerCase());
    }
    return true;
  });

  const totalPendingPayables = payables.reduce((s, p) => s + Number(p.remainingAmount), 0);

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setTab('purchases')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === 'purchases'
                    ? 'bg-espresso text-white'
                    : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
                }`}
              >
                Stock Purchases
              </button>
              <button
                type="button"
                onClick={() => setTab('payables')}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === 'payables'
                    ? 'bg-espresso text-white'
                    : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
                }`}
              >
                Supplier Payables
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'stock'
                ? 'bg-espresso text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
            }`}
          >
            Item Stock ({products.length})
          </button>
        </div>

        {lowStockCount > 0 && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            {lowStockCount} {lowStockCount === 1 ? 'item' : 'items'} low on stock
          </div>
        )}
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

      {/* TAB 1: MENU ITEM STOCK */}
      {tab === 'stock' && (
        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Search item stock..."
                className="w-full rounded-md border border-line py-2 pl-8 pr-3 text-xs outline-none focus:border-brand"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
                className="accent-brand"
              />
              Show Low Stock Only ({lowStockCount})
            </label>
          </div>

          {loadingStock ? (
            <div className="h-44 animate-pulse rounded-md bg-surface-alt" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Item</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Tracking</th>
                    <th className="px-3 py-2.5 text-right">Stock Qty</th>
                    <th className="px-3 py-2.5 text-right">Alert At</th>
                    <th className="px-3 py-2.5">POS Status</th>
                    <th className="px-3 py-2.5 text-right">Quick Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredStock.map((p) => {
                    const qty = Number(p.stockQuantity ?? 0);
                    const thresh = Number(p.lowStockThreshold ?? 5);
                    const isLow = p.trackInventory && qty <= thresh;
                    return (
                      <tr key={p.id} className="hover:bg-surface-tint">
                        <td className="px-3 py-2.5 font-semibold text-ink">{p.name}</td>
                        <td className="px-3 py-2.5 text-muted">
                          {(p.categoryId && catMap.get(p.categoryId)) || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-muted">
                          {p.trackInventory ? 'Tracked' : 'Unlimited'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                          {p.trackInventory ? (
                            <span className={isLow ? 'text-red-600' : 'text-ink'}>
                              {qty} {p.unit || 'pcs'}
                            </span>
                          ) : (
                            <span className="text-subtle">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-muted tabular-nums">
                          {p.trackInventory ? `${thresh} ${p.unit || 'pcs'}` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          {canManage ? (
                            <button
                              type="button"
                              disabled={updatingProdId === p.id}
                              onClick={() => void handleToggleStockAvail(p)}
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                p.available
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {p.available ? 'In Stock' : 'Out of Stock'}
                            </button>
                          ) : (
                            <span className={p.available ? 'text-emerald-700' : 'text-red-600'}>
                              {p.available ? 'In Stock' : 'Out of Stock'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {canManage ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={updatingProdId === p.id}
                                onClick={() => void handleAdjustStock(p, -1)}
                                className="rounded border border-line bg-surface p-1 text-ink-soft hover:bg-surface-alt"
                                title="Decrease 1"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={updatingProdId === p.id}
                                onClick={() => void handleAdjustStock(p, 1)}
                                className="rounded border border-line bg-surface p-1 text-ink-soft hover:bg-surface-alt"
                                title="Increase 1"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={updatingProdId === p.id}
                                onClick={() => void handleAdjustStock(p, 5)}
                                className="rounded border border-line bg-surface px-2 py-1 text-[11px] font-semibold text-ink-soft hover:bg-surface-alt"
                              >
                                +5
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStockProduct(p);
                                  setEditTrack(Boolean(p.trackInventory));
                                  setEditQty(String(Number(p.stockQuantity ?? 0)));
                                  setEditThreshold(String(Number(p.lowStockThreshold ?? 5)));
                                  setEditUnit(p.unit || 'pcs');
                                }}
                                className="rounded p-1.5 text-brand hover:bg-brand-soft"
                                title="Set Exact Stock"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-subtle">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STOCK PURCHASES */}
      {tab === 'purchases' && canManage && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSavePurchase}
            className="rounded-lg border border-line bg-surface p-5 lg:col-span-5"
          >
            <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">
                {editingPurchaseId ? 'Edit Purchase Record' : 'Record Stock Purchase'}
              </h3>
              {editingPurchaseId && (
                <button
                  type="button"
                  onClick={resetPurchaseForm}
                  className="rounded p-1 text-muted hover:bg-surface-alt"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Purchase Date</label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Payment Mode</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="credit">Credit / Pay Later</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Item / Ingredient *</label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Arabica Beans, Whole Milk, Cheese"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Supplier / Notes</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional supplier or batch info"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Quantity</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Total Amount (₹) *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Amount Paid (₹)</label>
                  <input
                    type="number"
                    min="0"
                    max={parsedTotal || undefined}
                    step="0.01"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-line bg-surface-tint px-3 py-2">
                <span className="font-semibold text-ink-soft">Remaining Payable</span>
                <span className={`font-mono font-bold tabular-nums ${remainingAmount > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {formatINR(remainingAmount)}
                </span>
              </div>

              <button
                type="submit"
                disabled={savingPurchase}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingPurchase ? 'Saving...' : editingPurchaseId ? 'Update Purchase' : 'Save Purchase'}
              </button>
            </div>
          </form>

          <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-7">
            <h3 className="mb-4 text-sm font-bold text-ink">
              Purchase History ({purchases.length})
            </h3>
            {loadingPurchases ? (
              <div className="h-44 animate-pulse rounded-md bg-surface-alt" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Item</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                      <th className="px-3 py-2.5 text-right">Paid</th>
                      <th className="px-3 py-2.5 text-right">Due</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {purchases.map((p) => (
                      <tr key={p.id} className="hover:bg-surface-tint">
                        <td className="px-3 py-2.5 font-mono text-muted tabular-nums whitespace-nowrap">
                          {formatDateIST(p.purchaseDate)}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-ink">{p.itemName}</p>
                          <p className="text-[11px] text-muted">
                            {Number(p.quantity)} {p.unit}
                            {p.description ? ` · ${p.description}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatINR(p.totalAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatINR(p.paidAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                          <span className={Number(p.remainingAmount) > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                            {formatINR(p.remainingAmount)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPurchaseId(p.id);
                              setPurchaseDate(p.purchaseDate);
                              setItemName(p.itemName);
                              setDescription(p.description || '');
                              setQuantity(String(Number(p.quantity)));
                              setUnit(p.unit || 'pcs');
                              setTotalAmount(String(Number(p.totalAmount)));
                              setPaidAmount(String(Number(p.paidAmount)));
                              setPaymentMethod(p.paymentMethod);
                              setNotes(p.notes || '');
                            }}
                            className="rounded p-1.5 text-ink-soft hover:bg-surface-alt"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin &&
                            (confirmDeleteId === p.id ? (
                              <span className="ml-1 inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePurchase(p.id)}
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
                                onClick={() => setConfirmDeleteId(p.id)}
                                className="ml-1 rounded p-1.5 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SUPPLIER PAYABLES */}
      {tab === 'payables' && canManage && (
        <div className="space-y-4 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h3 className="text-sm font-bold text-ink">Supplier Purchase Payables</h3>
              <p className="text-xs text-muted">
                Total Pending Payables:{' '}
                <span className="font-mono font-bold text-amber-700 tabular-nums">
                  {formatINR(totalPendingPayables)}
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
                Show Paid
              </label>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                  <th className="px-3 py-2.5 text-right">Paid</th>
                  <th className="px-3 py-2.5 text-right">Remaining</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {payables.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-tint">
                    <td className="px-3 py-2.5 font-mono text-muted tabular-nums whitespace-nowrap">
                      {formatDateIST(p.purchaseDate)}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-ink">{p.itemName}</p>
                      {p.description && <p className="text-[11px] text-muted">{p.description}</p>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                      {formatINR(p.totalAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatINR(p.paidAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-700 tabular-nums">
                      {formatINR(p.remainingAmount)}
                    </td>
                    <td className="px-3 py-2.5 capitalize font-semibold">
                      <span
                        className={
                          p.paymentStatus === 'paid'
                            ? 'text-emerald-700'
                            : p.paymentStatus === 'partial'
                            ? 'text-amber-700'
                            : 'text-red-600'
                        }
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {Number(p.remainingAmount) > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingPurchase(p);
                            setPayAmt(Number(p.remainingAmount).toFixed(2));
                            setPayMethod('cash');
                            setPayNotes('');
                          }}
                          className="inline-flex items-center gap-1 rounded bg-brand px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-hover"
                        >
                          <IndianRupee className="h-3 w-3" />
                          Pay Balance
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
                {payables.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-muted">
                      No pending purchase payables in this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Stock Modal */}
      {editingStockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <form
            onSubmit={handleSaveCustomStock}
            className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">
                Stock Settings — {editingStockProduct.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingStockProduct(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-ink-soft">
                <input
                  type="checkbox"
                  checked={editTrack}
                  onChange={(e) => setEditTrack(e.target.checked)}
                  className="accent-brand"
                />
                Track inventory &amp; auto-deduct on billing
              </label>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Quantity</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Alert At</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editThreshold}
                    onChange={(e) => setEditThreshold(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Unit</label>
                  <input
                    type="text"
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStockProduct(null)}
                  className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-brand px-4 py-1.5 font-semibold text-white hover:bg-brand-hover"
                >
                  Save Stock
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Pay Supplier Balance Modal */}
      {payingPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Pay Balance — {payingPurchase.itemName}
                </h3>
                <p className="text-xs text-muted">
                  Remaining:{' '}
                  <strong className="font-mono text-amber-700">
                    {formatINR(payingPurchase.remainingAmount)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingPurchase(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handlePayBalance} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Amount (₹)</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0.01"
                    max={Number(payingPurchase.remainingAmount)}
                    step="0.01"
                    required
                    value={payAmt}
                    onChange={(e) => setPayAmt(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setPayAmt(Number(payingPurchase.remainingAmount).toFixed(2))}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-tint px-3 py-2 font-semibold text-ink-soft hover:bg-surface-alt whitespace-nowrap"
                  >
                    <CheckCircle className="h-3.5 w-3.5" />
                    Full Due
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Payment Mode</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-md border border-line bg-surface px-3 py-2"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingPurchase(null)}
                  className="rounded-md border border-line px-4 py-2 font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-hover"
                >
                  {submittingPay ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
