import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, RefreshCw, Search, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR } from '../lib/format.ts';
import type { MenuCategory, Product } from '../types.ts';

export function MenuPage() {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const canEditMenu = actor?.role === 'admin' || actor?.permissions?.canManageSettings;

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Category state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Product form state
  const [editingProdId, setEditingProdId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState<string>('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodTaxRate, setProdTaxRate] = useState(String(settings?.defaultTaxRate || '5'));
  const [prodDesc, setProdDesc] = useState('');
  const [prodIsVeg, setProdIsVeg] = useState(true);
  const [prodAvailable, setProdAvailable] = useState(true);
  const [savingProd, setSavingProd] = useState(false);

  // Filter / search
  const [search, setSearch] = useState('');
  const [activeCatFilter, setActiveCatFilter] = useState<number | 'all'>('all');

  const loadMenu = useCallback(async () => {
    setLoading(true);
    try {
      const menu = await apiFetch<{ categories: MenuCategory[]; products: Product[] }>('/api/menu');
      setCategories(Array.isArray(menu?.categories) ? menu.categories : []);
      setProducts(Array.isArray(menu?.products) ? menu.products : []);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load menu');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu, syncVersion.menu]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName.trim(), sortOrder: categories.length + 1 }),
      });
      setNewCategoryName('');
      setNotice('Category added.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to add category');
    }
  };

  const handleSaveCategoryRename = async (cat: MenuCategory) => {
    if (!editingCatName.trim()) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/menu/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingCatName.trim(),
          sortOrder: cat.sortOrder,
          active: cat.active,
        }),
      });
      setEditingCatId(null);
      setEditingCatName('');
      setNotice('Category updated.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to update category');
    }
  };

  const handleDeleteCategory = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/menu/categories/${id}`, { method: 'DELETE' });
      if (activeCatFilter === id) setActiveCatFilter('all');
      setNotice('Category removed.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to delete category');
    }
  };

  const resetProductForm = () => {
    setEditingProdId(null);
    setProdName('');
    setProdCategoryId('');
    setProdPrice('');
    setProdTaxRate(String(settings?.defaultTaxRate || '5'));
    setProdDesc('');
    setProdIsVeg(true);
    setProdAvailable(true);
  };

  const handleEditProduct = (p: Product) => {
    setEditingProdId(p.id);
    setProdName(p.name);
    setProdCategoryId(p.categoryId ? String(p.categoryId) : '');
    setProdPrice(String(Number(p.price)));
    setProdTaxRate(String(Number(p.taxRate)));
    setProdDesc(p.description || '');
    setProdIsVeg(p.isVeg);
    setProdAvailable(p.available);
    setNotice(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodName.trim() || Number(prodPrice) < 0) return;
    setSavingProd(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        name: prodName.trim(),
        categoryId: prodCategoryId ? Number(prodCategoryId) : null,
        price: Number(prodPrice),
        taxRate: Number(prodTaxRate || 5),
        description: prodDesc.trim(),
        isVeg: prodIsVeg,
        available: prodAvailable,
      };
      if (editingProdId) {
        await apiFetch(`/api/menu/products/${editingProdId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setNotice(`Updated "${body.name}".`);
      } else {
        await apiFetch('/api/menu/products', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setNotice(`Added "${body.name}" to menu.`);
      }
      resetProductForm();
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to save menu item');
    } finally {
      setSavingProd(false);
    }
  };

  const handleToggleAvailable = async (p: Product) => {
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          categoryId: p.categoryId,
          name: p.name,
          description: p.description || '',
          price: Number(p.price),
          taxRate: Number(p.taxRate),
          isVeg: p.isVeg,
          available: !p.available,
        }),
      });
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to update item availability');
    }
  };

  const handleDeleteProduct = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/menu/products/${id}`, { method: 'DELETE' });
      if (editingProdId === id) resetProductForm();
      setNotice('Menu item deleted.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to delete menu item');
    }
  };

  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const availableCount = products.filter((p) => p.available).length;
  const hiddenCount = products.length - availableCount;

  const filteredProducts = products.filter((p) => {
    if (activeCatFilter !== 'all' && p.categoryId !== activeCatFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.categoryId ? (catNameMap.get(p.categoryId) || '').toLowerCase().includes(q) : false)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {!canEditMenu && (
        <div className="rounded-lg border border-[#D4C4AC] bg-[#EFE7D8]/70 px-4 py-2.5 text-xs font-medium text-[#5C4435]">
          Viewing cafe menu in read-only mode. Contact Admin to edit categories, prices, or items.
        </div>
      )}

      {/* Header & Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
          <p className="text-xs font-medium text-[#6E4B37]">Categories</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1F140E] tabular-nums">
            {categories.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
          <p className="text-xs font-medium text-[#6E4B37]">Total Items</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1F140E] tabular-nums">
            {products.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#15803D]/30 bg-[#ECFDF3] p-4">
          <p className="text-xs font-semibold text-[#15803D]">Available on POS</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            {availableCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#C2410C]/30 bg-[#FFF7ED] p-4">
          <p className="text-xs font-semibold text-[#C2410C]">Hidden Items</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#C2410C] tabular-nums">
            {hiddenCount}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadMenu()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C]/30 bg-white px-3 py-1 font-semibold text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-[#15803D]/30 bg-[#ECFDF3] px-4 py-2.5 text-xs font-medium text-[#15803D]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Categories & Add/Edit Item */}
        {canEditMenu && (
        <div className="space-y-5 lg:col-span-5">
          {/* Categories */}
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
            <h3 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
              Menu Categories
            </h3>
            <form onSubmit={handleAddCategory} className="mb-3 flex gap-2 text-xs">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="New category name..."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 outline-none focus:border-[#3B2314]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] px-3.5 py-2 font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
            <div className="divide-y divide-[#EFE7D8] text-xs">
              {categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 py-2">
                  {editingCatId === c.id ? (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="w-full rounded border border-[#D4C4AC] bg-white px-2.5 py-1 text-xs outline-none focus:border-[#3B2314]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCategoryRename(c)}
                        className="rounded bg-[#15803D] p-1.5 text-white hover:bg-[#166534]"
                        title="Save category name"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(null);
                          setEditingCatName('');
                        }}
                        className="rounded border border-[#C7B69D] bg-white p-1.5 text-[#5C4435] hover:bg-[#EFE7D8]"
                        title="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="font-medium text-[#1F140E]">{c.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(c.id);
                            setEditingCatName(c.name);
                          }}
                          className="rounded p-1 text-[#3B2314] hover:bg-[#EFE7D8]"
                          title="Edit category"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(c.id)}
                          className="rounded p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                          title="Delete category"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {categories.length === 0 && (
                <p className="py-4 text-center text-[#6E4B37]">No categories yet.</p>
              )}
            </div>
          </div>

          {/* Add/Edit Product */}
          <form
            onSubmit={handleSaveProduct}
            className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#1F140E]">
                <UtensilsCrossed className="h-4 w-4 text-[#6E4B37]" />
                {editingProdId ? 'Edit Menu Item' : 'Add Menu Item'}
              </h3>
              {editingProdId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="rounded p-1 text-[#5C4435] hover:bg-[#EFE7D8]"
                  title="Cancel editing"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Item Name *</label>
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="e.g. Classic Cappuccino"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 outline-none focus:border-[#3B2314]"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Category</label>
                <select
                  value={prodCategoryId}
                  onChange={(e) => setProdCategoryId(e.target.value)}
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 outline-none focus:border-[#3B2314]"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-[#3B2314]">Price (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="180"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono outline-none focus:border-[#3B2314]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#3B2314]">GST (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={prodTaxRate}
                    onChange={(e) => setProdTaxRate(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono outline-none focus:border-[#3B2314]"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Description</label>
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 outline-none focus:border-[#3B2314]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 font-medium text-[#3B2314]">
                  <input
                    type="checkbox"
                    checked={prodIsVeg}
                    onChange={(e) => setProdIsVeg(e.target.checked)}
                    className="accent-[#15803D]"
                  />
                  Vegetarian Item
                </label>
                <label className="flex items-center gap-2 font-medium text-[#3B2314]">
                  <input
                    type="checkbox"
                    checked={prodAvailable}
                    onChange={(e) => setProdAvailable(e.target.checked)}
                    className="accent-[#3B2314]"
                  />
                  Available on POS &amp; Tables
                </label>
              </div>
              <div className="flex gap-2 pt-1">
                {editingProdId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="rounded-lg border border-[#C7B69D] bg-white px-4 py-2.5 font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingProd}
                  className="flex-1 rounded-lg bg-[#3B2314] px-4 py-2.5 font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] disabled:opacity-50"
                >
                  {savingProd
                    ? 'Saving...'
                    : editingProdId
                    ? 'Update Menu Item'
                    : 'Add Menu Item'}
                </button>
              </div>
            </div>
          </form>
        </div>
        )}

        {/* Right: Menu Items List */}
        <div
          className={`rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 ${
            canEditMenu ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-serif text-base font-bold text-[#1F140E]">
              Menu Items ({filteredProducts.length})
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8A6A56]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item or category..."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-[#3B2314]"
              />
            </div>
          </div>

          <div className="mb-4 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCatFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                activeCatFilter === 'all'
                  ? 'bg-[#3B2314] text-[#FCF9F2]'
                  : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
              }`}
            >
              All ({products.length})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveCatFilter(c.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  activeCatFilter === c.id
                    ? 'bg-[#3B2314] text-[#FCF9F2]'
                    : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="py-12 text-center text-xs text-[#6E4B37]">Loading menu...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3 text-right">Price</th>
                    <th className="py-2 pr-3 text-right">Tax</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7D8]">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#EFE7D8]/40">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-xs border ${
                              p.isVeg
                                ? 'border-[#15803D] bg-[#15803D]'
                                : 'border-[#B91C1C] bg-[#B91C1C]'
                            }`}
                            title={p.isVeg ? 'Veg' : 'Non-Veg'}
                          />
                          <p className="font-semibold text-[#1F140E]">{p.name}</p>
                        </div>
                        {p.description && (
                          <p className="pl-4 text-[11px] text-[#6E4B37]">{p.description}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[#5C4435]">
                        {(p.categoryId && catNameMap.get(p.categoryId)) || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                        {formatINR(p.price)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {Number(p.taxRate)}%
                      </td>
                      <td className="py-2.5 pr-3">
                        {canEditMenu ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleAvailable(p)}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                              p.available
                                ? 'bg-[#ECFDF3] text-[#15803D] hover:bg-[#DCFCE7]'
                                : 'bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]'
                            }`}
                            title="Click to toggle availability"
                          >
                            {p.available ? (
                              <>
                                <Eye className="h-3 w-3" /> Available
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" /> Hidden
                              </>
                            )}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                              p.available
                                ? 'bg-[#ECFDF3] text-[#15803D]'
                                : 'bg-[#FEF2F2] text-[#B91C1C]'
                            }`}
                          >
                            {p.available ? 'Available' : 'Hidden'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {canEditMenu ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleEditProduct(p)}
                              className="rounded p-1.5 text-[#3B2314] hover:bg-[#EFE7D8]"
                              title="Edit item"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p.id)}
                              className="ml-1 rounded p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                              title="Delete item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-[#8A6A56]">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredProducts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#6E4B37]">
                        No menu items match your filter.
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
