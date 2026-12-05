import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Gift,
  Plus,
  Search,
  SlidersHorizontal,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatDateTimeIST, formatINR } from '../lib/format.ts';
import type { Bill, Customer, LoyaltyTransaction } from '../types.ts';

interface LoyaltyStats {
  totalMembers: number;
  totalPointsBalance: number;
  totalEarned: number;
  totalRedeemed: number;
}

interface LoyaltyConfig {
  loyaltyEnabled: boolean;
  loyaltyPointsPerBill: number;
  loyaltyMinBillAmount: number;
}

interface CustomerDetailResponse {
  customer: Customer;
  transactions: LoyaltyTransaction[];
  bills: Bill[];
}

export function CustomersPage() {
  const { actor, apiFetch, syncVersion } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stats, setStats] = useState<LoyaltyStats>({
    totalMembers: 0,
    totalPointsBalance: 0,
    totalEarned: 0,
    totalRedeemed: 0,
  });
  const [config, setConfig] = useState<LoyaltyConfig>({
    loyaltyEnabled: true,
    loyaltyPointsPerBill: 5,
    loyaltyMinBillAmount: 150,
  });
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'all' | 'regular' | 'non_regular'>('all');
  const [regularMinVisits, setRegularMinVisits] = useState(3);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Update Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Detail Drawer / Side Panel
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [redeemPoints, setRedeemPoints] = useState('50');
  const [rewardTitle, setRewardTitle] = useState('Complimentary Coffee / Treat');
  const [redeemNotes, setRedeemNotes] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustPoints, setAdjustPoints] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const canAdjust =
    actor?.role === 'admin' ||
    actor?.permissions?.canDiscount ||
    actor?.permissions?.canManageSettings;

  const loadCustomers = useCallback(async () => {
    try {
      const res = await apiFetch<{
        customers: Customer[];
        stats: LoyaltyStats;
        config: LoyaltyConfig;
      }>('/api/loyalty/customers');
      setCustomers(Array.isArray(res?.customers) ? res.customers : []);
      if (res?.stats) setStats(res.stats);
      if (res?.config) setConfig(res.config);
      setSelectedId((prev) => {
        if (prev && res.customers.some((c) => c.id === prev)) return prev;
        return res.customers[0]?.id ?? null;
      });
    } catch (err: any) {
      setError(err.message || 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const loadDetail = useCallback(
    async (id: number | null) => {
      if (!id) {
        setDetail(null);
        return;
      }
      setLoadingDetail(true);
      try {
        const res = await apiFetch<CustomerDetailResponse>(`/api/loyalty/customers/${id}`);
        setDetail(res);
      } catch (err: any) {
        setError(err.message || 'Failed to load customer ledger');
      } finally {
        setLoadingDetail(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers, syncVersion.loyalty, syncVersion.bills, syncVersion.settings]);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId, loadDetail, syncVersion.loyalty, syncVersion.bills]);

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingCustomer(true);
    try {
      const saved = await apiFetch<Customer>('/api/loyalty/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: custName,
          phone: custPhone,
          email: custEmail,
          notes: custNotes,
        }),
      });
      setCustName('');
      setCustPhone('');
      setCustEmail('');
      setCustNotes('');
      setShowAddModal(false);
      setSelectedId(saved.id);
      setNotice(`Customer "${saved.name}" saved.`);
      await Promise.all([loadCustomers(), loadDetail(saved.id)]);
    } catch (err: any) {
      setError(err.message || 'Failed to save customer');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    setNotice(null);
    setRedeeming(true);
    try {
      const pts = Math.floor(Number(redeemPoints || 0));
      await apiFetch(`/api/loyalty/customers/${detail.customer.id}/redeem`, {
        method: 'POST',
        body: JSON.stringify({
          points: pts,
          rewardTitle: rewardTitle.trim() || 'Cafe Reward',
          notes: redeemNotes.trim(),
        }),
      });
      setRedeemNotes('');
      setNotice(`Redeemed ${pts} points for ${detail.customer.name}.`);
      await Promise.all([loadCustomers(), loadDetail(detail.customer.id)]);
    } catch (err: any) {
      setError(err.message || 'Failed to redeem points');
    } finally {
      setRedeeming(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    setNotice(null);
    setAdjusting(true);
    try {
      const pts = Math.trunc(Number(adjustPoints || 0));
      await apiFetch(`/api/loyalty/customers/${detail.customer.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          points: pts,
          reason: adjustReason.trim(),
        }),
      });
      setAdjustPoints('');
      setAdjustReason('');
      setShowAdjust(false);
      setNotice(`Adjusted ${pts > 0 ? `+${pts}` : pts} points for ${detail.customer.name}.`);
      await Promise.all([loadCustomers(), loadDetail(detail.customer.id)]);
    } catch (err: any) {
      setError(err.message || 'Failed to adjust points');
    } finally {
      setAdjusting(false);
    }
  };

  const regularCount = customers.filter((c) => c.visitsCount >= regularMinVisits).length;
  const nonRegularCount = customers.length - regularCount;
  const q = search.trim().toLowerCase();
  const filteredCustomers = customers.filter((c) => {
    const isReg = c.visitsCount >= regularMinVisits;
    if (segmentFilter === 'regular' && !isReg) return false;
    if (segmentFilter === 'non_regular' && isReg) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.favouriteFood || '').toLowerCase().includes(q)
    );
  });

  const presets = [
    { points: 25, title: 'Espresso / Cookie' },
    { points: 50, title: 'Cappuccino / Pastry' },
    { points: 100, title: 'House Special' },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs font-medium text-muted">Total Customers</p>
          <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
            {stats.totalMembers}
          </p>
          <p className="mt-0.5 text-[11px] text-subtle">
            {regularCount} regular · {nonRegularCount} occasional
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs font-medium text-muted">Active Loyalty Balance</p>
          <p className="mt-1 font-mono text-2xl font-bold text-brand tabular-nums">
            {stats.totalPointsBalance} pts
          </p>
          <p className="mt-0.5 text-[11px] text-subtle">
            {config.loyaltyPointsPerBill} pts per {formatINR(config.loyaltyMinBillAmount)}+ bill
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs font-medium text-muted">Lifetime Earned</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            +{stats.totalEarned}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <p className="text-xs font-medium text-muted">Lifetime Redeemed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {stats.totalRedeemed}
          </p>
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

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${customers.length})` },
              { id: 'regular', label: `Regular (${regularCount})` },
              { id: 'non_regular', label: `Occasional (${nonRegularCount})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSegmentFilter(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                segmentFilter === t.id
                  ? 'bg-espresso text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={regularMinVisits}
            onChange={(e) => setRegularMinVisits(Number(e.target.value))}
            className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-medium text-ink-soft"
          >
            <option value={2}>Regular = 2+ visits</option>
            <option value={3}>Regular = 3+ visits</option>
            <option value={5}>Regular = 5+ visits</option>
          </select>
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or phone..."
              className="w-full rounded-md border border-line py-2 pl-8 pr-3 text-xs outline-none focus:border-brand"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Main Directory & Ledger */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-7">
          {loading ? (
            <div className="h-48 animate-pulse rounded-md bg-surface-alt" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Favourite</th>
                    <th className="px-3 py-2.5 text-right">Visits</th>
                    <th className="px-3 py-2.5 text-right">Spent</th>
                    <th className="px-3 py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredCustomers.map((c) => {
                    const selected = c.id === selectedId;
                    const isReg = c.visitsCount >= regularMinVisits;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-brand-soft/60' : 'hover:bg-surface-tint'
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink">{c.name}</span>
                            {isReg && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Regular
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-muted tabular-nums">
                            {c.phone}
                            {c.lastVisitAt ? ` · Last ${formatDateIST(c.lastVisitAt)}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-muted">
                          {c.favouriteFood || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-soft">
                          {c.visitsCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink">
                          {formatINR(c.totalSpent)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-brand">
                          {c.pointsBalance} pts
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCustomers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-muted">
                        No customers match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Customer Loyalty & Ledger */}
        <div className="space-y-4 lg:col-span-5">
          {!selectedId || !detail ? (
            <div className="rounded-lg border border-line bg-surface p-8 text-center">
              <Award className="mx-auto h-8 w-8 text-line-strong" />
              <p className="mt-2 text-sm font-semibold text-ink">
                {loadingDetail ? 'Loading customer details...' : 'Select a Customer'}
              </p>
              <p className="mt-1 text-xs text-muted">
                Click any row to view order insights, redeem points, or inspect their ledger.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-line bg-surface p-5">
                <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
                  <div>
                    <h3 className="text-base font-bold text-ink">{detail.customer.name}</h3>
                    <p className="font-mono text-xs text-muted tabular-nums">
                      {detail.customer.phone}
                      {detail.customer.email ? ` · ${detail.customer.email}` : ''}
                    </p>
                    {detail.customer.notes && (
                      <p className="mt-1 text-[11px] text-muted">{detail.customer.notes}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-medium text-muted">Available</p>
                    <p className="font-mono text-2xl font-bold text-brand tabular-nums">
                      {detail.customer.pointsBalance} pts
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-md bg-surface-tint p-2.5 text-center text-xs">
                  <div>
                    <p className="text-[11px] text-muted">Visits</p>
                    <p className="font-mono font-bold text-ink tabular-nums">
                      {detail.customer.visitsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted">Earned</p>
                    <p className="font-mono font-bold text-emerald-700 tabular-nums">
                      +{detail.customer.lifetimePointsEarned}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted">Redeemed</p>
                    <p className="font-mono font-bold text-amber-700 tabular-nums">
                      {detail.customer.lifetimePointsRedeemed}
                    </p>
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="mt-4">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                    <Gift className="h-3.5 w-3.5" />
                    Redeem Loyalty Reward
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {presets.map((preset) => {
                      const affordable = detail.customer.pointsBalance >= preset.points;
                      return (
                        <button
                          key={preset.points}
                          type="button"
                          disabled={!affordable || !config.loyaltyEnabled}
                          onClick={() => {
                            setRedeemPoints(String(preset.points));
                            setRewardTitle(preset.title);
                          }}
                          className={`rounded-md border p-2 text-left text-[11px] transition-colors ${
                            Number(redeemPoints) === preset.points && affordable
                              ? 'border-brand bg-brand text-white'
                              : 'border-line bg-surface text-ink-soft hover:bg-surface-tint disabled:opacity-45'
                          }`}
                        >
                          <p className="font-mono font-bold tabular-nums">{preset.points} pts</p>
                          <p className="mt-0.5 truncate opacity-90">{preset.title}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <form onSubmit={handleRedeem} className="mt-3 space-y-2.5 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1, detail.customer.pointsBalance)}
                      required
                      value={redeemPoints}
                      onChange={(e) => setRedeemPoints(e.target.value)}
                      className="rounded-md border border-line px-2.5 py-2 font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      required
                      value={rewardTitle}
                      onChange={(e) => setRewardTitle(e.target.value)}
                      placeholder="Reward item"
                      className="col-span-2 rounded-md border border-line px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      redeeming ||
                      !config.loyaltyEnabled ||
                      detail.customer.pointsBalance < Math.max(1, Math.floor(Number(redeemPoints || 0)))
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-md bg-espresso px-4 py-2 font-semibold text-white hover:bg-brand disabled:opacity-45"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    {redeeming ? 'Redeeming...' : `Redeem ${Math.max(0, Math.floor(Number(redeemPoints || 0)))} pts`}
                  </button>
                </form>

                {canAdjust && (
                  <div className="mt-3 border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAdjust((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted hover:text-ink"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      {showAdjust ? 'Hide Manual Adjustment' : 'Manual Points Adjustment'}
                    </button>
                    {showAdjust && (
                      <form onSubmit={handleAdjust} className="mt-2 space-y-2 text-xs">
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            required
                            value={adjustPoints}
                            onChange={(e) => setAdjustPoints(e.target.value)}
                            placeholder="+20 or -10"
                            className="rounded-md border border-line px-2.5 py-1.5 font-mono"
                          />
                          <input
                            type="text"
                            value={adjustReason}
                            onChange={(e) => setAdjustReason(e.target.value)}
                            placeholder="Reason"
                            className="col-span-2 rounded-md border border-line px-2.5 py-1.5"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={adjusting}
                          className="rounded-md border border-line-strong bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-tint"
                        >
                          Apply Adjustment
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-line bg-surface p-5">
                <h4 className="mb-3 text-sm font-bold text-ink">Points Activity</h4>
                <div className="max-h-64 divide-y divide-line/60 overflow-y-auto text-xs">
                  {detail.transactions.map((tx) => (
                    <div key={tx.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{tx.description || tx.type}</p>
                        <p className="font-mono text-[11px] text-subtle tabular-nums">
                          {formatDateTimeIST(tx.createdAt)} · {tx.employeeName}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-bold tabular-nums ${
                          tx.points >= 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                      </span>
                    </div>
                  ))}
                  {detail.transactions.length === 0 && (
                    <p className="py-6 text-center text-muted">No loyalty activity yet.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Customer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/65 p-4">
          <form
            onSubmit={handleSaveCustomer}
            className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-bold text-ink">Add / Update Customer</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded p-1 text-subtle hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Phone Number *</label>
                <input
                  type="tel"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Email</label>
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Notes</label>
                <input
                  type="text"
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  placeholder="Preferences or VIP note"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-md border border-line px-4 py-2 font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {savingCustomer ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
