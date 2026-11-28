import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, UserCheck, UserX, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  formatDateTimeIST,
  formatINR,
  getDateDaysAgoIST,
  getTodayIST,
} from '../lib/format.ts';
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
  totalCollected: number;
}

interface EmployeeReportBill {
  id: number;
  billNumber: string;
  billedAt: string;
  tableName: string;
  employeeName: string;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: string;
}

const emptyPerms: EmployeePermissions = {
  canDiscount: true,
  canDeleteBills: false,
  canManagePurchases: false,
  canViewReports: false,
  canManageSettings: false,
  canManageEmployees: false,
};

export function EmployeesPage() {
  const { apiFetch, syncVersion } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summary, setSummary] = useState<EmployeeReportSummary[]>([]);
  const [billAudit, setBillAudit] = useState<EmployeeReportBill[]>([]);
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

  const loadData = useCallback(async () => {
    try {
      const [empList, rep] = await Promise.all([
        apiFetch<Employee[]>('/api/employees'),
        apiFetch<{ summary: EmployeeReportSummary[]; bills: EmployeeReportBill[] }>(
          `/api/reports/employees?from=${from}&to=${to}`
        ),
      ]);
      setEmployees(empList);
      setSummary(rep.summary);
      setBillAudit(rep.bills);
    } catch (err) {
      console.error('Employees load error:', err);
    }
  }, [apiFetch, from, to]);

  useEffect(() => {
    loadData();
  }, [loadData, syncVersion.employees, syncVersion.bills]);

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
    try {
      const body: any = {
        name,
        role,
        phone,
        email,
        username: username.trim() || null,
        permissions,
      };
      if (password.trim()) {
        body.password = password;
      }
      if (editingId) {
        await apiFetch(`/api/employees/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await apiFetch('/api/employees', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      resetForm();
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to save employee');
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Add / Edit Employee Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-5"
        >
          <div className="mb-4 flex items-center justify-between border-b border-[#E2D6C3] pb-3">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#1F140E]">
                {editingId ? 'Edit Employee' : 'Add Employee & Mobile Credentials'}
              </h2>
              <p className="text-xs text-[#6E4B37]">
                Staff can use their username &amp; password on the authorized mobile phone
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg p-1.5 text-[#5C4435] hover:bg-[#EFE7D8]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {error && (
            <div className="mb-3 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Patel"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                >
                  <option value="staff">Staff / Cashier</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 ..."
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Google Email (optional, for Google Sign-In)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  Device Login Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. aarav"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#3B2314]">
                  {editingId ? 'New Password (optional)' : 'Device Password'}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
              </div>
            </div>

            {role === 'staff' && (
              <div className="rounded-lg border border-[#E2D6C3] bg-[#EFE7D8]/50 p-3 space-y-2">
                <p className="font-semibold text-[#3B2314]">Staff Permissions</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['canDiscount', 'Apply Discounts'],
                      ['canDeleteBills', 'Issue Bill Refunds'],
                      ['canManagePurchases', 'Manage Purchases'],
                      ['canViewReports', 'View P&L Reports'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1.5 text-[#3B2314]">
                      <input
                        type="checkbox"
                        checked={permissions[key]}
                        onChange={(e) =>
                          setPermissions((p) => ({ ...p, [key]: e.target.checked }))
                        }
                        className="accent-[#3B2314]"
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
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2.5 text-sm font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Saving...' : editingId ? 'Update Employee' : 'Add Employee'}
            </button>
          </div>
        </form>

        {/* Employee Directory */}
        <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5 lg:col-span-7">
          <h3 className="mb-4 font-serif text-lg font-bold text-[#1F140E]">
            Cafe Team ({employees.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Login ID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE7D8]">
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#1F140E]">{emp.name}</p>
                      <p className="text-[11px] text-[#6E4B37]">
                        {emp.phone || emp.email || 'No contact'}
                      </p>
                    </td>
                    <td className="py-3 pr-3 capitalize">{emp.role}</td>
                    <td className="py-3 pr-3 font-mono text-[11px]">
                      {emp.username ? `${emp.username}${emp.hasPassword ? ' (pwd set)' : ''}` : 'Google only'}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`font-semibold ${
                          emp.active ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {emp.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleEdit(emp)}
                        className="rounded p-1.5 text-[#3B2314] hover:bg-[#EFE7D8]"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(emp)}
                        className="ml-1 rounded p-1.5 text-[#5C4435] hover:bg-[#EFE7D8]"
                        title={emp.active ? 'Deactivate' : 'Activate'}
                      >
                        {emp.active ? (
                          <UserX className="h-3.5 w-3.5 text-[#B91C1C]" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5 text-[#15803D]" />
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

      {/* Employee-wise Sales & Collection Report */}
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-bold text-[#1F140E]">
              Employee-Wise Sales &amp; Collection Report
            </h3>
            <p className="text-xs text-[#6E4B37]">
              Identify which employee generated and collected every bill
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
            />
            <span>to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                <th className="py-2 pr-3">Employee Name</th>
                <th className="py-2 pr-3 text-right">Bills Handled</th>
                <th className="py-2 pr-3 text-right">Total Sales</th>
                <th className="py-2 pr-3 text-right">Cash Collected</th>
                <th className="py-2 pr-3 text-right">UPI Collected</th>
                <th className="py-2 text-right">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7D8]">
              {summary.map((s) => (
                <tr key={s.employeeId}>
                  <td className="py-3 pr-3 font-semibold text-[#1F140E]">
                    {s.name} <span className="text-[11px] font-normal text-[#6E4B37]">({s.role})</span>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums">
                    {s.billsGenerated}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono font-bold tabular-nums">
                    {formatINR(s.totalSales)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums">
                    {formatINR(s.cashCollected)}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-[#15803D] tabular-nums">
                    {formatINR(s.upiCollected)}
                  </td>
                  <td className="py-3 text-right font-mono font-bold tabular-nums">
                    {formatINR(s.totalCollected)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Bill-by-Bill Attribution Audit */}
        <h4 className="mt-6 mb-3 font-serif text-sm font-bold text-[#1F140E]">
          Bill Attribution Audit ({billAudit.length})
        </h4>
        <div className="max-h-72 overflow-y-auto overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                <th className="py-2 pr-3">Bill #</th>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Table</th>
                <th className="py-2 pr-3">Date &amp; Time</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3 text-right">Total</th>
                <th className="py-2 text-right">Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7D8]">
              {billAudit.map((b) => (
                <tr key={b.id}>
                  <td className="py-2 pr-3 font-mono font-semibold tabular-nums">
                    {b.billNumber}
                  </td>
                  <td className="py-2 pr-3 font-medium">{b.employeeName}</td>
                  <td className="py-2 pr-3">{b.tableName}</td>
                  <td className="py-2 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                    {formatDateTimeIST(b.billedAt)}
                  </td>
                  <td className="py-2 pr-3 uppercase">{b.paymentMethod}</td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums">
                    {formatINR(b.totalAmount)}
                  </td>
                  <td className="py-2 text-right font-mono font-semibold tabular-nums">
                    {formatINR(b.paidAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
