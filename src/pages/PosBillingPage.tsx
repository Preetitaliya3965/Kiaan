import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat,
  CreditCard,
  MessageSquare,
  Minus,
  PauseCircle,
  Percent,
  Plus,
  Printer,
  Save,
  Search,
  Smartphone,
  Star,
  Tag,
  Trash2,
  User,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { KotReceiptModal } from '../components/BillReceiptModal.tsx';
import { formatINR, formatTimeIST } from '../lib/format.ts';
import { clearOrderBillingMeta, parseItemNotesAndDiscount } from '../lib/orderMeta.ts';
import type {
  ActiveOrder,
  Bill,
  CafeTable,
  Customer,
  MenuCategory,
  Offer,
  Product,
  ProductAddon,
  ProductVariant,
} from '../types.ts';

interface CartLine {
  key: string;
  productId: number | null;
  productName: string;
  variantName: string;
  addonsJson: ProductAddon[];
  unitPrice: number;
  quantity: number;
  taxRate: number;
  itemDiscount: number;
  notes: string;
}

export interface TablesRedirectPayload {
  notice?: string;
  billReceipt?: { bill: Bill; autoPrint: boolean };
  kotReceipt?: { order: ActiveOrder; autoPrint: boolean };
}

interface PosBillingPageProps {
  preloadedTable: CafeTable | null;
  preloadedOrder?: ActiveOrder | null;
  onClearPreloadedTable: () => void;
  onClearPreloadedOrder?: () => void;
  onGoToTables: (payload?: TablesRedirectPayload) => void;
}

