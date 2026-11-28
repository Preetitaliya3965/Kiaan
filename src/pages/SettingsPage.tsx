import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, Save, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTimeIST, getTodayIST } from '../lib/format.ts';
import type { CafeSettings } from '../types.ts';

export function SettingsPage() {
  const { apiFetch, settings, refreshProfile } = useAuth();
  const [form, setForm] = useState<Partial<CafeSettings>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  // Data Backup & Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    payload: any;
    exportedAt: string;
    counts: {
      bills: number;
      purchases: number;
      expenses: number;
      products: number;
      employees: number;
      tables: number;
      customers: number;
    };
  } | null>(null);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      await refreshProfile();
      setSettingsMsg('Cafe settings saved and synced.');
    } catch (err: any) {
      setSettingsMsg(err.message || 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cafe Identity, GST & Printer Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D6C3] pb-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-[#1F140E]">
              Cafe Profile, Tax &amp; Printer Configuration
            </h2>
            <p className="text-xs text-[#6E4B37]">
              Applied automatically to POS billing, thermal prints, and PDF invoices
            </p>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
          >
            <Save className="h-3.5 w-3.5" />
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        {settingsMsg && (
          <div className="mb-4 rounded-lg border border-[#15803D]/30 bg-[#ECFDF3] px-4 py-2 text-xs font-medium text-[#15803D]">
            {settingsMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-3">
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Cafe Name</label>
            <input
              type="text"
              value={form.cafeName || ''}
              onChange={(e) => setForm({ ...form, cafeName: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Tagline</label>
            <input
              type="text"
              value={form.tagline || ''}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Phone</label>
            <input
              type="text"
              value={form.phone || ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block font-semibold text-[#3B2314]">Address</label>
            <input
              type="text"
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">GSTIN</label>
            <input
              type="text"
              value={form.gstin || ''}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              placeholder="Optional GST Number"
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Tax Label</label>
            <input
              type="text"
              value={form.taxLabel || 'GST'}
              onChange={(e) => setForm({ ...form, taxLabel: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Default Tax Rate (%)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={form.defaultTaxRate || '5'}
              onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Printer Paper Format
            </label>
            <select
              value={form.printerPaperWidth || '80mm'}
              onChange={(e) => setForm({ ...form, printerPaperWidth: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            >
              <option value="80mm">80mm Thermal Roll</option>
              <option value="58mm">58mm Thermal Roll</option>
              <option value="A4">A4 Invoice</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">Bill Prefix</label>
            <input
              type="text"
              value={form.billPrefix || 'KC'}
              onChange={(e) => setForm({ ...form, billPrefix: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono uppercase"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Bill Footer Note
            </label>
            <input
              type="text"
              value={form.billFooterNote || ''}
              onChange={(e) => setForm({ ...form, billFooterNote: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-6 text-xs font-medium text-[#3B2314]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.taxEnabled ?? true}
              onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
              className="accent-[#3B2314]"
            />
            Enable GST / Tax on Bills
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.showLogoOnBill ?? true}
              onChange={(e) => setForm({ ...form, showLogoOnBill: e.target.checked })}
              className="accent-[#3B2314]"
            />
            Show KIAAN CAFE Logo on Printed Bill
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.showGstOnBill ?? true}
              onChange={(e) => setForm({ ...form, showGstOnBill: e.target.checked })}
              className="accent-[#3B2314]"
            />
            Show GSTIN on Printed Bill
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.loyaltyEnabled ?? true}
              onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })}
              className="accent-[#3B2314]"
            />
            Enable Customer Loyalty Points Program
          </label>
        </div>

        {/* Loyalty Program Rules */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E2D6C3] pt-4 text-xs md:grid-cols-3">
          <div>
            <p className="font-serif text-sm font-bold text-[#1F140E]">Loyalty Points Rules</p>
            <p className="mt-0.5 text-[11px] text-[#6E4B37]">
              Customers automatically earn points when their bill meets the minimum amount and can redeem rewards in Loyalty &amp; Rewards.
            </p>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Points Earned per Qualifying Bill
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={form.loyaltyPointsPerBill ?? 5}
              onChange={(e) =>
                setForm({ ...form, loyaltyPointsPerBill: Math.max(0, Math.trunc(Number(e.target.value || 0))) })
              }
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#3B2314]">
              Minimum Bill Amount (₹)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={form.loyaltyMinBillAmount ?? '150'}
              onChange={(e) => setForm({ ...form, loyaltyMinBillAmount: e.target.value })}
              className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono"
            />
          </div>
        </div>
      </form>

      {/* Data Backup & Restore */}
      <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6">
        <div className="mb-4 border-b border-[#E2D6C3] pb-3">
          <h3 className="font-serif text-lg font-bold text-[#1F140E]">
            Data Backup &amp; Restore
          </h3>
          <p className="text-xs text-[#6E4B37]">
            Export a full JSON snapshot of bills, tables, menu, purchases, expenses, and team records, or restore from a saved backup file.
          </p>
        </div>

        {backupStatus && (
          <div
            className={`mb-4 rounded-lg border px-4 py-2.5 text-xs font-medium ${
              backupStatus.type === 'success'
                ? 'border-[#15803D]/30 bg-[#ECFDF3] text-[#15803D]'
                : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#991B1B]'
            }`}
          >
            {backupStatus.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Export */}
          <div className="rounded-xl border border-[#E2D6C3] bg-white p-5">
            <h4 className="font-serif text-base font-bold text-[#1F140E]">
              Export Database Backup
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-[#5C4435]">
              Downloads a complete JSON archive of KIAAN CAFE business records (bills, payments, tables, menu, purchases, expenses, settings, and employee profiles).
            </p>
            <button
              type="button"
              disabled={exportingBackup}
              onClick={async () => {
                setExportingBackup(true);
                setBackupStatus(null);
                try {
                  const snapshot = await apiFetch('/api/backup/export');
                  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
                    type: 'application/json',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `kiaan-cafe-backup-${getTodayIST()}.json`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  setBackupStatus({
                    type: 'success',
                    text: `Backup exported successfully (${snapshot.data?.bills?.length ?? 0} bills, ${snapshot.data?.purchases?.length ?? 0} purchases, ${snapshot.data?.products?.length ?? 0} menu items).`,
                  });
                } catch (err: any) {
                  setBackupStatus({
                    type: 'error',
                    text: err.message || 'Failed to export backup',
                  });
                } finally {
                  setExportingBackup(false);
                }
              }}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2.5 text-xs font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingBackup ? 'Preparing JSON...' : 'Export Backup (.json)'}
            </button>
          </div>

          {/* Import / Restore */}
          <div className="rounded-xl border border-[#E2D6C3] bg-white p-5">
            <h4 className="font-serif text-base font-bold text-[#1F140E]">
              Restore from Backup File
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-[#5C4435]">
              Select a previously exported KIAAN CAFE JSON backup file to preview its contents and restore your database safely inside an atomic transaction.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setBackupStatus(null);
                try {
                  const text = await file.text();
                  const parsed = JSON.parse(text);
                  if (parsed?.app !== 'KIAAN CAFE' || !parsed?.data) {
                    throw new Error('Selected file is not a valid KIAAN CAFE backup JSON.');
                  }
                  setPendingBackup({
                    fileName: file.name,
                    payload: parsed,
                    exportedAt: parsed.exportedAt || '',
                    counts: {
                      bills: Array.isArray(parsed.data.bills) ? parsed.data.bills.length : 0,
                      purchases: Array.isArray(parsed.data.purchases) ? parsed.data.purchases.length : 0,
                      expenses: Array.isArray(parsed.data.expenses) ? parsed.data.expenses.length : 0,
                      products: Array.isArray(parsed.data.products) ? parsed.data.products.length : 0,
                      employees: Array.isArray(parsed.data.employees) ? parsed.data.employees.length : 0,
                      tables: Array.isArray(parsed.data.cafeTables) ? parsed.data.cafeTables.length : 0,
                      customers: Array.isArray(parsed.data.customers) ? parsed.data.customers.length : 0,
                    },
                  });
                } catch (err: any) {
                  setPendingBackup(null);
                  setBackupStatus({
                    type: 'error',
                    text: err.message || 'Could not read JSON backup file',
                  });
                } finally {
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#C7B69D] bg-[#EFE7D8] px-4 py-2.5 text-xs font-semibold text-[#3B2314] transition-colors hover:bg-[#E2D6C3]"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose Backup JSON File
            </button>
          </div>
        </div>

        {/* Inline Restore Preview & Confirmation */}
        {pendingBackup && (
          <div className="mt-5 rounded-xl border border-[#C2410C]/40 bg-[#FFF7ED] p-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-[#C2410C]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Confirm Database Restore
                </div>
                <p className="text-[#3B2314]">
                  File: <span className="font-mono font-semibold">{pendingBackup.fileName}</span>
                  {pendingBackup.exportedAt ? ` · Exported ${formatDateTimeIST(pendingBackup.exportedAt)}` : ''}
                </p>
                <p className="font-mono text-[11px] text-[#5C4435] tabular-nums">
                  {pendingBackup.counts.bills} bills · {pendingBackup.counts.purchases} purchases ·{' '}
                  {pendingBackup.counts.expenses} expenses · {pendingBackup.counts.products} menu items ·{' '}
                  {pendingBackup.counts.tables} tables · {pendingBackup.counts.employees} employees ·{' '}
                  {pendingBackup.counts.customers} loyalty members
                </p>
                <p className="text-[#5C4435]">
                  Restoring will replace all current cafe records with the contents of this backup file across all connected devices.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={restoringBackup}
                  onClick={() => setPendingBackup(null)}
                  className="rounded-lg border border-[#C7B69D] bg-white px-3.5 py-2 font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoringBackup}
                  onClick={async () => {
                    setRestoringBackup(true);
                    setBackupStatus(null);
                    try {
                      const res = await apiFetch<{
                        ok: boolean;
                        restoredCounts: { bills: number; purchases: number; products: number };
                      }>('/api/backup/restore', {
                        method: 'POST',
                        body: JSON.stringify(pendingBackup.payload),
                      });
                      setPendingBackup(null);
                      await refreshProfile();
                      setBackupStatus({
                        type: 'success',
                        text: `Backup restored successfully (${res.restoredCounts.bills} bills, ${res.restoredCounts.purchases} purchases, ${res.restoredCounts.products} menu items).`,
                      });
                    } catch (err: any) {
                      setBackupStatus({
                        type: 'error',
                        text: err.message || 'Failed to restore backup',
                      });
                    } finally {
                      setRestoringBackup(false);
                    }
                  }}
                  className="rounded-lg bg-[#3B2314] px-4 py-2 font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] disabled:opacity-50"
                >
                  {restoringBackup ? 'Restoring...' : 'Confirm & Restore Data'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
