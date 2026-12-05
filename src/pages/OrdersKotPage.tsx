import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Edit3,
  Flame,
  Printer,
  RefreshCw,
  Search,
  Utensils,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { KotReceiptModal } from '../components/BillReceiptModal.tsx';
import { OrderHistoryPage } from './OrderHistoryPage.tsx';
import { formatINR, formatTimeIST } from '../lib/format.ts';
import type { ActiveOrder } from '../types.ts';

type KotFilter = 'active' | 'new' | 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled' | 'all';

const STATUS_META: Record<string, { label: string; colorClass: string }> = {
  new: { label: 'New', colorClass: 'bg-brand-soft text-brand border-brand-border' },
  open: { label: 'New', colorClass: 'bg-brand-soft text-brand border-brand-border' },
  preparing: { label: 'Preparing', colorClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  ready: { label: 'Ready', colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  served: { label: 'Served', colorClass: 'bg-surface-alt text-ink border-line-strong' },
  billing_pending: { label: 'Bill Pending', colorClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  hold: { label: 'On Hold', colorClass: 'bg-surface-alt text-muted border-line' },
  completed: { label: 'Completed', colorClass: 'bg-surface-alt text-muted border-line' },
  cancelled: { label: 'Cancelled', colorClass: 'bg-red-50 text-red-700 border-red-200' },
};

interface OrdersKotPageProps {
  onOpenOrderInBilling?: (order: ActiveOrder) => void;
}

export function OrdersKotPage({ onOpenOrderInBilling }: OrdersKotPageProps) {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const canCancelOrder = isAdmin || Boolean(actor?.permissions?.canDeleteBills);

  const [sectionTab, setSectionTab] = useState<'kot' | 'bills'>('kot');
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [kotFilter, setKotFilter] = useState<KotFilter>('active');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [printKot, setPrintKot] = useState<ActiveOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<ActiveOrder[]>('/api/orders?limit=200');
      setOrders(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders, syncVersion.orders, syncVersion.tables]);

  const counts = useMemo(() => {
    const isNew = (s: string) => s === 'new' || s === 'open';
    const isActive = (s: string) =>
      ['new', 'open', 'preparing', 'ready', 'served', 'billing_pending'].includes(s);
    return {
      active: orders.filter((o) => isActive(o.status)).length,
      new: orders.filter((o) => isNew(o.status)).length,
      preparing: orders.filter((o) => o.status === 'preparing').length,
      ready: orders.filter((o) => o.status === 'ready').length,
      served: orders.filter((o) => o.status === 'served' || o.status === 'billing_pending').length,
      completed: orders.filter((o) => o.status === 'completed').length,
      cancelled: orders.filter((o) => o.status === 'cancelled').length,
      all: orders.length,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (kotFilter === 'active') {
        if (!['new', 'open', 'preparing', 'ready', 'served', 'billing_pending'].includes(o.status)) {
          return false;
        }
      } else if (kotFilter === 'new') {
        if (o.status !== 'new' && o.status !== 'open') return false;
      } else if (kotFilter === 'preparing') {
        if (o.status !== 'preparing') return false;
      } else if (kotFilter === 'ready') {
        if (o.status !== 'ready') return false;
      } else if (kotFilter === 'served') {
        if (o.status !== 'served' && o.status !== 'billing_pending') return false;
      } else if (kotFilter === 'completed') {
        if (o.status !== 'completed') return false;
      } else if (kotFilter === 'cancelled') {
        if (o.status !== 'cancelled') return false;
      }

      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableName || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        o.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [orders, kotFilter, search]);

  const updateOrderStatus = async (orderId: number, status: string) => {
    setUpdatingId(orderId);
    setError(null);
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setConfirmCancelId(null);
      await loadOrders();
    } catch (err: any) {
      setError(err.message || 'Failed to update order status');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Unified Orders & KOT Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSectionTab('kot')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              sectionTab === 'kot'
                ? 'bg-brand text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line'
            }`}
          >
            Kitchen Orders &amp; KOT ({counts.active} Active)
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('bills')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              sectionTab === 'bills'
                ? 'bg-brand text-white'
                : 'bg-surface-alt text-ink-soft hover:bg-line'
            }`}
          >
            Completed Bills &amp; Receivables
          </button>
        </div>

        {sectionTab === 'kot' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-subtle" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search KOT #, table, item..."
                className="w-full rounded-md border border-line bg-surface-tint py-1.5 pl-8 pr-3 text-xs outline-none focus:border-brand focus:bg-surface"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadOrders()}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        )}
      </div>

      {sectionTab === 'bills' ? (
        <OrderHistoryPage />
      ) : (
        <>
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2.5">
            {(
              [
                ['active', `Active (${counts.active})`],
                ['new', `New (${counts.new})`],
                ['preparing', `Preparing (${counts.preparing})`],
                ['ready', `Ready (${counts.ready})`],
                ['served', `Served (${counts.served})`],
                ['completed', `Completed (${counts.completed})`],
                ['cancelled', `Cancelled (${counts.cancelled})`],
                ['all', `All (${counts.all})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setKotFilter(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  kotFilter === id
                    ? 'bg-espresso text-white'
                    : 'bg-surface-alt text-muted hover:bg-line hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {/* KOT Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-52 animate-pulse rounded-lg border border-line bg-surface" />
              ))}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface py-16 text-center">
              <ChefHat className="mx-auto h-8 w-8 text-line-strong" />
              <p className="mt-2 text-sm font-semibold text-ink-soft">No orders in this status</p>
              <p className="mt-1 text-xs text-subtle">
                Orders saved or sent to KOT from Billing appear here live.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredOrders.map((order) => {
                const meta = STATUS_META[order.status] ?? {
                  label: order.status,
                  colorClass: 'bg-surface-alt text-ink-soft border-line',
                };
                const isNew = order.status === 'new' || order.status === 'open';
                const isPreparing = order.status === 'preparing';
                const isReady = order.status === 'ready';
                const isServed = order.status === 'served' || order.status === 'billing_pending';
                const isTerminal = order.status === 'completed' || order.status === 'cancelled';

                return (
                  <div
                    key={order.id}
                    className="flex flex-col justify-between rounded-lg border border-line bg-surface p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 border-b border-line/60 pb-2.5">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-ink">
                              {order.orderNumber}
                            </span>
                            <span className="text-line-strong">·</span>
                            <span className="text-xs font-bold text-brand">
                              {order.tableName ||
                                (order.orderType === 'delivery' ? 'Delivery' : 'Takeaway')}
                            </span>
                          </div>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                            <Clock className="h-3 w-3" />
                            {formatTimeIST(order.createdAt)} · {order.employeeName}
                            {order.customerName ? ` · ${order.customerName}` : ''}
                          </p>
                        </div>

                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.colorClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>

                      <ul className="my-3 space-y-1.5 text-xs">
                        {order.items.map((it, idx) => (
                          <li key={it.id ?? idx} className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-ink">{it.productName}</p>
                              {Number(it.discountAmount || 0) > 0 && (
                                <p className="text-[11px] font-medium text-emerald-700">
                                  Item Disc: -{formatINR(it.discountAmount)}
                                </p>
                              )}
                              {it.notes && (
                                <p className="text-[11px] italic text-amber-700">Note: {it.notes}</p>
                              )}
                            </div>
                            <span className="shrink-0 font-mono font-bold text-ink-soft tabular-nums">
                              ×{it.quantity}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {order.notes && (
                        <p className="mb-3 rounded bg-surface-tint px-2.5 py-1.5 text-[11px] text-muted">
                          Order Note: {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="border-t border-line/60 pt-3">
                      {(Number(order.discountAmount || 0) > 0 || Number(order.additionalCharges || 0) > 0) && (
                        <div className="mb-1.5 flex flex-wrap gap-3 text-[11px]">
                          {Number(order.discountAmount || 0) > 0 && (
                            <span className="font-medium text-emerald-700">
                              Discount: -{formatINR(order.discountAmount)}
                            </span>
                          )}
                          {Number(order.additionalCharges || 0) > 0 && (
                            <span className="font-medium text-muted">
                              Extra: +{formatINR(order.additionalCharges)}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mb-2.5 flex items-center justify-between text-xs">
                        <span className="text-muted">Order Total</span>
                        <span className="font-mono font-bold text-ink tabular-nums">
                          {formatINR(order.total)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPrintKot(order)}
                          className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-alt"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print KOT
                        </button>
                        {!isTerminal && onOpenOrderInBilling && (
                          <button
                            type="button"
                            onClick={() => onOpenOrderInBilling(order)}
                            className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Billing
                          </button>
                        )}

                        {isNew && (
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={() => void updateOrderStatus(order.id, 'preparing')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            <Flame className="h-3.5 w-3.5" />
                            Start Preparing
                          </button>
                        )}

                        {isPreparing && (
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={() => void updateOrderStatus(order.id, 'ready')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Ready
                          </button>
                        )}

                        {isReady && (
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={() => void updateOrderStatus(order.id, 'served')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                          >
                            <Utensils className="h-3.5 w-3.5" />
                            Mark Served
                          </button>
                        )}

                        {isServed && (
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={() => void updateOrderStatus(order.id, 'completed')}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-espresso px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Complete
                          </button>
                        )}

                        {!isTerminal &&
                          canCancelOrder &&
                          (confirmCancelId === order.id ? (
                            <button
                              type="button"
                              disabled={updatingId === order.id}
                              onClick={() => void updateOrderStatus(order.id, 'cancelled')}
                              className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                            >
                              Confirm Cancel
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(order.id)}
                              className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                              title="Cancel Order"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {printKot && (
            <KotReceiptModal
              order={printKot}
              cafeName={settings?.cafeName}
              paperWidth={settings?.printerPaperWidth}
              onClose={() => setPrintKot(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
