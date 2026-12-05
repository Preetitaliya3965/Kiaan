import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Printer, Save, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateTimeIST, getTodayIST } from '../lib/format.ts';
import { downloadBillPDF } from '../lib/pdf.ts';
import { ReceiptPrintPortal, triggerThermalPrint } from '../lib/printPortal.ts';
import { ThermalBillReceipt } from '../components/ThermalBillReceipt.tsx';
import type { Bill, CafeSettings } from '../types.ts';

const PAPER_FORMATS = [
  { value: '58mm', title: '58mm Thermal', desc: 'Compact Bluetooth receipt roll' },
  { value: '80mm', title: '80mm Thermal', desc: 'Standard POS counter thermal roll' },
  { value: 'A4', title: 'A4 Invoice', desc: 'Full-page laser / inkjet tax invoice' },
] as const;

export function SettingsPage() {
  const { actor, apiFetch, settings, refreshProfile } = useAuth();
  const canManage = actor?.role === 'admin' || actor?.permissions?.canManageSettings;

  const [tab, setTab] = useState<'general' | 'printer' | 'loyalty' | 'backup'>('general');
  const [form, setForm] = useState<Partial<CafeSettings>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testPrintNotice, setTestPrintNotice] = useState<string | null>(null);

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

  if (!canManage) {
    return (
      <div className="rounded-lg border border-line bg-surface p-8 text-center">
        <p className="text-sm font-bold text-ink">Settings Access Restricted</p>
        <p className="mt-1 text-xs text-muted">
          Contact Admin to modify cafe settings, receipt format, or database backups.
        </p>
      </div>
    );
  }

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
      setSettingsMsg({ type: 'success', text: 'Settings saved and synced across all POS terminals.' });
    } catch (err: any) {
      setSettingsMsg({ type: 'error', text: err.message || 'Failed to save settings' });
    } finally {
      setSavingSettings(false);
    }
  };

  const paperWidth = form.printerPaperWidth || '80mm';
  const taxEnabled = form.taxEnabled ?? true;
  const taxLabel = form.taxLabel || 'GST';
  const cafeName = form.cafeName || 'KIAAN CAFE';
  const billPrefix = (form.billPrefix || 'KC').toUpperCase();
  const sampleNow = new Date().toISOString();
  const sampleTax = taxEnabled ? 17.5 : 0;
  const sampleTotal = 350 + sampleTax;

  const sampleBill: Bill = {
    id: 0,
    billNumber: `${billPrefix}-2026-0101`,
    orderId: null,
    orderType: 'dine_in',
    tableId: 3,
    tableName: 'Table 3',
    customerId: null,
    customerName: 'Aarav Mehta',
    customerPhone: '9876543210',
    employeeId: null,
    employeeName: 'Counter Staff',
    subtotal: '350.00',
    discountAmount: '0.00',
    loyaltyDiscountAmount: '0.00',
    loyaltyPointsEarned: 5,
    loyaltyPointsRedeemed: 0,
    customerPointsBalance: 25,
    taxAmount: sampleTax.toFixed(2),
    totalAmount: sampleTotal.toFixed(2),
    paidAmount: sampleTotal.toFixed(2),
    outstandingAmount: '0.00',
    refundAmount: '0.00',
    paymentMethod: 'upi',
    paymentStatus: 'paid',
    notes: '',
    billedAt: sampleNow,
    items: [
      {
        id: 1,
        billId: 0,
        productId: null,
        productName: 'Classic Hazelnut Cappuccino',
        quantity: 2,
        unitPrice: '120.00',
        taxRate: '5.00',
        taxAmount: '12.00',
        lineTotal: '252.00',
        notes: 'Less sugar',
      },
      {
        id: 2,
        billId: 0,
        productId: null,
        productName: 'Butter Croissant',
        quantity: 1,
        unitPrice: '110.00',
        taxRate: '5.00',
        taxAmount: '5.50',
        lineTotal: '115.50',
        notes: '',
      },
    ],
    payments: [],
  };

  const previewSettingsInfo = {
    cafeName,
    tagline: form.tagline ?? 'A Cozy Kingdom of Flavors',
    address: form.address || '',
    phone: form.phone || '',
    email: form.email || '',
    gstin: form.gstin || '',
    fssaiNumber: form.fssaiNumber || '',
    logoUrl: form.logoUrl || settings?.logoUrl || '/src/assets/images/kiaan_logo.png',
    showLogoOnBill: form.showLogoOnBill ?? true,
    taxLabel,
    showGstOnBill: form.showGstOnBill ?? true,
    billFooterNote: form.billFooterNote || 'Thank You! Visit Again!',
    printerPaperWidth: paperWidth,
  };

  return (
    <div className="space-y-5">
      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'general', label: 'Cafe Profile & Tax' },
              { id: 'printer', label: 'Printer & Receipt Preview' },
              { id: 'loyalty', label: 'Loyalty Rules' },
              { id: 'backup', label: 'Backup & Restore' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-espresso text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'backup' && (
          <button
            type="button"
            disabled={savingSettings}
            onClick={(e) => void handleSaveSettings(e)}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      </div>

      {settingsMsg && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            settingsMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {settingsMsg.text}
        </div>
      )}

      {/* TAB 1: CAFE PROFILE & TAX */}
      {tab === 'general' && (
        <form onSubmit={handleSaveSettings} className="rounded-lg border border-line bg-surface p-6">
          <h3 className="mb-4 border-b border-line pb-3 text-sm font-bold text-ink">
            Cafe Information &amp; GST Configuration
          </h3>
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Cafe Name</label>
              <input
                type="text"
                value={form.cafeName || ''}
                onChange={(e) => setForm({ ...form, cafeName: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Tagline</label>
              <input
                type="text"
                value={form.tagline || ''}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Phone</label>
              <input
                type="text"
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2 font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block font-semibold text-ink-soft">Address</label>
              <input
                type="text"
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Email Address</label>
              <input
                type="email"
                value={form.email || ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="hello@kiaancafe.in"
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">GSTIN</label>
              <input
                type="text"
                value={form.gstin || ''}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="Optional GST Number"
                className="w-full rounded-md border border-line px-3 py-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">FSSAI License No.</label>
              <input
                type="text"
                value={form.fssaiNumber || ''}
                onChange={(e) => setForm({ ...form, fssaiNumber: e.target.value })}
                placeholder="14-digit FSSAI License No."
                className="w-full rounded-md border border-line px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Tax Label</label>
              <input
                type="text"
                value={form.taxLabel || 'GST'}
                onChange={(e) => setForm({ ...form, taxLabel: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Default Tax Rate (%)</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={form.defaultTaxRate || '5'}
                onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">Bill Prefix</label>
              <input
                type="text"
                maxLength={6}
                value={form.billPrefix || 'KC'}
                onChange={(e) => setForm({ ...form, billPrefix: e.target.value.toUpperCase() })}
                className="w-full rounded-md border border-line px-3 py-2 font-mono uppercase"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-6 border-t border-line pt-4 text-xs font-medium text-ink-soft">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
                className="accent-brand"
              />
              Enable GST / Tax on Bills
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.showGstOnBill ?? true}
                onChange={(e) => setForm({ ...form, showGstOnBill: e.target.checked })}
                className="accent-brand"
              />
              Show GSTIN on Printed Bills
            </label>
          </div>
        </form>
      )}

      {/* TAB 2: PRINTER & RECEIPT PREVIEW */}
      {tab === 'printer' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="space-y-5 rounded-lg border border-line bg-surface p-6 xl:col-span-7">
            <h3 className="border-b border-line pb-3 text-sm font-bold text-ink">
              Receipt Paper Format &amp; Display
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PAPER_FORMATS.map((fmt) => {
                const selected = paperWidth === fmt.value;
                return (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setForm({ ...form, printerPaperWidth: fmt.value })}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      selected
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface text-ink hover:bg-surface-tint'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold">{fmt.value}</span>
                      {selected && <Check className="h-4 w-4" />}
                    </div>
                    <p className="mt-1 text-xs font-semibold">{fmt.title}</p>
                    <p className={`mt-0.5 text-[11px] ${selected ? 'text-white/80' : 'text-muted'}`}>
                      {fmt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs font-medium text-ink-soft sm:grid-cols-2">
              <label className="flex items-center gap-2 rounded-md border border-line px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.showLogoOnBill ?? true}
                  onChange={(e) => setForm({ ...form, showLogoOnBill: e.target.checked })}
                  className="accent-brand"
                />
                Show Cafe Logo on Receipt
              </label>
              <label className="flex items-center gap-2 rounded-md border border-line px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.autoPrintOnLaptop ?? false}
                  onChange={(e) => setForm({ ...form, autoPrintOnLaptop: e.target.checked })}
                  className="accent-brand"
                />
                Auto-open Print Dialog on Live Print
              </label>
            </div>

            <div className="text-xs">
              <label className="mb-1 block font-semibold text-ink-soft">Receipt Footer Note</label>
              <input
                type="text"
                value={form.billFooterNote || ''}
                onChange={(e) => setForm({ ...form, billFooterNote: e.target.value })}
                placeholder="Thank you for visiting KIAAN CAFE!"
                className="w-full rounded-md border border-line px-3 py-2"
              />
            </div>
          </div>

          <div className="flex flex-col rounded-lg border border-line bg-surface p-5 xl:col-span-5">
            <div className="mb-3 flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink">Live Preview ({paperWidth})</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadBillPDF(sampleBill, previewSettingsInfo)}
                  className="inline-flex items-center gap-1 rounded border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTestPrintNotice(null);
                    triggerThermalPrint(paperWidth, (reason) => setTestPrintNotice(reason));
                  }}
                  className="inline-flex items-center gap-1 rounded bg-espresso px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand"
                >
                  <Printer className="h-3.5 w-3.5" /> Test Print
                </button>
              </div>
            </div>

            {testPrintNotice && (
              <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>{testPrintNotice}</span>
              </div>
            )}

            <div className="flex flex-1 justify-center overflow-auto rounded-md border border-line bg-canvas p-4">
              <ThermalBillReceipt
                bill={sampleBill}
                settings={previewSettingsInfo}
                paperWidth={paperWidth}
              />
            </div>
            <ReceiptPrintPortal priority="preview" paperWidth={paperWidth}>
              <ThermalBillReceipt
                bill={sampleBill}
                settings={previewSettingsInfo}
                paperWidth={paperWidth}
                forPrint
              />
            </ReceiptPrintPortal>
          </div>
        </div>
      )}

      {/* TAB 3: LOYALTY RULES */}
      {tab === 'loyalty' && (
        <div className="rounded-lg border border-line bg-surface p-6 text-xs space-y-4">
          <h3 className="border-b border-line pb-3 text-sm font-bold text-ink">
            Customer Loyalty Points Configuration
          </h3>
          <label className="flex items-center gap-2 font-semibold text-ink">
            <input
              type="checkbox"
              checked={form.loyaltyEnabled ?? true}
              onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })}
              className="accent-brand"
            />
            Enable Customer Loyalty Points Program
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-xl">
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">
                Points Earned per Qualifying Bill
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.loyaltyPointsPerBill ?? 5}
                onChange={(e) =>
                  setForm({
                    ...form,
                    loyaltyPointsPerBill: Math.max(0, Math.trunc(Number(e.target.value || 0))),
                  })
                }
                className="w-full rounded-md border border-line px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-ink-soft">
                Minimum Bill Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.loyaltyMinBillAmount ?? '150'}
                onChange={(e) => setForm({ ...form, loyaltyMinBillAmount: e.target.value })}
                className="w-full rounded-md border border-line px-3 py-2 font-mono"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BACKUP & RESTORE */}
      {tab === 'backup' && (
        <div className="rounded-lg border border-line bg-surface p-6 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-ink">Database Backup &amp; Restore</h3>
            <p className="text-xs text-muted">
              Export a complete JSON snapshot of bills, tables, menu, inventory, staff, and offers, or restore from a saved file.
            </p>
          </div>

          {backupStatus && (
            <div
              className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
                backupStatus.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {backupStatus.text}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-line p-5">
              <h4 className="text-sm font-bold text-ink">Export Full Backup (.json)</h4>
              <p className="mt-1 text-muted">
                Downloads bills, tables, menu, purchases, expenses, offers, settings, and customer records.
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
                      text: `Backup exported (${snapshot.data?.bills?.length ?? 0} bills, ${snapshot.data?.products?.length ?? 0} menu items).`,
                    });
                  } catch (err: any) {
                    setBackupStatus({ type: 'error', text: err.message || 'Export failed' });
                  } finally {
                    setExportingBackup(false);
                  }
                }}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {exportingBackup ? 'Exporting...' : 'Download JSON Backup'}
              </button>
            </div>

            <div className="rounded-lg border border-line p-5">
              <h4 className="text-sm font-bold text-ink">Restore from Backup File</h4>
              <p className="mt-1 text-muted">
                Select a previously exported KIAAN CAFE JSON backup to preview and restore atomically.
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
                    const parsed = JSON.parse(await file.text());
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
                    setBackupStatus({ type: 'error', text: err.message || 'Could not read backup file' });
                  } finally {
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-md border border-line bg-surface-tint px-4 py-2 font-semibold text-ink hover:bg-surface-alt"
              >
                <Upload className="h-3.5 w-3.5" />
                Choose Backup File
              </button>
            </div>
          </div>

          {pendingBackup && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-amber-800">
                    <AlertTriangle className="h-4 w-4" />
                    Confirm Restore: {pendingBackup.fileName}
                  </div>
                  <p className="font-mono text-[11px] text-muted tabular-nums">
                    {pendingBackup.exportedAt ? `Exported ${formatDateTimeIST(pendingBackup.exportedAt)} · ` : ''}
                    {pendingBackup.counts.bills} bills · {pendingBackup.counts.products} products ·{' '}
                    {pendingBackup.counts.customers} customers
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => setPendingBackup(null)}
                    className="rounded-md border border-line bg-surface px-3 py-1.5 font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={async () => {
                      setRestoringBackup(true);
                      try {
                        await apiFetch('/api/backup/restore', {
                          method: 'POST',
                          body: JSON.stringify(pendingBackup.payload),
                        });
                        setPendingBackup(null);
                        await refreshProfile();
                        setBackupStatus({ type: 'success', text: 'Backup restored successfully.' });
                      } catch (err: any) {
                        setBackupStatus({ type: 'error', text: err.message || 'Restore failed' });
                      } finally {
                        setRestoringBackup(false);
                      }
                    }}
                    className="rounded-md bg-espresso px-4 py-1.5 font-semibold text-white hover:bg-brand"
                  >
                    {restoringBackup ? 'Restoring...' : 'Confirm & Restore'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
