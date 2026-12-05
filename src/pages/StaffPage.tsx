import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, UserCheck, UserX, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR, getDateDaysAgoIST, getTodayIST } from '../lib/format.ts';
import type { Employee, EmployeePermissions } from '../types.ts';

interface EmployeeReportSummary {
  employeeId: number;
  name: string;
  role: string;
  active: boolean;
  billsGenerated: number;
  totalSales: number;
  cashCollected: number;
  upiCollected: number;
  cardCollected?: number;
  totalCollected: number;
}

const emptyPerms: EmployeePermissions = {
  canDiscount: true,
  canDeleteBills: false,
  canManagePurchases: false,
  canViewReports: false,
  canManageSettings: false,
  canManageEmployees: false,
};

export function StaffPage() {
  const { actor, apiFetch, syncVersion } = useAuth();
  const canManage = actor?.role === 'admin' || actor?.permissions?.canManageEmployees;

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summary, setSummary] = useState<EmployeeReportSummary[]>([]);
  const [from, setFrom] = useState(getDateDaysAgoIST(30));
  const [to, setTo] = useState(getTodayIST());

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'staff' | 'admin'>('staff');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [permissions, setPermissions] = useState<EmployeePermissions>(emptyPerms);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [empList, rep] = await Promise.all([
        apiFetch<Employee[]>('/api/employees'),
        apiFetch<{ summary: EmployeeReportSummary[] }>(
          `/api/reports/employees?from=${from}&to=${to}`
        ),
      ]);
      setEmployees(Array.isArray(empList) ? empList : []);
      setSummary(Array.isArray(rep?.summary) ? rep.summary : []);
    } catch (err) {
      console.error('Staff load error:', err);
    }
  }, [apiFetch, from, to]);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion.employees, syncVersion.bills]);

  if (!canManage) {
    return (
      <div className="rounded-lg border border-line bg-surface p-8 text-center">
        <p className="text-sm font-bold text-ink">Staff Management Restricted</p>
        <p className="mt-1 text-xs text-muted">
          Contact Admin to manage staff accounts or view performance reports.
        </p>
      </div>
    );
  }

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRole('staff');
    setPhone('');
    setEmail('');
    setUsername('');
    setPassword('');
    setPermissions(emptyPerms);
    setError(null);
  };

  const handleEdit = (emp: Employee) => {
    setEditingId(emp.id);
    setName(emp.name);
    setRole(emp.role);
    setPhone(emp.phone || '');
    setEmail(emp.email || '');
    setUsername(emp.username || '');
    setPassword('');
    setPermissions(emp.permissions || emptyPerms);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body: any = {
        name,
        role,
        phone,
        email,
        username: username.trim() || null,
        permissions,
      };
      if (password.trim()) body.password = password;
      if (editingId) {
        await apiFetch(`/api/employees/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setNotice(`Updated "${name}".`);
      } else {
        await apiFetch('/api/employees', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setNotice(`Added "${name}" to cafe team.`);
      }
      resetForm();
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to save staff member');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (emp: Employee) => {
    await apiFetch(`/api/employees/${emp.id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !emp.active }),
    });
    await loadData();
  };

  return (
    <div className="space-y-5">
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
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-line bg-surface p-5 lg:col-span-5"
        >
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
            <div>
              <h3 className="text-sm font-bold text-ink">
                {editingId ? 'Edit Staff Member' : 'Add Staff & Login Access'}
              </h3>
              <p className="text-[11px] text-muted">
                Set device username &amp; password or Google email for sign-in
              </p>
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
              <label className="mb-1 block font-semibold text-ink-soft">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Patel"
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
                  className="w-full rounded-md border border-line bg-surface px-3 py-2"
                >
                  <option value="staff">Staff / Cashier</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-md border border-line px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Google Email (optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">Login Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. aarav"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-ink-soft">
                  {editingId ? 'New Password (optional)' : 'Password'}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 4 chars"
                  className="w-full rounded-md border border-line px-3 py-2"
                />
              </div>
            </div>

            {role === 'staff' && (
              <div className="rounded-md border border-line bg-surface-tint p-3 space-y-2">
                <p className="font-semibold text-ink-soft">Staff Permissions</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['canDiscount', 'Apply Discounts'],
                      ['canDeleteBills', 'Issue Refunds'],
                      ['canManagePurchases', 'Manage Inventory'],
                      ['canViewReports', 'View Reports'],
                      ['canManageSettings', 'Manage Menu & Offers'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1.5 text-ink-soft">
                      <input
                        type="checkbox"
                        checked={permissions[key]}
                        onChange={(e) =>
                          setPermissions((p) => ({ ...p, [key]: e.target.checked }))
                        }
                        className="accent-brand"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : editingId ? 'Update Staff Member' : 'Add Staff Member'}
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-7">
          <h3 className="mb-4 text-sm font-bold text-ink">
            Cafe Team ({employees.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Login</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-surface-tint">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-ink">{emp.name}</p>
                      <p className="text-[11px] text-subtle">
                        {emp.phone || emp.email || 'No contact'}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 capitalize text-muted">{emp.role}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-muted">
                      {emp.username ? `${emp.username}${emp.hasPassword ? ' (pwd)' : ''}` : 'Google'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={emp.active ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>
                        {emp.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleEdit(emp)}
                        className="rounded p-1.5 text-ink-soft hover:bg-surface-alt"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(emp)}
                        className="ml-1 rounded p-1.5 hover:bg-surface-alt"
                        title={emp.active ? 'Deactivate' : 'Activate'}
                      >
                        {emp.active ? (
                          <UserX className="h-3.5 w-3.5 text-red-600" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Staff Collection Performance */}
      <div className="rounded-lg border border-line bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Staff Sales &amp; Collection Summary
            </h3>
            <p className="text-xs text-muted">Bills and payment collections handled by each staff member</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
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
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5">Staff Member</th>
                <th className="px-3 py-2.5 text-right">Bills</th>
                <th className="px-3 py-2.5 text-right">Billed Sales</th>
                <th className="px-3 py-2.5 text-right">Cash</th>
                <th className="px-3 py-2.5 text-right">UPI</th>
                <th className="px-3 py-2.5 text-right">Card</th>
                <th className="px-3 py-2.5 text-right">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {summary.map((s) => (
                <tr key={s.employeeId} className="hover:bg-surface-tint">
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    {s.name} <span className="text-[11px] font-normal text-subtle">({s.role})</span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{s.billsGenerated}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(s.totalSales)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatINR(s.cashCollected)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">{formatINR(s.upiCollected)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-brand tabular-nums">{formatINR(s.cardCollected ?? 0)}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(s.totalCollected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
