import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR } from '../lib/format.ts';
import type { MenuCategory, Product, ProductAddon, ProductVariant } from '../types.ts';

function resizeImageToDataUri(file: File, maxDim = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Please select a PNG, JPG, WebP, or GIF image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function MenuPage() {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const canEditMenu = actor?.role === 'admin' || actor?.permissions?.canManageSettings;

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [activeCatFilter, setActiveCatFilter] = useState<number | 'all'>('all');

  // Category editor modal / inline
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [showCatManager, setShowCatManager] = useState(false);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodShortCode, setProdShortCode] = useState('');
  const [prodIsFavorite, setProdIsFavorite] = useState(false);
  const [prodCategoryId, setProdCategoryId] = useState<string>('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodTaxRate, setProdTaxRate] = useState(String(settings?.defaultTaxRate || '5'));
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodIsVeg, setProdIsVeg] = useState(true);
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodVariants, setProdVariants] = useState<ProductVariant[]>([]);
  const [prodAddons, setProdAddons] = useState<ProductAddon[]>([]);
  const [prodTrackInventory, setProdTrackInventory] = useState(false);
  const [prodStockQty, setProdStockQty] = useState('0');
  const [prodLowStock, setProdLowStock] = useState('5');
  const [prodUnit, setProdUnit] = useState('pcs');
  const [savingProd, setSavingProd] = useState(false);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<number | null>(null);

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
    try {
      await apiFetch(`/api/menu/categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editingCatName.trim(), sortOrder: cat.sortOrder, active: cat.active }),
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
    try {
      await apiFetch(`/api/menu/categories/${id}`, { method: 'DELETE' });
      if (activeCatFilter === id) setActiveCatFilter('all');
      setNotice('Category deleted.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to delete category');
    }
  };

  const handleReorderCategory = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setCategories(reordered);
    setError(null);
    try {
      await apiFetch('/api/menu/categories/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
      });
      setNotice('Category order updated.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to reorder categories');
      await loadMenu();
    }
  };

  const openAddProductModal = () => {
    setEditingProdId(null);
    setProdName('');
    setProdShortCode('');
    setProdIsFavorite(false);
    setProdCategoryId(activeCatFilter !== 'all' ? String(activeCatFilter) : '');
    setProdPrice('');
    setProdTaxRate(String(settings?.defaultTaxRate || '5'));
    setProdDesc('');
    setProdImageUrl('');
    setProdIsVeg(true);
    setProdAvailable(true);
    setProdVariants([]);
    setProdAddons([]);
    setProdTrackInventory(false);
    setProdStockQty('0');
    setProdLowStock('5');
    setProdUnit('pcs');
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProdId(p.id);
    setProdName(p.name);
    setProdShortCode(p.shortCode || '');
    setProdIsFavorite(Boolean(p.isFavorite));
    setProdCategoryId(p.categoryId ? String(p.categoryId) : '');
    setProdPrice(String(Number(p.price)));
    setProdTaxRate(String(Number(p.taxRate)));
    setProdDesc(p.description || '');
    setProdImageUrl(p.imageUrl || '');
    setProdIsVeg(p.isVeg);
    setProdAvailable(p.available);
    setProdVariants(Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : []);
    setProdAddons(Array.isArray(p.addons) ? p.addons.map((a) => ({ ...a })) : []);
    setProdTrackInventory(Boolean(p.trackInventory));
    setProdStockQty(String(Number(p.stockQuantity ?? 0)));
    setProdLowStock(String(Number(p.lowStockThreshold ?? 5)));
    setProdUnit(p.unit || 'pcs');
    setProductModalOpen(true);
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
        shortCode: prodShortCode.trim().toUpperCase(),
        isFavorite: prodIsFavorite,
        categoryId: prodCategoryId ? Number(prodCategoryId) : null,
        price: Number(prodPrice),
        taxRate: Number(prodTaxRate || 5),
        description: prodDesc.trim(),
        imageUrl: prodImageUrl.trim(),
        isVeg: prodIsVeg,
        available: prodAvailable,
        variants: prodVariants.filter((v) => v.name.trim() && Number(v.price) >= 0),
        addons: prodAddons.filter((a) => a.name.trim() && Number(a.price) >= 0),
        trackInventory: prodTrackInventory,
        stockQuantity: Number(prodStockQty || 0),
        lowStockThreshold: Number(prodLowStock || 5),
        unit: prodUnit.trim() || 'pcs',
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
      setProductModalOpen(false);
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to save menu item');
    } finally {
      setSavingProd(false);
    }
  };

  const handleToggleFavorite = async (p: Product) => {
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${p.id}/favorite`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !p.isFavorite }),
      });
      setProducts((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, isFavorite: !p.isFavorite } : item))
      );
    } catch (err: any) {
      setError(err.message || 'Failed to update favorite');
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
      setError(err.message || 'Failed to update availability');
    }
  };

  const handleDeleteProduct = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/menu/products/${id}`, { method: 'DELETE' });
      setConfirmDeleteProdId(null);
      setNotice('Menu item deleted.');
      await loadMenu();
    } catch (err: any) {
      setError(err.message || 'Failed to delete menu item');
    }
  };

  const catNameMap = new Map(categories.map((c) => [c.id, c.name]));
  const filteredProducts = products.filter((p) => {
    if (activeCatFilter !== 'all' && p.categoryId !== activeCatFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.shortCode || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.categoryId ? (catNameMap.get(p.categoryId) || '').toLowerCase().includes(q) : false)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {!canEditMenu && (
        <div className="rounded-lg border border-line bg-surface-tint px-4 py-2.5 text-xs font-medium text-muted">
          Read-only view. Contact Admin to add, edit, or price menu items.
        </div>
      )}

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu item or category..."
            className="w-full rounded-md border border-line py-2 pl-8 pr-3 text-xs outline-none focus:border-brand"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditMenu && (
            <>
              <button
                type="button"
                onClick={() => setShowCatManager((v) => !v)}
                className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
              >
                {showCatManager ? 'Hide Categories' : `Categories (${categories.length})`}
              </button>
              <button
                type="button"
                onClick={openAddProductModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void loadMenu()}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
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

      {/* Collapsible Category Manager */}
      {canEditMenu && showCatManager && (
        <div className="rounded-lg border border-line bg-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <h3 className="text-sm font-bold text-ink">Manage Categories</h3>
            <form onSubmit={handleAddCategory} className="flex gap-2 text-xs">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="New category name..."
                className="rounded-md border border-line px-3 py-1.5 outline-none focus:border-brand"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-espresso px-3 py-1.5 font-semibold text-white hover:bg-brand"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c, idx) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-tint px-3 py-2 text-xs"
              >
                {editingCatId === c.id ? (
                  <div className="flex flex-1 items-center gap-1">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="w-full rounded border border-line-strong bg-surface px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveCategoryRename(c)}
                      className="rounded bg-emerald-600 p-1 text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="rounded border border-line bg-surface p-1 text-muted"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono text-[10px] text-subtle tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="truncate font-semibold text-ink">{c.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void handleReorderCategory(idx, -1)}
                        className="rounded p-1 text-muted hover:bg-surface disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categories.length - 1}
                        onClick={() => void handleReorderCategory(idx, 1)}
                        className="rounded p-1 text-muted hover:bg-surface disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(c.id);
                          setEditingCatName(c.name);
                        }}
                        className="rounded p-1 text-ink-soft hover:bg-surface"
                        title="Rename Category"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCategory(c.id)}
                        className="rounded p-1 text-red-600 hover:bg-red-50"
                        title="Delete Category"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Category Filter Bar + Products Table */}
      <div className="rounded-lg border border-line bg-surface p-5">
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCatFilter('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeCatFilter === 'all'
                ? 'bg-espresso text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
            }`}
          >
            All ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCatFilter(c.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeCatFilter === c.id
                  ? 'bg-espresso text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="h-48 animate-pulse rounded-md bg-surface-alt" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Fav</th>
                  <th className="px-3 py-2.5">Product</th>
                  <th className="px-3 py-2.5">SKU / Code</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Variants / Add-ons</th>
                  <th className="px-3 py-2.5 text-right">Price</th>
                  <th className="px-3 py-2.5 text-right">GST</th>
                  <th className="px-3 py-2.5">Availability</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {filteredProducts.map((p) => {
                  const variants = Array.isArray(p.variants) ? p.variants : [];
                  const addons = Array.isArray(p.addons) ? p.addons : [];
                  return (
                    <tr key={p.id} className="hover:bg-surface-tint">
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleFavorite(p)}
                          className={`rounded p-1 transition-colors ${
                            p.isFavorite
                              ? 'text-amber-500 hover:bg-amber-50'
                              : 'text-line-strong hover:bg-surface-alt hover:text-amber-400'
                          }`}
                          title={p.isFavorite ? 'Remove from Favorites' : 'Mark as Favorite'}
                        >
                          <Star className={`h-3.5 w-3.5 ${p.isFavorite ? 'fill-amber-400' : ''}`} />
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="h-9 w-9 shrink-0 rounded-md border border-line object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface-tint text-[11px] font-bold text-subtle">
                              {p.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-block h-2.5 w-2.5 shrink-0 rounded-xs border ${
                                  p.isVeg ? 'border-emerald-600 bg-emerald-600' : 'border-red-600 bg-red-600'
                                }`}
                                title={p.isVeg ? 'Veg' : 'Non-Veg'}
                              />
                              <span className="font-semibold text-ink">{p.name}</span>
                            </div>
                            {p.description && (
                              <p className="text-[11px] text-muted">{p.description}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted">
                        {p.shortCode || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-muted">
                        {(p.categoryId && catNameMap.get(p.categoryId)) || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-muted">
                        {variants.length > 0 || addons.length > 0 ? (
                          <span>
                            {variants.length > 0 ? `${variants.length} variants` : ''}
                            {variants.length > 0 && addons.length > 0 ? ' · ' : ''}
                            {addons.length > 0 ? `${addons.length} add-ons` : ''}
                          </span>
                        ) : (
                          'Standard'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-ink tabular-nums">
                        {formatINR(p.price)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-muted tabular-nums">
                        {Number(p.taxRate)}%
                      </td>
                      <td className="px-3 py-2.5">
                        {canEditMenu ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleAvailable(p)}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                              p.available
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-red-50 text-red-700 hover:bg-red-100'
                            }`}
                          >
                            {p.available ? (
                              <>
                                <Eye className="h-3 w-3" /> Active
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" /> Hidden
                              </>
                            )}
                          </button>
                        ) : (
                          <span className={p.available ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                            {p.available ? 'Active' : 'Hidden'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {canEditMenu ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditProductModal(p)}
                              className="rounded p-1.5 text-ink-soft hover:bg-surface-alt"
                              title="Edit Product"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {confirmDeleteProdId === p.id ? (
                              <span className="ml-1 inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteProduct(p.id)}
                                  className="rounded bg-red-600 px-2 py-1 text-[10px] font-semibold text-white"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProdId(null)}
                                  className="rounded border border-line px-1.5 py-1 text-[10px]"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProdId(p.id)}
                                className="ml-1 rounded p-1.5 text-red-600 hover:bg-red-50"
                                title="Delete Product"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="text-[11px] text-subtle">Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-muted">
                      No menu items match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h3 className="text-base font-bold text-ink">
                {editingProdId ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="e.g. Classic Cappuccino"
                    className="w-full rounded-md border border-line px-3 py-2 outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Category</label>
                  <select
                    value={prodCategoryId}
                    onChange={(e) => setProdCategoryId(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Base Price (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Short Code / SKU</label>
                  <input
                    type="text"
                    value={prodShortCode}
                    onChange={(e) => setProdShortCode(e.target.value)}
                    placeholder="e.g. CAP01"
                    className="w-full rounded-md border border-line px-3 py-2 font-mono uppercase outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">GST Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={prodTaxRate}
                    onChange={(e) => setProdTaxRate(e.target.value)}
                    className="w-full rounded-md border border-line px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-ink-soft">Description</label>
                  <input
                    type="text"
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    placeholder="Short description shown under item"
                    className="w-full rounded-md border border-line px-3 py-2"
                  />
                </div>
              </div>

              {/* Image Upload or URL */}
              <div className="rounded-md border border-line bg-surface-tint p-3">
                <label className="mb-2 block font-semibold text-ink-soft">Product Image (Optional)</label>
                <div className="flex flex-wrap items-center gap-3">
                  {prodImageUrl ? (
                    <img
                      src={prodImageUrl}
                      alt="Preview"
                      className="h-14 w-14 rounded-md border border-line bg-surface object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-md border border-dashed border-line-strong bg-surface text-subtle">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                  )}
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 font-semibold text-ink-soft hover:bg-surface-alt">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Upload Image
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const uri = await resizeImageToDataUri(file);
                              setProdImageUrl(uri);
                            } catch (err: any) {
                              setError(err.message || 'Image upload failed');
                            } finally {
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                      {prodImageUrl && (
                        <button
                          type="button"
                          onClick={() => setProdImageUrl('')}
                          className="text-[11px] font-medium text-red-600 hover:underline"
                        >
                          Remove image
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={prodImageUrl.startsWith('data:') ? '' : prodImageUrl}
                      onChange={(e) => setProdImageUrl(e.target.value)}
                      placeholder="Or paste HTTPS image URL..."
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Variants Builder */}
              <div className="rounded-md border border-line p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-ink-soft">Variants (e.g. Regular, Large)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setProdVariants((prev) => [...prev, { name: '', price: Number(prodPrice || 0) }])
                    }
                    className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-[11px] font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    <Plus className="h-3 w-3" /> Add Variant
                  </button>
                </div>
                {prodVariants.map((v, idx) => (
                  <div key={idx} className="mb-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={v.name}
                      onChange={(e) =>
                        setProdVariants((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Variant name (e.g. Large)"
                      className="flex-1 rounded border border-line px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={v.price}
                      onChange={(e) =>
                        setProdVariants((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, price: Number(e.target.value) } : item))
                        )
                      }
                      placeholder="Price ₹"
                      className="w-28 rounded border border-line px-2.5 py-1.5 font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setProdVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-red-600 hover:bg-red-50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add-ons Builder */}
              <div className="rounded-md border border-line p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-ink-soft">Add-ons (e.g. Extra Cheese, Oat Milk)</span>
                  <button
                    type="button"
                    onClick={() => setProdAddons((prev) => [...prev, { name: '', price: 30 }])}
                    className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-[11px] font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    <Plus className="h-3 w-3" /> Add Add-on
                  </button>
                </div>
                {prodAddons.map((a, idx) => (
                  <div key={idx} className="mb-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={a.name}
                      onChange={(e) =>
                        setProdAddons((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Add-on name"
                      className="flex-1 rounded border border-line px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={a.price}
                      onChange={(e) =>
                        setProdAddons((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, price: Number(e.target.value) } : item))
                        )
                      }
                      placeholder="+ ₹"
                      className="w-28 rounded border border-line px-2.5 py-1.5 font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setProdAddons((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-red-600 hover:bg-red-50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Veg / Available / Favorite / Inventory */}
              <div className="flex flex-wrap items-center gap-5">
                <label className="flex items-center gap-2 font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={prodIsVeg}
                    onChange={(e) => setProdIsVeg(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Vegetarian Item
                </label>
                <label className="flex items-center gap-2 font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={prodIsFavorite}
                    onChange={(e) => setProdIsFavorite(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Show in Favorites
                </label>
                <label className="flex items-center gap-2 font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={prodAvailable}
                    onChange={(e) => setProdAvailable(e.target.checked)}
                    className="accent-brand"
                  />
                  Available on POS
                </label>
                <label className="flex items-center gap-2 font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={prodTrackInventory}
                    onChange={(e) => setProdTrackInventory(e.target.checked)}
                    className="accent-brand"
                  />
                  Track Stock Quantity
                </label>
              </div>

              {prodTrackInventory && (
                <div className="grid grid-cols-3 gap-3 rounded-md border border-line bg-surface-tint p-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-ink-soft">
                      Current Stock
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={prodStockQty}
                      onChange={(e) => setProdStockQty(e.target.value)}
                      className="w-full rounded border border-line bg-surface px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-ink-soft">
                      Low Stock Alert At
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={prodLowStock}
                      onChange={(e) => setProdLowStock(e.target.value)}
                      className="w-full rounded border border-line bg-surface px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-ink-soft">Unit</label>
                    <input
                      type="text"
                      value={prodUnit}
                      onChange={(e) => setProdUnit(e.target.value)}
                      placeholder="pcs / cup / box"
                      className="w-full rounded border border-line bg-surface px-2.5 py-1.5"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-line bg-surface-tint px-5 py-3.5">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-md border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-alt"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProd}
                className="rounded-md bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {savingProd ? 'Saving...' : editingProdId ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