export function PosBillingPage({
  preloadedTable,
  preloadedOrder = null,
  onClearPreloadedTable,
  onClearPreloadedOrder,
  onGoToTables,
}: PosBillingPageProps) {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const perms = actor?.permissions;
  const canDiscount = isAdmin || Boolean(perms?.canDiscount);
  const canOpenItem = isAdmin || Boolean(perms?.canDiscount || perms?.canManageSettings);

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [heldOrders, setHeldOrders] = useState<ActiveOrder[]>([]);
  const [loading, setLoading] = useState(true);

  // Left pane category state
  const [catSearch, setCatSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'favorites' | 'all' | number>('all');

  // Centre pane product search & filters
  const [itemSearch, setItemSearch] = useState('');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'nonveg'>('all');

  // Variant / Add-on picker modal
  const [pickerProduct, setPickerProduct] = useState<Product | null>(null);
  const [pickerVariant, setPickerVariant] = useState<ProductVariant | null>(null);
  const [pickerAddons, setPickerAddons] = useState<ProductAddon[]>([]);

  // Open Item modal
  const [openItemModal, setOpenItemModal] = useState(false);
  const [openItemName, setOpenItemName] = useState('');
  const [openItemPrice, setOpenItemPrice] = useState('');
  const [openItemQty, setOpenItemQty] = useState('1');
  const [openItemTax, setOpenItemTax] = useState(String(settings?.defaultTaxRate ?? '5'));
  const [openItemNote, setOpenItemNote] = useState('');

  // Hold Orders drawer modal
  const [showHeldModal, setShowHeldModal] = useState(false);

  // Right pane: Current Order state
  const [orderMode, setOrderMode] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<number | ''>('');
  const [loadedOrderId, setLoadedOrderId] = useState<number | null>(null);
  const [loadedOrderNum, setLoadedOrderNum] = useState<string | null>(null);
  const [loadedOrderStatus, setLoadedOrderStatus] = useState<string | null>(null);
  const [resumedHeldOrderId, setResumedHeldOrderId] = useState<number | null>(null);
  const [loadingTableOrder, setLoadingTableOrder] = useState(false);
  const tableSwitchSeqRef = useRef(0);
  const dirtyDuringSwitchRef = useRef(false);
  const submitLockRef = useRef(false);
  const lastAutofilledPhoneRef = useRef('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [selectedOfferId, setSelectedOfferId] = useState<number | ''>('');
  const [manualDiscount, setManualDiscount] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'split' | 'credit'>('cash');
  const [cashAmount, setCashAmount] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [cardAmount, setCardAmount] = useState('');

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [kotOrder, setKotOrder] = useState<ActiveOrder | null>(null);

  const loadPosData = useCallback(async () => {
    try {
      const [menuRes, tablesRes, custRes, offersRes, ordersRes] = await Promise.all([
        apiFetch<{ categories: MenuCategory[]; products: Product[] }>('/api/menu'),
        apiFetch<CafeTable[]>('/api/tables'),
        apiFetch<{ customers: Customer[] }>('/api/loyalty/customers').catch(() => ({ customers: [] })),
        apiFetch<Offer[]>('/api/offers').catch(() => []),
        apiFetch<ActiveOrder[]>('/api/orders?limit=80').catch(() => []),
      ]);
      setCategories((menuRes.categories || []).filter((c) => c.active !== false));
      setProducts(menuRes.products || []);
      setTables(tablesRes || []);
      setCustomers(custRes.customers || []);
      setOffers((offersRes || []).filter((o) => o.active));
      setHeldOrders((ordersRes || []).filter((o) => o.status === 'hold'));
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err.message || 'Failed to load POS data' });
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadPosData();
  }, [
    loadPosData,
    syncVersion.menu,
    syncVersion.tables,
    syncVersion.orders,
    syncVersion.loyalty,
    syncVersion.offers,
  ]);

  const resetBillingFields = useCallback(() => {
    lastAutofilledPhoneRef.current = '';
    setLoadedOrderId(null);
    setLoadedOrderNum(null);
    setLoadedOrderStatus(null);
    setResumedHeldOrderId(null);
    setCart([]);
    setExpandedRowKey(null);
    setCustomerName('');
    setCustomerPhone('');
    setSelectedCustomerId(null);
    setSelectedOfferId('');
    setManualDiscount('');
    setAdditionalCharges('');
    setOrderNotes('');
    setPaymentMethod('cash');
    setCashAmount('');
    setUpiAmount('');
    setCardAmount('');
    setShowPaymentModal(false);
    setPaymentError(null);
    setStatusBanner(null);
  }, []);

  const hydrateOrderToForm = useCallback((order: ActiveOrder) => {
    lastAutofilledPhoneRef.current = (order.customerPhone || '').trim();
    setExpandedRowKey(null);
    setPaymentMethod(order.paymentMethod || 'cash');
    setCashAmount('');
    setUpiAmount('');
    setCardAmount('');
    setShowPaymentModal(false);
    setPaymentError(null);
    setSelectedCustomerId(order.customerId ?? null);
    setLoadedOrderId(order.id);
    setLoadedOrderNum(order.orderNumber);
    setLoadedOrderStatus(order.status || 'occupied');
    setResumedHeldOrderId(order.status === 'hold' ? order.id : null);
    setCart(
      order.items.map((it, idx) => {
        const parsed = parseItemNotesAndDiscount(it.notes);
        const explicitDisc = Number(it.discountAmount || 0);
        const itemDiscount = explicitDisc > 0 ? explicitDisc : parsed.itemDiscount;
        const addonsJson = Array.isArray(it.addonsJson) ? it.addonsJson : [];
        return {
          key: `${it.productId ?? 'custom'}-${it.productName}-${it.id ?? idx}`,
          productId: it.productId,
          productName: it.productName,
          variantName: it.variantName || '',
          addonsJson,
          unitPrice: Number(it.unitPrice),
          quantity: it.quantity,
          taxRate: Number(it.taxRate),
          itemDiscount,
          notes: explicitDisc > 0 ? (it.notes || '') : parsed.notes,
        };
      })
    );
    setCustomerName(order.customerName || '');
    setCustomerPhone(order.customerPhone || '');
    setOrderNotes(order.notes || '');
    setSelectedOfferId(order.selectedOfferId ? Number(order.selectedOfferId) : '');
    const md = Number(order.manualDiscount || 0);
    setManualDiscount(md > 0 ? String(md) : '');
    const ac = Number(order.additionalCharges || 0);
    setAdditionalCharges(ac > 0 ? String(ac) : '');
  }, []);

  const loadTableOrderFromDb = useCallback(
    async (tid: number, fallbackOrder?: ActiveOrder | null) => {
      const seq = ++tableSwitchSeqRef.current;
      dirtyDuringSwitchRef.current = false;
      // Synchronously clear previous table's cart, customer, and billing details first
      setSelectedTableId(tid);
      resetBillingFields();
      if (fallbackOrder) {
        hydrateOrderToForm(fallbackOrder);
      }

      setLoadingTableOrder(true);
      try {
        const freshTables = await apiFetch<CafeTable[]>('/api/tables');
        if (tableSwitchSeqRef.current !== seq) return;
        const nextTables = Array.isArray(freshTables) ? freshTables : [];
        setTables(nextTables);
        if (!dirtyDuringSwitchRef.current) {
          const freshTbl = nextTables.find((t) => t.id === tid);
          if (freshTbl?.currentOrder) {
            hydrateOrderToForm(freshTbl.currentOrder);
          } else if (fallbackOrder) {
            resetBillingFields();
          }
        }
      } catch (err: any) {
        if (tableSwitchSeqRef.current !== seq) return;
        if (!fallbackOrder) {
          setStatusBanner({ type: 'error', text: err.message || 'Failed to load table order' });
        }
      } finally {
        if (tableSwitchSeqRef.current === seq) {
          setLoadingTableOrder(false);
        }
      }
    },
    [apiFetch, hydrateOrderToForm, resetBillingFields]
  );

  // Preload table when coming from Table View
  useEffect(() => {
    if (!preloadedTable) return;
    const isTakeawayTbl = /^\s*takeaway\b/i.test(preloadedTable.name);
    setOrderMode(isTakeawayTbl ? 'takeaway' : 'dine_in');
    void loadTableOrderFromDb(preloadedTable.id, preloadedTable.currentOrder ?? null);
    onClearPreloadedTable();
  }, [preloadedTable, onClearPreloadedTable, loadTableOrderFromDb]);

  // Preload specific non-table / KOT order when opened from Orders & KOT
  useEffect(() => {
    if (!preloadedOrder) return;
    tableSwitchSeqRef.current += 1;
    dirtyDuringSwitchRef.current = false;
    setLoadingTableOrder(false);
    if (preloadedOrder.tableId) {
      const matchedTbl = tables.find((t) => t.id === preloadedOrder.tableId);
      const isTakeawayTbl =
        preloadedOrder.orderType === 'takeaway' ||
        (matchedTbl ? /^\s*takeaway\b/i.test(matchedTbl.name) : false);
      setOrderMode(isTakeawayTbl ? 'takeaway' : 'dine_in');
      void loadTableOrderFromDb(preloadedOrder.tableId, preloadedOrder);
    } else {
      setOrderMode(preloadedOrder.orderType === 'delivery' ? 'delivery' : 'takeaway');
      setSelectedTableId('');
      resetBillingFields();
      hydrateOrderToForm(preloadedOrder);
    }
    onClearPreloadedOrder?.();
  }, [preloadedOrder, tables, onClearPreloadedOrder, loadTableOrderFromDb, resetBillingFields, hydrateOrderToForm]);

  // Switch table handler
  const handleSelectTable = (tableIdStr: string) => {
    if (!tableIdStr) {
      tableSwitchSeqRef.current += 1;
      dirtyDuringSwitchRef.current = false;
      setLoadingTableOrder(false);
      setSelectedTableId('');
      resetBillingFields();
      return;
    }
    const tid = Number(tableIdStr);
    void loadTableOrderFromDb(tid);
  };

  // Auto-match customer by phone without fighting manual name edits
  useEffect(() => {
    const clean = customerPhone.trim();
    if (!clean) {
      lastAutofilledPhoneRef.current = '';
      setSelectedCustomerId(null);
      return;
    }
    const found = customers.find((c) => c.phone.trim() === clean);
    if (found) {
      setSelectedCustomerId(found.id);
      if (lastAutofilledPhoneRef.current !== clean) {
        lastAutofilledPhoneRef.current = clean;
        setCustomerName((prev) => (prev.trim() ? prev : found.name));
      }
    } else {
      lastAutofilledPhoneRef.current = '';
      setSelectedCustomerId(null);
    }
  }, [customerPhone, customers]);

  const matchedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  // Category filtering
  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return categories.filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [categories, catSearch]);

  const favoriteCount = useMemo(
    () => products.filter((p) => p.available && p.isFavorite).length,
    [products]
  );

  // Product filtering (search by name OR shortCode/SKU)
  const filteredProducts = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (vegFilter === 'veg' && !p.isVeg) return false;
      if (vegFilter === 'nonveg' && p.isVeg) return false;

      if (q) {
        const nameMatch = p.name.toLowerCase().includes(q);
        const codeMatch = (p.shortCode || '').toLowerCase().includes(q);
        if (!nameMatch && !codeMatch) return false;
        // When searching globally, show matches regardless of category unless category explicitly selected?
        // Actually in Petpooja, searching searches across current category OR all if user is in All/Favorites; let's allow searching across all items if search is active so cashiers never miss an SKU!
        return true;
      }

      if (selectedCategory === 'favorites') return Boolean(p.isFavorite);
      if (selectedCategory === 'all') return true;
      return p.categoryId === selectedCategory;
    });
  }, [products, selectedCategory, vegFilter, itemSearch]);

  // Map productId -> total qty currently in cart
  const cartQtyByProduct = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      if (line.productId) {
        map.set(line.productId, (map.get(line.productId) ?? 0) + line.quantity);
      }
    }
    return map;
  }, [cart]);

  const addLineToCart = (
    product: Product,
    variant: ProductVariant | null,
    addons: ProductAddon[]
  ) => {
    dirtyDuringSwitchRef.current = true;
    const basePrice = variant ? Number(variant.price) : Number(product.price);
    const addonTotal = addons.reduce((s, a) => s + Number(a.price), 0);
    const unitPrice = Math.round((basePrice + addonTotal) * 100) / 100;
    const labelParts = [product.name];
    if (variant) labelParts.push(`(${variant.name})`);
    if (addons.length > 0) labelParts.push(`+ ${addons.map((a) => a.name).join(', ')}`);
    const displayName = labelParts.join(' ');
    const lineKey = `${product.id}-${variant?.name ?? 'std'}-${addons
      .map((a) => a.name)
      .sort()
      .join('|')}`;

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === lineKey);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          key: lineKey,
          productId: product.id,
          productName: displayName,
          variantName: variant?.name ?? '',
          addonsJson: addons,
          unitPrice,
          quantity: 1,
          taxRate: Number(product.taxRate ?? settings?.defaultTaxRate ?? 5),
          itemDiscount: 0,
          notes: '',
        },
      ];
    });
  };

  const handleProductClick = (product: Product) => {
    if (!product.available) {
      setStatusBanner({ type: 'error', text: `${product.name} is currently unavailable.` });
      return;
    }
    if (product.trackInventory && Number(product.stockQuantity ?? 0) <= 0) {
      setStatusBanner({ type: 'error', text: `${product.name} is out of stock.` });
      return;
    }
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    const hasAddons = Array.isArray(product.addons) && product.addons.length > 0;
    if (hasVariants || hasAddons) {
      setPickerProduct(product);
      setPickerVariant(hasVariants ? product.variants![0] : null);
      setPickerAddons([]);
      return;
    }
    addLineToCart(product, null, []);
  };

  const handleToggleFavorite = async (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    const nextFav = !product.isFavorite;
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, isFavorite: nextFav } : p))
    );
    try {
      await apiFetch(`/api/menu/products/${product.id}/favorite`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: nextFav }),
      });
    } catch {
      // Revert silently if request failed
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isFavorite: !nextFav } : p))
      );
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = itemSearch.trim().toLowerCase();
    if (!q) return;
    const exactCode = products.find(
      (p) => p.available && (p.shortCode || '').trim().toLowerCase() === q
    );
    if (exactCode) {
      e.preventDefault();
      handleProductClick(exactCode);
      setItemSearch('');
      return;
    }
    const availableMatches = filteredProducts.filter((p) => p.available);
    if (availableMatches.length === 1) {
      e.preventDefault();
      handleProductClick(availableMatches[0]);
      setItemSearch('');
    }
  };

  const handleAddOpenItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = openItemName.trim();
    const price = Math.max(0, Number(openItemPrice || 0));
    const qty = Math.max(1, Math.floor(Number(openItemQty || 1)));
    const taxRate = Math.max(0, Number(openItemTax || 0));
    if (!cleanName || price <= 0) return;

    dirtyDuringSwitchRef.current = true;
    const lineKey = `open-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCart((prev) => [
      ...prev,
      {
        key: lineKey,
        productId: null,
        productName: cleanName,
        variantName: '',
        addonsJson: [],
        unitPrice: Math.round(price * 100) / 100,
        quantity: qty,
        taxRate,
        itemDiscount: 0,
        notes: openItemNote.trim(),
      },
    ]);
    setOpenItemModal(false);
    setOpenItemName('');
    setOpenItemPrice('');
    setOpenItemQty('1');
    setOpenItemNote('');
  };

  const updateCartQty = (key: string, delta: number) => {
    dirtyDuringSwitchRef.current = true;
    setCart((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  };

  const updateCartNote = (key: string, notes: string) => {
    dirtyDuringSwitchRef.current = true;
    setCart((prev) => prev.map((it) => (it.key === key ? { ...it, notes } : it)));
  };

  const updateCartItemDiscount = (key: string, rawVal: string) => {
    dirtyDuringSwitchRef.current = true;
    const val = Math.max(0, Number(rawVal || 0));
    setCart((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const maxLine = it.unitPrice * it.quantity;
        return { ...it, itemDiscount: Math.min(maxLine, val) };
      })
    );
  };

  const removeCartItem = (key: string) => {
    dirtyDuringSwitchRef.current = true;
    setCart((prev) => prev.filter((it) => it.key !== key));
  };

  const taxEnabled = settings?.taxEnabled ?? true;

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscounts = 0;
    let rawTax = 0;
    for (const item of cart) {
      const lineSub = item.unitPrice * item.quantity;
      const lineDisc = Math.min(lineSub, Math.max(0, item.itemDiscount));
      subtotal += lineSub;
      itemDiscounts += lineDisc;
      if (taxEnabled) {
        rawTax += Math.max(0, lineSub - lineDisc) * (item.taxRate / 100);
      }
    }
    subtotal = Math.round(subtotal * 100) / 100;
    itemDiscounts = Math.round(itemDiscounts * 100) / 100;

    const afterItemDisc = Math.max(0, subtotal - itemDiscounts);

    let offerDiscount = 0;
    const activeOffer = selectedOfferId ? offers.find((o) => o.id === Number(selectedOfferId)) : null;
    if (activeOffer && afterItemDisc >= Number(activeOffer.minOrderAmount || 0)) {
      if (activeOffer.discountType === 'percent') {
        offerDiscount = (afterItemDisc * Number(activeOffer.discountValue)) / 100;
        const maxCap = Number(activeOffer.maxDiscountAmount || 0);
        if (maxCap > 0) offerDiscount = Math.min(offerDiscount, maxCap);
      } else {
        offerDiscount = Number(activeOffer.discountValue);
      }
    }

    const manualDisc = Math.max(0, Number(manualDiscount || 0));
    const billDiscount = Math.min(
      afterItemDisc,
      Math.round((offerDiscount + manualDisc) * 100) / 100
    );
    const totalDiscount = Math.min(subtotal, Math.round((itemDiscounts + billDiscount) * 100) / 100);

    const factor = afterItemDisc > 0 ? Math.max(0, afterItemDisc - billDiscount) / afterItemDisc : 1;
    const taxAmount = Math.round(rawTax * factor * 100) / 100;
    const extraCharge = Math.max(0, Math.round(Number(additionalCharges || 0) * 100) / 100);
    const grandTotal = Math.round(
      Math.max(0, subtotal - totalDiscount + taxAmount + extraCharge) * 100
    ) / 100;

    return {
      subtotal,
      itemDiscounts,
      billDiscount,
      totalDiscount,
      taxAmount,
      extraCharge,
      grandTotal,
    };
  }, [cart, taxEnabled, selectedOfferId, offers, manualDiscount, additionalCharges]);

  const resetOrderForm = () => {
    tableSwitchSeqRef.current += 1;
    setLoadingTableOrder(false);
    setSelectedTableId('');
    resetBillingFields();
  };

  const buildOrderItemsPayload = () =>
    cart.map((c) => ({
      productId: c.productId,
      productName: c.productName,
      variantName: c.variantName || '',
      addonsJson: c.addonsJson || [],
      unitPrice: c.unitPrice,
      quantity: c.quantity,
      discountAmount: Math.max(0, Math.round(c.itemDiscount * 100) / 100),
      taxRate: c.taxRate,
      notes: c.notes.trim(),
    }));

  const buildLocalKotOrder = (base: ActiveOrder, tableLabel: string): ActiveOrder => ({
    ...base,
    tableName: tableLabel,
    items: cart.map((c) => ({
      productId: c.productId,
      productName: c.productName,
      variantName: c.variantName || '',
      addonsJson: c.addonsJson || [],
      unitPrice: c.unitPrice.toFixed(2),
      quantity: c.quantity,
      discountAmount: c.itemDiscount.toFixed(2),
      taxRate: c.taxRate.toFixed(2),
      notes: c.notes,
    })),
    subtotal: totals.subtotal,
    discountAmount: totals.totalDiscount,
    additionalCharges: totals.extraCharge,
    taxAmount: totals.taxAmount,
    total: totals.grandTotal,
  });

  // Save Order, Save & Print, Generate KOT, or Hold Order
  const handleSaveOrKot = async (mode: 'save' | 'save_and_print' | 'kot' | 'hold') => {
    if (submitLockRef.current) return;
    if (cart.length === 0) {
      setStatusBanner({ type: 'error', text: 'Add at least one item first.' });
      return;
    }
    if (mode !== 'hold' && orderMode === 'dine_in' && !selectedTableId) {
      setStatusBanner({
        type: 'error',
        text: 'Select a Dining Table or switch to Takeaway / Delivery.',
      });
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setStatusBanner(null);
    const shouldIncrementKot = mode === 'kot' || mode === 'save_and_print';
    const parsedOfferId = selectedOfferId ? Number(selectedOfferId) : null;
    const parsedManualDisc = Math.max(0, Number(manualDiscount || 0));
    const parsedExtraCharge = Math.max(0, Number(additionalCharges || 0));

    const activeSelectedTable =
      orderMode !== 'delivery' && selectedTableId
        ? tables.find((t) => t.id === Number(selectedTableId)) ?? null
        : null;
    const resolvedOrderType =
      activeSelectedTable && /^\s*takeaway\b/i.test(activeSelectedTable.name)
        ? 'takeaway'
        : orderMode;

    try {
      if (mode === 'hold') {
        const held = await apiFetch<ActiveOrder>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            orderId: resumedHeldOrderId || loadedOrderId,
            tableId: orderMode !== 'delivery' && selectedTableId ? Number(selectedTableId) : null,
            orderType: resolvedOrderType,
            customerId: selectedCustomerId,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            selectedOfferId: parsedOfferId,
            manualDiscount: parsedManualDisc,
            additionalCharges: parsedExtraCharge,
            paymentMethod,
            notes: orderNotes,
            status: 'hold',
            items: buildOrderItemsPayload(),
          }),
        });
        clearOrderBillingMeta(held.id);
        resetOrderForm();
        onGoToTables({
          notice: `Order ${held.orderNumber} placed on Hold.`,
        });
        return;
      }

      if (orderMode !== 'delivery' && selectedTableId) {
        const updatedTables = await apiFetch<CafeTable[]>(`/api/tables/${selectedTableId}/order`, {
          method: 'POST',
          body: JSON.stringify({
            items: buildOrderItemsPayload(),
            status: 'occupied',
            notes: orderNotes,
            customerId: selectedCustomerId,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            selectedOfferId: parsedOfferId,
            manualDiscount: parsedManualDisc,
            additionalCharges: parsedExtraCharge,
            paymentMethod,
            incrementKot: shouldIncrementKot,
          }),
        });
        setTables(updatedTables);
        const savedTbl = updatedTables.find((t) => t.id === Number(selectedTableId));
        const savedOrder = savedTbl?.currentOrder ?? null;
        if (savedOrder?.id) {
          clearOrderBillingMeta(savedOrder.id);
          setLoadedOrderId(savedOrder.id);
          setLoadedOrderNum(savedOrder.orderNumber);
          setLoadedOrderStatus(savedOrder.status || 'occupied');
        }
        if (resumedHeldOrderId && resumedHeldOrderId !== savedOrder?.id) {
          await apiFetch(`/api/orders/${resumedHeldOrderId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'cancelled' }),
          }).catch(() => {});
          clearOrderBillingMeta(resumedHeldOrderId);
          setResumedHeldOrderId(null);
        }

        const tableLabel = savedTbl?.name || 'Table';
        const kotDoc = savedOrder ? { ...savedOrder, tableName: tableLabel } : null;

        if (mode === 'save') {
          onGoToTables({
            notice: `Order Saved Successfully — ${tableLabel}${
              savedOrder?.orderNumber ? ` (${savedOrder.orderNumber})` : ''
            }`,
          });
          return;
        }

        if (mode === 'save_and_print') {
          onGoToTables({
            notice: `Order Saved Successfully — ${tableLabel}${
              savedOrder?.orderNumber ? ` (${savedOrder.orderNumber})` : ''
            }`,
            kotReceipt: kotDoc ? { order: kotDoc, autoPrint: true } : undefined,
          });
          return;
        }

        if (kotDoc) {
          setKotOrder(kotDoc);
        }
        setStatusBanner({
          type: 'success',
          text: `KOT sent for ${tableLabel}.`,
        });
      } else {
        const created = await apiFetch<ActiveOrder>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            orderId: loadedOrderId,
            orderType: orderMode === 'dine_in' ? 'takeaway' : orderMode,
            customerId: selectedCustomerId,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            selectedOfferId: parsedOfferId,
            manualDiscount: parsedManualDisc,
            additionalCharges: parsedExtraCharge,
            paymentMethod,
            incrementKot: shouldIncrementKot,
            notes: orderNotes,
            status: loadedOrderStatus && loadedOrderStatus !== 'hold' ? loadedOrderStatus : 'new',
            items: buildOrderItemsPayload(),
          }),
        });
        clearOrderBillingMeta(created.id);
        setLoadedOrderId(created.id);
        setLoadedOrderNum(created.orderNumber);

        const modeLabel = orderMode === 'delivery' ? 'Delivery' : 'Takeaway';
        const kotDoc = buildLocalKotOrder(created, modeLabel);

        if (mode === 'save') {
          resetOrderForm();
          onGoToTables({
            notice: `Order Saved Successfully — ${created.orderNumber}`,
          });
          return;
        }

        if (mode === 'save_and_print') {
          resetOrderForm();
          onGoToTables({
            notice: `Order Saved Successfully — ${created.orderNumber}`,
            kotReceipt: { order: kotDoc, autoPrint: true },
          });
          return;
        }

        setKotOrder(kotDoc);
        setStatusBanner({
          type: 'success',
          text: `KOT ${created.orderNumber} sent to Kitchen.`,
        });
        resetOrderForm();
        await loadPosData();
      }
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err.message || 'Failed to save order' });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  // Resume Held Order
  const handleResumeHeldOrder = async (ord: ActiveOrder) => {
    tableSwitchSeqRef.current += 1;
    dirtyDuringSwitchRef.current = false;
    setLoadingTableOrder(false);
    setOrderMode(
      ord.orderType === 'delivery'
        ? 'delivery'
        : ord.orderType === 'takeaway'
        ? 'takeaway'
        : 'dine_in'
    );
    setSelectedTableId(ord.tableId ?? '');
    resetBillingFields();
    hydrateOrderToForm(ord);
    setShowHeldModal(false);
  };

  const handleDiscardHeldOrder = async (orderId: number) => {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      clearOrderBillingMeta(orderId);
      await loadPosData();
    } catch (err: any) {
      setStatusBanner({ type: 'error', text: err.message || 'Failed to discard held order' });
    }
  };

  const openPaymentModal = () => {
    if (cart.length === 0) {
      setStatusBanner({ type: 'error', text: 'Add items to proceed to payment.' });
      return;
    }
    if (orderMode === 'dine_in' && !selectedTableId) {
      setStatusBanner({
        type: 'error',
        text: 'Select a Dining Table or switch to Takeaway / Delivery.',
      });
      return;
    }
    setPaymentError(null);
    setStatusBanner(null);
    setShowPaymentModal(true);
  };

  // Complete Payment & Generate Invoice (from Proceed to Payment modal)
  const handleCompletePayment = async (autoPrintReceipt: boolean) => {
    if (submitLockRef.current) return;
    if (cart.length === 0) {
      setPaymentError('Add items to generate a bill.');
      return;
    }
    if (orderMode === 'dine_in' && !selectedTableId) {
      setPaymentError('Select a Dining Table or switch to Takeaway / Delivery.');
      return;
    }

    let cAmt = 0;
    let uAmt = 0;
    let cardAmt = 0;
    if (paymentMethod === 'cash') cAmt = totals.grandTotal;
    else if (paymentMethod === 'upi') uAmt = totals.grandTotal;
    else if (paymentMethod === 'card') cardAmt = totals.grandTotal;
    else if (paymentMethod === 'split') {
      cAmt = Math.max(0, Number(cashAmount || 0));
      uAmt = Math.max(0, Number(upiAmount || 0));
      cardAmt = Math.max(0, Number(cardAmount || 0));
      if (cAmt + uAmt + cardAmt <= 0) {
        setPaymentError('Enter split Cash, UPI, or Card amounts.');
        return;
      }
      if (cAmt + uAmt + cardAmt > totals.grandTotal + 0.01) {
        setPaymentError('Split payment total exceeds Grand Total.');
        return;
      }
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setPaymentError(null);
    setStatusBanner(null);
    const activeSelectedTable =
      orderMode !== 'delivery' && selectedTableId
        ? tables.find((t) => t.id === Number(selectedTableId)) ?? null
        : null;
    const resolvedOrderType =
      activeSelectedTable && /^\s*takeaway\b/i.test(activeSelectedTable.name)
        ? 'takeaway'
        : orderMode;

    try {
      const createdBill = await apiFetch<Bill>('/api/bills', {
        method: 'POST',
        body: JSON.stringify({
          tableId: orderMode !== 'delivery' && selectedTableId ? Number(selectedTableId) : null,
          orderId: loadedOrderId,
          orderType: resolvedOrderType,
          customerId: selectedCustomerId,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          selectedOfferId: selectedOfferId ? Number(selectedOfferId) : null,
          manualDiscount: Math.max(0, Number(manualDiscount || 0)),
          discountAmount: totals.totalDiscount,
          additionalCharges: totals.extraCharge,
          paymentMethod,
          cashAmount: cAmt,
          upiAmount: uAmt,
          cardAmount: cardAmt,
          notes: orderNotes,
          items: buildOrderItemsPayload(),
        }),
      });
      clearOrderBillingMeta(loadedOrderId);
      setShowPaymentModal(false);
      resetOrderForm();
      onGoToTables({
        notice: `Payment completed · Bill ${createdBill.billNumber} settled (${formatINR(
          createdBill.totalAmount
        )}).`,
        billReceipt: { bill: createdBill, autoPrint: autoPrintReceipt },
      });
    } catch (err: any) {
      const msg = err.message || 'Failed to complete billing';
      setPaymentError(msg);
      setStatusBanner({ type: 'error', text: msg });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas lg:flex-row">
      {/* LEFT SECTION – ESPRESSO PRODUCT CATEGORIES SIDEBAR */}
      <aside className="flex shrink-0 flex-col bg-espresso text-stone-200 lg:w-48 xl:w-52">
        <div className="border-b border-espresso-line p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              value={catSearch}
              onChange={(e) => setCatSearch(e.target.value)}
              placeholder="Categories..."
              className="w-full rounded-md border border-espresso-line bg-espresso-soft py-1.5 pl-8 pr-2 text-xs text-white placeholder-stone-400 outline-none focus:border-brand"
            />
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-1.5 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          <button
            type="button"
            onClick={() => setSelectedCategory('favorites')}
            className={`flex shrink-0 items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
              selectedCategory === 'favorites'
                ? 'bg-brand font-semibold text-white'
                : 'text-stone-300 hover:bg-espresso-hover hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Star
                className={`h-3.5 w-3.5 shrink-0 ${
                  selectedCategory === 'favorites' ? 'fill-amber-300 text-amber-300' : 'text-amber-400'
                }`}
              />
              <span>Favorites</span>
            </span>
            <span className="ml-2 font-mono text-[11px] opacity-75 tabular-nums">
              {favoriteCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`flex shrink-0 items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
              selectedCategory === 'all'
                ? 'bg-brand font-semibold text-white'
                : 'text-stone-300 hover:bg-espresso-hover hover:text-white'
            }`}
          >
            <span className="truncate">All Items</span>
            <span className="ml-2 font-mono text-[11px] opacity-75 tabular-nums">
              {products.filter((p) => p.available).length}
            </span>
          </button>

          <div className="my-1 hidden border-t border-espresso-line lg:block" />

          {filteredCategories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`flex shrink-0 items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
                  active
                    ? 'bg-brand font-semibold text-white'
                    : 'text-stone-300 hover:bg-espresso-hover hover:text-white'
                }`}
              >
                <span className="truncate">{cat.name}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* CENTRE SECTION – PRODUCT SEARCH & SELECTION GRID */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
        {/* Search, Veg Filter & Open Item Strip */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" />
            <input
              type="text"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search item name or short code (Enter to add)..."
              className="w-full rounded-md border border-line bg-surface-tint py-1.5 pl-9 pr-8 text-xs text-ink outline-none focus:border-brand focus:bg-surface"
            />
            {itemSearch && (
              <button
                type="button"
                onClick={() => setItemSearch('')}
                className="absolute right-2.5 top-2 text-subtle hover:text-ink-soft"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-md bg-surface-alt p-0.5 text-[11px] font-semibold">
              {(
                [
                  ['all', 'All'],
                  ['veg', 'Veg'],
                  ['nonveg', 'Non-Veg'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVegFilter(id)}
                  className={`rounded px-2.5 py-1 whitespace-nowrap transition-colors ${
                    vegFilter === id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {canOpenItem && (
              <button
                type="button"
                onClick={() => setOpenItemModal(true)}
                className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink whitespace-nowrap hover:border-brand hover:text-brand"
              >
                <Plus className="h-3.5 w-3.5" />
                Open Item
              </button>
            )}
          </div>
        </div>

        {/* Status Feedback Strip */}
        {statusBanner && (
          <div
            className={`mx-3 mt-2 flex shrink-0 items-center justify-between rounded-md border px-3 py-2 text-xs font-medium ${
              statusBanner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <span>{statusBanner.text}</span>
            <div className="flex items-center gap-3">
              {statusBanner.type === 'success' && (
                <button
                  type="button"
                  onClick={() => onGoToTables()}
                  className="font-semibold underline hover:text-emerald-950"
                >
                  Table View
                </button>
              )}
              <button type="button" onClick={() => setStatusBanner(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Compact Rectangular Product Cards Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {Array.from({ length: 15 }).map((_, i) => (
                <div key={i} className="h-22 animate-pulse rounded-lg bg-surface" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-surface/75 text-center">
              <p className="text-xs font-semibold text-ink-soft">
                {selectedCategory === 'favorites'
                  ? 'No favorite items starred yet'
                  : 'No menu items match this filter'}
              </p>
              <p className="mt-1 text-[11px] text-subtle">
                {selectedCategory === 'favorites'
                  ? 'Click the star icon on any product card to pin it to Favorites.'
                  : 'Try another category or clear your search.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {filteredProducts.map((p) => {
                const hasOptions =
                  (p.variants && p.variants.length > 0) || (p.addons && p.addons.length > 0);
                const outOfStock =
                  !p.available || (p.trackInventory && Number(p.stockQuantity ?? 0) <= 0);
                const lowStock =
                  p.available &&
                  p.trackInventory &&
                  Number(p.stockQuantity ?? 0) > 0 &&
                  Number(p.stockQuantity ?? 0) <= Number(p.lowStockThreshold ?? 5);
                const inCartQty = cartQtyByProduct.get(p.id) ?? 0;

                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => !outOfStock && handleProductClick(p)}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !outOfStock) {
                        e.preventDefault();
                        handleProductClick(p);
                      }
                    }}
                    className={`group flex min-h-[86px] select-none flex-col justify-between rounded-lg border p-2.5 text-left transition-colors ${
                      outOfStock
                        ? 'cursor-not-allowed border-line bg-surface-tint opacity-55'
                        : inCartQty > 0
                        ? 'cursor-pointer border-brand bg-brand-soft/60 hover:bg-brand-soft'
                        : 'cursor-pointer border-line bg-surface hover:border-brand hover:bg-surface-tint'
                    }`}
                  >
                    {/* Top Row: Veg dot + Short Code + Favorite Star */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px] border ${
                            p.isVeg ? 'border-emerald-600' : 'border-red-600'
                          }`}
                          title={p.isVeg ? 'Veg' : 'Non-Veg'}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              p.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          />
                        </span>
                        {p.shortCode && (
                          <span className="truncate font-mono text-[10px] font-medium text-subtle">
                            {p.shortCode}
                          </span>
                        )}
                        {hasOptions && (
                          <span className="text-[10px] font-semibold text-brand">+Opt</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => void handleToggleFavorite(e, p)}
                        title={p.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                        className="rounded p-0.5 text-line-strong hover:text-amber-500"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            p.isFavorite ? 'fill-amber-400 text-amber-500' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {/* Product Name */}
                    <p className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug text-ink">
                      {p.name}
                    </p>

                    {/* Price & Status */}
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-bold text-ink tabular-nums">
                        {formatINR(p.price)}
                      </span>
                      {outOfStock ? (
                        <span className="text-[10px] font-semibold text-red-600">
                          {!p.available ? 'Unavailable' : 'Out of stock'}
                        </span>
                      ) : inCartQty > 0 ? (
                        <span className="font-mono text-xs font-bold text-brand tabular-nums">
                          ×{inCartQty}
                        </span>
                      ) : lowStock ? (
                        <span className="font-mono text-[10px] font-semibold text-amber-700 tabular-nums">
                          {Number(p.stockQuantity)} left
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT SECTION – ORDER ITEMS, SUMMARY & PAYMENT TERMINAL */}
      <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-line bg-surface lg:w-[410px] lg:border-l lg:border-t-0 xl:w-[445px]">
        {/* Order Mode, Table Selector & Customer Details */}
        <div className="shrink-0 space-y-2 border-b border-line p-2.5">
          <div className="flex items-center gap-1.5">
            <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-md bg-surface-alt p-0.5 text-xs font-semibold">
              {(
                [
                  ['dine_in', 'Dine-In'],
                  ['takeaway', 'Takeaway'],
                  ['delivery', 'Delivery'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    tableSwitchSeqRef.current += 1;
                    setLoadingTableOrder(false);
                    setOrderMode(mode);
                    if (mode === 'delivery') {
                      const hadTableOrOrder = selectedTableId !== '' || loadedOrderId !== null;
                      setSelectedTableId('');
                      if (hadTableOrOrder) {
                        resetBillingFields();
                      }
                    } else if (mode === 'takeaway') {
                      const currentTbl = tables.find((t) => t.id === Number(selectedTableId));
                      const isCurrentTakeaway = currentTbl
                        ? /^\s*takeaway\b/i.test(currentTbl.name)
                        : false;
                      if (selectedTableId !== '' && !isCurrentTakeaway) {
                        setSelectedTableId('');
                        resetBillingFields();
                      }
                    }
                  }}
                  className={`rounded py-1.5 whitespace-nowrap transition-colors ${
                    orderMode === mode
                      ? 'bg-espresso text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {heldOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap hover:bg-amber-100"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                Held ({heldOrders.length})
              </button>
            )}
          </div>

          {(orderMode === 'dine_in' || orderMode === 'takeaway') && (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 text-brand" />
                <select
                  value={selectedTableId}
                  onChange={(e) => handleSelectTable(e.target.value)}
                  className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink outline-none focus:border-brand"
                >
                  <option value="">
                    {orderMode === 'takeaway'
                      ? '-- Counter / Walk-in Takeaway --'
                      : '-- Select Table --'}
                  </option>
                  {(orderMode === 'takeaway'
                    ? tables.filter((t) => /^\s*takeaway\b/i.test(t.name))
                    : tables
                  ).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ·{' '}
                      {t.status === 'available'
                        ? 'Available'
                        : t.status === 'reserved'
                        ? 'Reserved'
                        : t.status === 'billing_pending'
                        ? 'Bill Pending'
                        : 'Occupied'}
                    </option>
                  ))}
                </select>
                {loadingTableOrder && (
                  <span className="shrink-0 text-[11px] font-medium text-muted">
                    Loading...
                  </span>
                )}
              </div>
              {!loadingTableOrder && selectedTableId !== '' && (
                <div className="flex items-center justify-between px-0.5 text-[11px] text-muted">
                  <span className="font-mono font-semibold text-brand">
                    {loadedOrderNum ? loadedOrderNum : 'New Order Session'}
                  </span>
                  <span>
                    {loadedOrderId
                      ? `${
                          loadedOrderStatus === 'billing_pending' ? 'Bill Pending' : 'Occupied'
                        } · Unpaid`
                      : 'Fresh Table'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Customer Lookup Row */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="relative">
              <User className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-subtle" />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => {
                  dirtyDuringSwitchRef.current = true;
                  setCustomerPhone(e.target.value);
                }}
                placeholder="Mobile number"
                className="w-full rounded-md border border-line bg-surface-tint py-1.5 pl-7 pr-2 font-mono text-xs outline-none focus:border-brand focus:bg-surface"
              />
            </div>
            <input
              type="text"
              value={customerName}
              onChange={(e) => {
                dirtyDuringSwitchRef.current = true;
                setCustomerName(e.target.value);
              }}
              placeholder="Customer name"
              className="w-full rounded-md border border-line bg-surface-tint px-2.5 py-1.5 text-xs outline-none focus:border-brand focus:bg-surface"
            />
          </div>

          {matchedCustomer && (
            <p className="text-[11px] font-medium text-emerald-700">
              {matchedCustomer.name} · {matchedCustomer.pointsBalance} pts ·{' '}
              {matchedCustomer.visitsCount} visits
            </p>
          )}
        </div>

        {/* Cart Items Table */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <div className="flex h-full min-h-[140px] flex-col items-center justify-center p-6 text-center text-xs text-subtle">
              <p className="font-medium text-muted">No items in current order</p>
              <p className="mt-1">Tap products from the menu to start billing.</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-line bg-surface-tint text-[10px] font-semibold uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-2.5 py-1.5">Item</th>
                  <th className="px-1 py-1.5 text-center">Qty</th>
                  <th className="px-2 py-1.5 text-right">Rate</th>
                  <th className="px-2.5 py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {cart.map((item) => {
                  const lineNet = Math.max(0, item.unitPrice * item.quantity - item.itemDiscount);
                  const isExpanded = expandedRowKey === item.key;

                  return (
                    <React.Fragment key={item.key}>
                      <tr className="hover:bg-surface-tint/80">
                        <td className="px-2.5 py-2 align-top">
                          <p className="font-semibold leading-snug text-ink">
                            {item.productName}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-muted">
                            <button
                              type="button"
                              onClick={() => setExpandedRowKey(isExpanded ? null : item.key)}
                              className="inline-flex items-center gap-0.5 hover:text-brand"
                            >
                              <MessageSquare className="h-2.5 w-2.5" />
                              {item.notes ? item.notes : 'Note'}
                            </button>
                            {canDiscount && (
                              <button
                                type="button"
                                onClick={() => setExpandedRowKey(isExpanded ? null : item.key)}
                                className="inline-flex items-center gap-0.5 hover:text-brand"
                              >
                                <Percent className="h-2.5 w-2.5" />
                                {item.itemDiscount > 0 ? `-₹${item.itemDiscount}` : 'Disc'}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-1 py-2 align-top">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.key, -1)}
                              className="flex h-6 w-6 items-center justify-center rounded border border-line bg-surface-tint text-ink-soft hover:bg-surface-alt"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center font-mono text-xs font-bold tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.key, 1)}
                              className="flex h-6 w-6 items-center justify-center rounded border border-line bg-surface-tint text-ink-soft hover:bg-surface-alt"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right align-top font-mono text-muted tabular-nums">
                          {item.unitPrice.toFixed(0)}
                        </td>
                        <td className="px-2.5 py-2 text-right align-top">
                          <div className="flex items-center justify-end gap-1">
                            <span className="font-mono font-bold text-ink tabular-nums">
                              {lineNet.toFixed(0)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.key)}
                              className="rounded p-0.5 text-subtle hover:bg-red-50 hover:text-red-600"
                              aria-label="Remove item"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-surface-tint">
                          <td colSpan={4} className="px-2.5 py-2">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={item.notes}
                                onChange={(e) => updateCartNote(item.key, e.target.value)}
                                placeholder="Kitchen note (e.g. less sugar, extra spicy)..."
                                className="flex-1 rounded border border-line bg-surface px-2 py-1 text-[11px] outline-none focus:border-brand"
                              />
                              {canDiscount && (
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={item.itemDiscount || ''}
                                  onChange={(e) => updateCartItemDiscount(item.key, e.target.value)}
                                  placeholder="Item disc ₹"
                                  className="w-24 rounded border border-line bg-surface px-2 py-1 font-mono text-[11px] outline-none focus:border-brand"
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Bill Summary, Discounts, Payment & Actions Footer */}
        <div className="shrink-0 space-y-2 border-t border-line bg-surface-tint p-2.5">
          {/* Discounts & Additional Charges Strip */}
          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <div className="relative">
              <Tag className="pointer-events-none absolute left-2 top-2 h-3 w-3 text-subtle" />
              <select
                value={selectedOfferId}
                onChange={(e) => {
                  dirtyDuringSwitchRef.current = true;
                  setSelectedOfferId(e.target.value ? Number(e.target.value) : '');
                }}
                disabled={!canDiscount}
                className="w-full rounded border border-line bg-surface py-1.5 pl-6 pr-1 text-[11px] font-medium text-ink-soft outline-none focus:border-brand disabled:opacity-50"
              >
                <option value="">Offer</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="number"
              min="0"
              step="1"
              disabled={!canDiscount}
              value={manualDiscount}
              onChange={(e) => {
                dirtyDuringSwitchRef.current = true;
                setManualDiscount(e.target.value);
              }}
              placeholder="Bill Disc ₹"
              className="rounded border border-line bg-surface px-2 py-1.5 font-mono text-[11px] outline-none focus:border-brand disabled:opacity-50"
            />
            <input
              type="number"
              min="0"
              step="1"
              value={additionalCharges}
              onChange={(e) => {
                dirtyDuringSwitchRef.current = true;
                setAdditionalCharges(e.target.value);
              }}
              placeholder="Extra Chg ₹"
              className="rounded border border-line bg-surface px-2 py-1.5 font-mono text-[11px] outline-none focus:border-brand"
            />
          </div>

          {/* Numeric Summary Breakdown */}
          <div className="space-y-0.5 text-xs">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
            </div>
            {totals.itemDiscounts > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Item Discounts</span>
                <span className="font-mono tabular-nums">-{formatINR(totals.itemDiscounts)}</span>
              </div>
            )}
            {totals.billDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Bill Discount</span>
                <span className="font-mono tabular-nums">-{formatINR(totals.billDiscount)}</span>
              </div>
            )}
            {taxEnabled && (
              <div className="flex justify-between text-muted">
                <span>{settings?.taxLabel || 'GST'}</span>
                <span className="font-mono tabular-nums">{formatINR(totals.taxAmount)}</span>
              </div>
            )}
            {totals.extraCharge > 0 && (
              <div className="flex justify-between text-muted">
                <span>Additional Charges</span>
                <span className="font-mono tabular-nums">{formatINR(totals.extraCharge)}</span>
              </div>
            )}
          </div>

          {/* Prominent Grand Total */}
          <div className="flex items-center justify-between rounded-md bg-espresso px-3 py-2 text-white">
            <span className="text-xs font-semibold tracking-wide text-stone-300">GRAND TOTAL</span>
            <span className="font-mono text-lg font-bold tabular-nums">
              {formatINR(totals.grandTotal)}
            </span>
          </div>

          {/* Payment Options */}
          <div className="grid grid-cols-5 gap-1 text-[11px] font-semibold">
            {(
              [
                ['cash', 'Cash', Wallet],
                ['upi', 'UPI', Smartphone],
                ['card', 'Card', CreditCard],
                ['split', 'Split', null],
                ['credit', 'Credit', null],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPaymentMethod(mode)}
                className={`flex items-center justify-center gap-1 rounded border py-1.5 whitespace-nowrap transition-colors ${
                  paymentMethod === mode
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink-soft hover:bg-surface-alt'
                }`}
              >
                {Icon && <Icon className="h-3 w-3 shrink-0" />}
                {label}
              </button>
            ))}
          </div>

          {paymentMethod === 'split' && (
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <input
                type="number"
                min="0"
                step="0.01"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                placeholder="Cash ₹"
                className="rounded border border-line-strong bg-surface px-2 py-1 font-mono"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={upiAmount}
                onChange={(e) => setUpiAmount(e.target.value)}
                placeholder="UPI ₹"
                className="rounded border border-line-strong bg-surface px-2 py-1 font-mono"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={cardAmount}
                onChange={(e) => setCardAmount(e.target.value)}
                placeholder="Card ₹"
                className="rounded border border-line-strong bg-surface px-2 py-1 font-mono"
              />
            </div>
          )}

          {/* Secondary Utility Actions: Generate KOT, Hold Order, Clear Order */}
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => void handleSaveOrKot('kot')}
              className="inline-flex items-center justify-center gap-1 rounded border border-line-strong bg-surface py-1.5 text-ink-soft hover:bg-surface-alt disabled:opacity-45"
            >
              <ChefHat className="h-3.5 w-3.5 text-brand" />
              Generate KOT
            </button>
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => void handleSaveOrKot('hold')}
              className="inline-flex items-center justify-center gap-1 rounded border border-line-strong bg-surface py-1.5 text-ink-soft hover:bg-surface-alt disabled:opacity-45"
            >
              <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
              Hold Order
            </button>
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={resetOrderForm}
              className="inline-flex items-center justify-center gap-1 rounded border border-red-200 bg-surface py-1.5 text-red-600 hover:bg-red-50 disabled:opacity-45"
            >
              <X className="h-3.5 w-3.5" />
              Clear Order
            </button>
          </div>

          {/* Primary Actions: Save Order, Save & Print, Proceed to Payment */}
          <div className="grid grid-cols-3 gap-1.5 text-xs font-semibold">
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => void handleSaveOrKot('save')}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-line-strong bg-surface py-2 text-ink whitespace-nowrap hover:bg-surface-alt disabled:opacity-45"
            >
              <Save className="h-3.5 w-3.5 text-brand" />
              Save Order
            </button>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => void handleSaveOrKot('save_and_print')}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-espresso py-2 text-white whitespace-nowrap hover:bg-espresso-hover disabled:opacity-45"
            >
              <Printer className="h-3.5 w-3.5" />
              Save &amp; Print
            </button>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={openPaymentModal}
              className="inline-flex items-center justify-center gap-1 rounded-md bg-brand px-1.5 py-2 text-white whitespace-nowrap hover:bg-brand-hover disabled:opacity-45"
            >
              Proceed to Payment
            </button>
          </div>
        </div>
      </aside>

      {/* Variant & Add-On Picker Modal */}
      {pickerProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">{pickerProduct.name}</h3>
                <p className="text-xs text-muted">Select variant and optional add-ons</p>
              </div>
              <button
                type="button"
                onClick={() => setPickerProduct(null)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {pickerProduct.variants && pickerProduct.variants.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink-soft">Size / Variant</p>
                  <div className="grid grid-cols-2 gap-2">
                    {pickerProduct.variants.map((v) => {
                      const active = pickerVariant?.name === v.name;
                      return (
                        <button
                          key={v.name}
                          type="button"
                          onClick={() => setPickerVariant(v)}
                          className={`flex items-center justify-between rounded-md border px-3 py-2 text-xs font-semibold ${
                            active
                              ? 'border-brand bg-brand-soft text-brand'
                              : 'border-line bg-surface text-ink-soft hover:bg-surface-tint'
                          }`}
                        >
                          <span>{v.name}</span>
                          <span className="font-mono tabular-nums">{formatINR(v.price)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {pickerProduct.addons && pickerProduct.addons.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink-soft">Add-Ons</p>
                  <div className="space-y-1.5">
                    {pickerProduct.addons.map((a) => {
                      const checked = pickerAddons.some((x) => x.name === a.name);
                      return (
                        <label
                          key={a.name}
                          className="flex cursor-pointer items-center justify-between rounded-md border border-line px-3 py-2 text-xs hover:bg-surface-tint"
                        >
                          <span className="flex items-center gap-2 font-medium text-ink">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setPickerAddons((prev) => [...prev, a]);
                                } else {
                                  setPickerAddons((prev) => prev.filter((x) => x.name !== a.name));
                                }
                              }}
                              className="accent-brand"
                            />
                            {a.name}
                          </span>
                          <span className="font-mono font-semibold text-ink-soft tabular-nums">
                            +{formatINR(a.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setPickerProduct(null)}
                className="rounded-md border border-line px-4 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  addLineToCart(pickerProduct, pickerVariant, pickerAddons);
                  setPickerProduct(null);
                }}
                className="rounded-md bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                Add to Order (
                {formatINR(
                  (pickerVariant ? Number(pickerVariant.price) : Number(pickerProduct.price)) +
                    pickerAddons.reduce((s, a) => s + Number(a.price), 0)
                )}
                )
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Item Modal */}
      {openItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">Add Open Item</h3>
              <button
                type="button"
                onClick={() => setOpenItemModal(false)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddOpenItem} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Item Name</label>
                <input
                  type="text"
                  required
                  value={openItemName}
                  onChange={(e) => setOpenItemName(e.target.value)}
                  placeholder="Custom item name"
                  className="w-full rounded-md border border-line px-3 py-2 outline-none focus:border-brand"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Price (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={openItemPrice}
                    onChange={(e) => setOpenItemPrice(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">Qty</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={openItemQty}
                    onChange={(e) => setOpenItemQty(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-ink-soft">GST %</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={openItemTax}
                    onChange={(e) => setOpenItemTax(e.target.value)}
                    className="w-full rounded-md border border-line px-2.5 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Note (optional)</label>
                <input
                  type="text"
                  value={openItemNote}
                  onChange={(e) => setOpenItemNote(e.target.value)}
                  placeholder="Special instruction"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenItemModal(false)}
                  className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-brand px-4 py-1.5 font-semibold text-white hover:bg-brand-hover"
                >
                  Add to Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Held Orders Drawer Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h3 className="text-sm font-bold text-ink">
                Held Orders ({heldOrders.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-line/60 overflow-y-auto p-4 text-xs">
              {heldOrders.map((ord) => (
                <div key={ord.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink">
                        {ord.orderNumber}
                      </span>
                      <span className="text-subtle">·</span>
                      <span className="font-medium text-brand">
                        {ord.tableName || ord.orderType}
                      </span>
                      <span className="font-mono text-[11px] text-subtle">
                        {formatTimeIST(ord.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-muted">
                      {ord.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-ink tabular-nums">
                      {formatINR(ord.total)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleResumeHeldOrder(ord)}
                      className="rounded-md bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDiscardHeldOrder(ord.id)}
                      className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      title="Discard held order"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {heldOrders.length === 0 && (
                <p className="py-8 text-center text-muted">No held orders right now.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Proceed to Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">Complete Payment &amp; Bill</h3>
                <p className="text-xs text-muted">
                  {orderMode !== 'delivery' && selectedTableId
                    ? tables.find((t) => t.id === Number(selectedTableId))?.name || 'Table Order'
                    : orderMode === 'delivery'
                    ? 'Delivery Order'
                    : 'Takeaway Order'}
                  {loadedOrderNum ? ` · ${loadedOrderNum}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="space-y-1 rounded-md border border-line bg-surface-tint p-3">
                <div className="flex justify-between text-muted">
                  <span>Items ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.subtotal)}</span>
                </div>
                {totals.totalDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discounts</span>
                    <span className="font-mono tabular-nums">
                      -{formatINR(totals.totalDiscount)}
                    </span>
                  </div>
                )}
                {taxEnabled && (
                  <div className="flex justify-between text-muted">
                    <span>{settings?.taxLabel || 'GST'}</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.taxAmount)}</span>
                  </div>
                )}
                {totals.extraCharge > 0 && (
                  <div className="flex justify-between text-muted">
                    <span>Additional Charges</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.extraCharge)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-line pt-1.5 text-sm font-bold text-ink">
                  <span>Payable Total</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.grandTotal)}</span>
                </div>
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-ink-soft">Payment Mode</p>
                <div className="grid grid-cols-5 gap-1 text-[11px] font-semibold">
                  {(
                    [
                      ['cash', 'Cash'],
                      ['upi', 'UPI'],
                      ['card', 'Card'],
                      ['split', 'Split'],
                      ['credit', 'Credit'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMethod(mode)}
                      className={`rounded border py-2 transition-colors ${
                        paymentMethod === mode
                          ? 'border-brand bg-brand text-white'
                          : 'border-line bg-surface text-ink-soft hover:bg-surface-tint'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === 'split' && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted">
                      Cash ₹
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded border border-line-strong px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted">
                      UPI ₹
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={upiAmount}
                      onChange={(e) => setUpiAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded border border-line-strong px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-muted">
                      Card ₹
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cardAmount}
                      onChange={(e) => setCardAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded border border-line-strong px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
              )}

              {paymentError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-700">
                  {paymentError}
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowPaymentModal(false)}
                className="rounded-md border border-line px-3.5 py-2 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCompletePayment(true)}
                className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-alt disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Pay &amp; Print
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCompletePayment(false)}
                className="rounded-md bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {submitting ? 'Settling...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {kotOrder && (
        <KotReceiptModal
          order={kotOrder}
          cafeName={settings?.cafeName}
          paperWidth={settings?.printerPaperWidth}
          onClose={() => setKotOrder(null)}
        />
      )}
    </div>
  );
}
