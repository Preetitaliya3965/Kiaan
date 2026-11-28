import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Gift,
  Plus,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTimeIST, formatINR } from '../lib/format.ts';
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

export function LoyaltyPage() {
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Update customer drawer state
  const [showAddForm, setShowAddForm] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Selected customer & detail
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Redeem form state
  const [redeemPoints, setRedeemPoints] = useState('50');
  const [rewardTitle, setRewardTitle] = useState('Complimentary Coffee / Treat');
  const [redeemNotes, setRedeemNotes] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Adjustment form state (admin / manager)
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
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch<{
        customers: Customer[];
        stats: LoyaltyStats;
        config: LoyaltyConfig;
      }>(`/api/loyalty/customers${qs}`);
      setCustomers(res.customers);
      setStats(res.stats);
      setConfig(res.config);
      setSelectedId((prev) => {
        if (prev && res.customers.some((c) => c.id === prev)) return prev;
        return res.customers[0]?.id ?? null;
      });
    } catch (err: any) {
      setError(err.message || 'Failed to load loyalty accounts');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search]);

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
      setShowAddForm(false);
      setSelectedId(saved.id);
      setNotice(`Loyalty member "${saved.name}" saved.`);
      await loadCustomers();
      await loadDetail(saved.id);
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

  const presets = [
    { points: 25, title: 'Artisan Espresso / Cookie' },
    { points: 50, title: 'Cappuccino / Pastry Treat' },
    { points: 100, title: 'House Special / Pizza Treat' },
  ];

  return (
    <div className="space-y-6">
      {/* Program Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <p className="text-xs font-medium text-[#6E4B37]">Loyalty Members</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1F140E] tabular-nums">
            {stats.totalMembers}
          </p>
          <p className="mt-1 text-[11px] text-[#5C4435]">
            Earning {config.loyaltyPointsPerBill} pts on {formatINR(config.loyaltyMinBillAmount)}+ bills
          </p>
        </div>
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <p className="text-xs font-medium text-[#6E4B37]">Active Points Balance</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
            {stats.totalPointsBalance} pts
          </p>
          <p className="mt-1 text-[11px] text-[#5C4435]">
            Available across {stats.totalMembers} {stats.totalMembers === 1 ? 'member' : 'members'}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <p className="text-xs font-medium text-[#6E4B37]">Lifetime Points Earned</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            +{stats.totalEarned}
          </p>
          <p className="mt-1 text-[11px] text-[#5C4435]">Awarded across qualifying bills</p>
        </div>
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <p className="text-xs font-medium text-[#6E4B37]">Lifetime Points Redeemed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#C2410C] tabular-nums">
            {stats.totalRedeemed}
          </p>
          <p className="mt-1 text-[11px] text-[#5C4435]">
            Redeemed for cafe rewards
          </p>
        </div>
      </div>

      {!config.loyaltyEnabled && (
        <div className="rounded-xl border border-[#C2410C]/30 bg-[#FFF7ED] px-4 py-3 text-xs text-[#C2410C]">
          Loyalty point earning and redemptions are currently paused in Settings. Existing member balances remain preserved.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-[#15803D]/30 bg-[#ECFDF3] px-4 py-2.5 text-xs font-medium text-[#15803D]">
          {notice}
        </div>
      )}

      {/* Search & Enroll Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8A6A56]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member by name, phone, or email..."
            className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-9 pr-3 text-xs text-[#1F140E] outline-none focus:border-[#3B2314]"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10]"
        >
          <UserPlus className="h-3.5 w-3.5" />
          {showAddForm ? 'Close Form' : 'Add Loyalty Member'}
        </button>
      </div>

      {/* Add / Enroll Customer Form */}
      {showAddForm && (
        <form
          onSubmit={handleSaveCustomer}
          className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5"
        >
          <h3 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
            Enroll or Update Loyalty Customer
          </h3>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Customer Name *</label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Phone Number *</label>
              <input
                type="tel"
                required
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Email (optional)</label>
              <input
                type="email"
                value={custEmail}
                onChange={(e) => setCustEmail(e.target.value)}
                placeholder="guest@example.com"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Notes (optional)</label>
              <input
                type="text"
                value={custNotes}
                onChange={(e) => setCustNotes(e.target.value)}
                placeholder="Preferred drink, table..."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={savingCustomer}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {savingCustomer ? 'Saving...' : 'Save Member'}
            </button>
          </div>
        </form>
      )}

      {/* Main Two-Column Loyalty Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Customer Balances Directory */}
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-serif text-lg font-bold text-[#1F140E]">
              Customer Loyalty Balances
            </h3>
            <span className="font-mono text-xs text-[#6E4B37] tabular-nums">
              {customers.length} {customers.length === 1 ? 'member' : 'members'}
            </span>
          </div>

          {loading ? (
            <p className="py-12 text-center text-xs text-[#6E4B37]">Loading members...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                    <th className="py-2.5 pr-3">Customer</th>
                    <th className="py-2.5 pr-3 text-right">Visits</th>
                    <th className="py-2.5 pr-3 text-right">Total Spent</th>
                    <th className="py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7D8]">
                  {customers.map((c) => {
                    const selected = c.id === selectedId;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-[#EFE7D8]' : 'hover:bg-[#EFE7D8]/50'
                        }`}
                      >
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-[#1F140E]">{c.name}</p>
                          <p className="font-mono text-[11px] text-[#6E4B37] tabular-nums">
                            {c.phone}
                            {c.email ? ` · ${c.email}` : ''}
                          </p>
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#5C4435]">
                          {c.visitsCount}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-[#1F140E]">
                          {formatINR(c.totalSpent)}
                        </td>
                        <td className="py-3 text-right font-mono font-bold tabular-nums text-[#3B2314]">
                          {c.pointsBalance} pts
                        </td>
                      </tr>
                    );
                  })}
                  {customers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-[#6E4B37]">
                        No loyalty customers yet. Enter a customer phone on any POS bill or add a member above to begin earning points.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Selected Customer Redemption & Ledger */}
        <div className="space-y-5 lg:col-span-5">
          {!selectedId || !detail ? (
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-8 text-center">
              <Award className="mx-auto h-8 w-8 text-[#8A6A56]" />
              <p className="mt-2 font-serif text-base font-semibold text-[#1F140E]">
                {loadingDetail ? 'Loading member details...' : 'Select a Loyalty Member'}
              </p>
              <p className="mt-1 text-xs text-[#6E4B37]">
                Click any customer row to view their points ledger and redeem cafe rewards.
              </p>
            </div>
          ) : (
            <>
              {/* Member Balance & Redeem Card */}
              <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#E2D6C3] pb-4">
                  <div>
                    <h3 className="font-serif text-lg font-bold text-[#1F140E]">
                      {detail.customer.name}
                    </h3>
                    <p className="font-mono text-xs text-[#6E4B37] tabular-nums">
                      {detail.customer.phone}
                      {detail.customer.email ? ` · ${detail.customer.email}` : ''}
                    </p>
                    {detail.customer.notes && (
                      <p className="mt-1 text-[11px] text-[#5C4435]">{detail.customer.notes}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-medium text-[#6E4B37]">Available Balance</p>
                    <p className="font-mono text-2xl font-bold text-[#3B2314] tabular-nums">
                      {detail.customer.pointsBalance} pts
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#EFE7D8]/60 p-3 text-center text-xs">
                  <div>
                    <p className="text-[11px] text-[#6E4B37]">Visits</p>
                    <p className="font-mono font-bold text-[#1F140E] tabular-nums">
                      {detail.customer.visitsCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#6E4B37]">Earned</p>
                    <p className="font-mono font-bold text-[#15803D] tabular-nums">
                      +{detail.customer.lifetimePointsEarned}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#6E4B37]">Redeemed</p>
                    <p className="font-mono font-bold text-[#C2410C] tabular-nums">
                      {detail.customer.lifetimePointsRedeemed}
                    </p>
                  </div>
                </div>

                {/* Quick Reward Presets */}
                <div className="mt-4">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#3B2314]">
                    <Gift className="h-3.5 w-3.5" />
                    Quick Reward Presets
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
                          className={`rounded-lg border p-2 text-left text-[11px] transition-colors ${
                            Number(redeemPoints) === preset.points && affordable
                              ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2]'
                              : 'border-[#D4C4AC] bg-white text-[#3B2314] hover:bg-[#EFE7D8] disabled:opacity-45'
                          }`}
                        >
                          <p className="font-mono font-bold tabular-nums">{preset.points} pts</p>
                          <p className="mt-0.5 line-clamp-2 leading-tight opacity-90">
                            {preset.title}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Redeem Form */}
                <form onSubmit={handleRedeem} className="mt-4 space-y-2.5 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block font-semibold text-[#3B2314]">Points</label>
                      <input
                        type="number"
                        min="1"
                        max={Math.max(1, detail.customer.pointsBalance)}
                        required
                        value={redeemPoints}
                        onChange={(e) => setRedeemPoints(e.target.value)}
                        className="w-full rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-2 font-mono tabular-nums"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="mb-1 block font-semibold text-[#3B2314]">Reward Item / Description</label>
                      <input
                        type="text"
                        required
                        value={rewardTitle}
                        onChange={(e) => setRewardTitle(e.target.value)}
                        placeholder="e.g. Free Cappuccino"
                        className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={redeemNotes}
                    onChange={(e) => setRedeemNotes(e.target.value)}
                    placeholder="Optional note (e.g. Table 2 counter claim)"
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={
                      redeeming ||
                      !config.loyaltyEnabled ||
                      detail.customer.pointsBalance < Math.max(1, Math.floor(Number(redeemPoints || 0)))
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2.5 text-xs font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-50"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    {redeeming
                      ? 'Redeeming...'
                      : `Redeem ${Math.max(0, Math.floor(Number(redeemPoints || 0)))} pts`}
                  </button>
                </form>

                {/* Manual Points Adjustment */}
                {canAdjust && (
                  <div className="mt-4 border-t border-[#E2D6C3] pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAdjust((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6E4B37] hover:text-[#1F140E]"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      {showAdjust ? 'Hide Manual Points Adjustment' : 'Manual Points Adjustment'}
                    </button>
                    {showAdjust && (
                      <form onSubmit={handleAdjust} className="mt-2.5 space-y-2 text-xs">
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            required
                            value={adjustPoints}
                            onChange={(e) => setAdjustPoints(e.target.value)}
                            placeholder="+20 or -10"
                            className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono tabular-nums"
                          />
                          <input
                            type="text"
                            value={adjustReason}
                            onChange={(e) => setAdjustReason(e.target.value)}
                            placeholder="Reason (e.g. Birthday bonus)"
                            className="col-span-2 rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={adjusting}
                          className="rounded-lg border border-[#3B2314] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                        >
                          {adjusting ? 'Applying...' : 'Apply Adjustment'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Points Transaction Ledger */}
              <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
                <h4 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
                  Points Activity Ledger
                </h4>
                <div className="max-h-72 divide-y divide-[#EFE7D8] overflow-y-auto pr-1 text-xs">
                  {detail.transactions.map((tx) => (
                    <div key={tx.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-medium text-[#1F140E]">
                          {tx.description || tx.type.toUpperCase()}
                        </p>
                        <p className="font-mono text-[11px] text-[#6E4B37] tabular-nums">
                          {formatDateTimeIST(tx.createdAt)} · {tx.employeeName}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`font-mono font-bold tabular-nums ${
                            tx.points >= 0 ? 'text-[#15803D]' : 'text-[#C2410C]'
                          }`}
                        >
                          {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                        </p>
                        {Number(tx.amountValue) > 0 && (
                          <p className="font-mono text-[10px] text-[#6E4B37] tabular-nums">
                            {formatINR(tx.amountValue)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                  {detail.transactions.length === 0 && (
                    <p className="py-6 text-center text-[#6E4B37]">
                      No loyalty point transactions recorded for this customer yet.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
