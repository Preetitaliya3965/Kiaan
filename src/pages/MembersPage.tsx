import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, UserCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatINR } from '../lib/format.ts';
import type { Customer } from '../types.ts';

export function MembersPage() {
  const { actor, apiFetch, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const [members, setMembers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'regular' | 'non_regular'>('all');
  const [regularMinVisits, setRegularMinVisits] = useState<number>(3);
  const [search, setSearch] = useState('');

  const loadMembers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ members: Customer[]; defaultRegularMinVisits?: number }>(
        '/api/admin/members'
      );
      setMembers(res.members || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load customer members');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isAdmin]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers, syncVersion.loyalty, syncVersion.bills]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-8 text-center">
        <p className="font-serif text-base font-bold text-[#1F140E]">Admin Access Required</p>
        <p className="mt-1 text-xs text-[#6E4B37]">
          Only administrators can view the Customer Members directory.
        </p>
      </div>
    );
  }

  const regularCount = members.filter((m) => m.visitsCount >= regularMinVisits).length;
  const nonRegularCount = members.length - regularCount;
  const q = search.trim().toLowerCase();
  const filteredMembers = members.filter((m) => {
    const isReg = m.visitsCount >= regularMinVisits;
    if (filter === 'regular' && !isReg) return false;
    if (filter === 'non_regular' && isReg) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.phone.toLowerCase().includes(q) ||
      (m.favouriteFood || '').toLowerCase().includes(q) ||
      (m.lastOrderedFood || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-[#3B2314] p-2.5 text-[#FCF9F2]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-serif text-lg font-bold text-[#1F140E]">
              Customer Members Directory
            </h2>
            <p className="text-xs text-[#6E4B37]">
              View regular and non-regular customers, saved contact numbers, and order history
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadMembers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3.5 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#6E4B37]">
            <Users className="h-3.5 w-3.5" />
            Total Saved Customers
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1F140E] tabular-nums">
            {members.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#15803D]/30 bg-[#ECFDF3] p-5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#15803D]">
            <UserCheck className="h-3.5 w-3.5" />
            Regular Customers ({regularMinVisits}+ visits)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            {regularCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#C2410C]/30 bg-[#FFF7ED] p-5">
          <p className="text-xs font-semibold text-[#C2410C]">
            Non-Regular Customers (&lt; {regularMinVisits} visits)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#C2410C] tabular-nums">
            {nonRegularCount}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All Customers (${members.length})` },
              { id: 'regular', label: `Regular (${regularCount})` },
              { id: 'non_regular', label: `Non-Regular (${nonRegularCount})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                filter === t.id
                  ? 'bg-[#3B2314] text-[#FCF9F2]'
                  : 'bg-[#EFE7D8] text-[#3B2314] hover:bg-[#E2D6C3]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-[#5C4435]">
            <span>Regular threshold:</span>
            <select
              value={regularMinVisits}
              onChange={(e) => setRegularMinVisits(Number(e.target.value))}
              className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1F140E]"
            >
              <option value={2}>2+ visits</option>
              <option value={3}>3+ visits</option>
              <option value={5}>5+ visits</option>
            </select>
          </label>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8A6A56]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, contact, food..."
              className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-[#3B2314]"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Members Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E2D6C3] bg-[#FCF9F2]">
        {loading && members.length === 0 ? (
          <p className="py-12 text-center text-xs text-[#6E4B37]">Loading members...</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2D6C3] bg-[#EFE7D8]/60 text-[11px] font-semibold text-[#6E4B37]">
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Contact No.</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Visits</th>
                <th className="px-4 py-3 text-right">Total Spent</th>
                <th className="px-4 py-3 text-right">Points</th>
                <th className="px-4 py-3">Favourite Food</th>
                <th className="px-4 py-3">Last Ordered</th>
                <th className="px-4 py-3">Last Visit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7D8] bg-white">
              {filteredMembers.map((m) => {
                const isReg = m.visitsCount >= regularMinVisits;
                return (
                  <tr key={m.id} className="hover:bg-[#FCF9F2]">
                    <td className="px-4 py-3 font-semibold text-[#1F140E]">{m.name}</td>
                    <td className="px-4 py-3 font-mono text-[#5C4435] tabular-nums">{m.phone}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${
                          isReg
                            ? 'bg-[#ECFDF3] text-[#15803D]'
                            : 'bg-[#FFF7ED] text-[#C2410C]'
                        }`}
                      >
                        {isReg ? 'Regular' : 'Non-Regular'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      {m.visitsCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatINR(m.totalSpent)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#3B2314] tabular-nums">
                      {m.pointsBalance}
                    </td>
                    <td className="px-4 py-3 text-[#3B2314]">{m.favouriteFood || '—'}</td>
                    <td className="px-4 py-3 text-[#5C4435]">{m.lastOrderedFood || '—'}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#6E4B37] whitespace-nowrap">
                      {m.lastVisitAt ? formatDateIST(m.lastVisitAt) : '—'}
                    </td>
                  </tr>
                );
              })}
              {filteredMembers.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#6E4B37]">
                    No matching customers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
