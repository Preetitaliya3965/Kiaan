import React, { useEffect, useState } from 'react';
import { Check, Download, Printer, RotateCcw, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatINR, formatTimeIST } from '../lib/format.ts';
import { downloadBillPDF } from '../lib/pdf.ts';
import type { Bill, CafeSettings } from '../types.ts';

const PAPER_FORMATS = [
  {
    value: '58mm',
    title: '58mm Thermal Roll',
    desc: 'Compact Bluetooth / mini thermal receipt printer',
  },
  {
    value: '80mm',
    title: '80mm Thermal Roll',
    desc: 'Standard POS counter thermal receipt printer',
  },
  {
    value: 'A4',
    title: 'A4 Full Invoice',
    desc: 'Desktop laser / inkjet full-page tax invoice',
  },
] as const;

export function PrintSettingsPage() {
  const { apiFetch, settings, refreshProfile } = useAuth();
  const [form, setForm] = useState<Partial<CafeSettings>>({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (settings) {
      setForm(settings);
    }
  }, [settings]);

  const paperWidth = form.printerPaperWidth || '80mm';
  const taxEnabled = form.taxEnabled ?? true;
  const taxLabel = form.taxLabel || 'GST';
  const showLogo = form.showLogoOnBill ?? true;
  const showGst = form.showGstOnBill ?? true;
  const cafeName = form.cafeName || 'KIAAN CAFE';
  const tagline = form.tagline ?? 'A Cozy Kingdom of Flavors';
  const address = form.address || '';
  const phone = form.phone || '';
  const gstin = form.gstin || '';
  const billPrefix = (form.billPrefix || 'KC').toUpperCase();
  const footerNote = form.billFooterNote || 'Kiaan · Warm Bites. Cozy Vibes.';

  const sampleNow = new Date().toISOString();
  const sampleTax = taxEnabled ? 17.5 : 0;
  const sampleTotal = 350 + sampleTax;

  const sampleBill: Bill = {
    id: 0,
    billNumber: `${billPrefix}-2026-0101`,
    orderId: null,
    tableId: null,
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
        productName: 'Classic Cappuccino',
        quantity: 2,
        unitPrice: '120.00',
        taxRate: '5.00',
        taxAmount: '12.00',
        lineTotal: '240.00',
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
        lineTotal: '110.00',
        notes: '',
      },
    ],
    payments: [
      {
        id: 1,
        billId: 0,
        amount: sampleTotal.toFixed(2),
        method: 'upi',
        reference: '',
        collectedByEmployeeId: null,
        collectedByName: 'Counter Staff',
        notes: '',
        paidAt: sampleNow,
      },
    ],
  };

  const previewSettingsInfo = {
    cafeName,
    tagline,
    address,
    phone,
    email: form.email || '',
    gstin,
    logoUrl: form.logoUrl || settings?.logoUrl || '/src/assets/images/kiaan_logo.png',
    showLogoOnBill: showLogo,
    taxLabel,
    showGstOnBill: showGst,
    billFooterNote: footerNote,
    printerPaperWidth: paperWidth,
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          printerPaperWidth: paperWidth,
          autoPrintOnLaptop: Boolean(form.autoPrintOnLaptop),
          billPrefix,
          billFooterNote: footerNote,
          showLogoOnBill: showLogo,
          showGstOnBill: showGst,
          taxEnabled,
          taxLabel,
          cafeName,
          tagline,
          phone,
          address,
          gstin,
        }),
      });
      await refreshProfile();
      setStatusMsg({
        type: 'success',
        text: `Print settings saved (${paperWidth} format) and synced across devices.`,
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'Failed to save print settings',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetChanges = () => {
    if (settings) {
      setForm(settings);
      setStatusMsg(null);
    }
  };

  const previewWidthClass =
    paperWidth === '58mm'
      ? 'max-w-[235px] p-3.5 text-[11px]'
      : paperWidth === 'A4'
      ? 'max-w-full p-7'
      : 'max-w-[320px] p-5';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Print Configuration Form */}
        <form
          onSubmit={handleSave}
          className="space-y-6 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6 xl:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D6C3] pb-4">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#1F140E]">
                Printer &amp; Receipt Configuration
              </h2>
              <p className="text-xs text-[#6E4B37]">
                Customize bill paper width, receipt header details, GST display, footer note, and auto-print behavior.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetChanges}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3 py-2 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#2C1A10] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Print Settings'}
              </button>
            </div>
          </div>

          {statusMsg && (
            <div
              className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
                statusMsg.type === 'success'
                  ? 'border-[#15803D]/30 bg-[#ECFDF3] text-[#15803D]'
                  : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* Paper Size Selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-[#3B2314]">
              Printer Paper Format
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PAPER_FORMATS.map((fmt) => {
                const selected = paperWidth === fmt.value;
                return (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setForm({ ...form, printerPaperWidth: fmt.value })}
                    className={`relative rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2] shadow-sm'
                        : 'border-[#D4C4AC] bg-white text-[#1F140E] hover:bg-[#EFE7D8]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold">{fmt.value}</span>
                      {selected && <Check className="h-4 w-4 text-[#FCF9F2]" />}
                    </div>
                    <p
                      className={`mt-1 text-xs font-semibold ${
                        selected ? 'text-[#FCF9F2]' : 'text-[#3B2314]'
                      }`}
                    >
                      {fmt.title}
                    </p>
                    <p
                      className={`mt-0.5 text-[11px] leading-snug ${
                        selected ? 'text-[#E2D6C3]' : 'text-[#6E4B37]'
                      }`}
                    >
                      {fmt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="rounded-xl border border-[#E2D6C3] bg-white p-4">
            <h3 className="mb-3 font-serif text-sm font-bold text-[#1F140E]">
              Receipt Display &amp; Printing Options
            </h3>
            <div className="grid grid-cols-1 gap-3 text-xs font-medium text-[#3B2314] sm:grid-cols-2">
              <label className="flex items-center gap-2.5 rounded-lg border border-[#EFE7D8] bg-[#FCF9F2] px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) => setForm({ ...form, showLogoOnBill: e.target.checked })}
                  className="accent-[#3B2314]"
                />
                Show Cafe Logo on Printed Bill
              </label>

              <label className="flex items-center gap-2.5 rounded-lg border border-[#EFE7D8] bg-[#FCF9F2] px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={showGst}
                  onChange={(e) => setForm({ ...form, showGstOnBill: e.target.checked })}
                  className="accent-[#3B2314]"
                />
                Show GSTIN on Printed Bill
              </label>

              <label className="flex items-center gap-2.5 rounded-lg border border-[#EFE7D8] bg-[#FCF9F2] px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={taxEnabled}
                  onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
                  className="accent-[#3B2314]"
                />
                Include GST / Tax Line on Bills
              </label>

              <label className="flex items-center gap-2.5 rounded-lg border border-[#EFE7D8] bg-[#FCF9F2] px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={form.autoPrintOnLaptop ?? false}
                  onChange={(e) => setForm({ ...form, autoPrintOnLaptop: e.target.checked })}
                  className="accent-[#3B2314]"
                />
                Auto-open Print Dialog on Live Print
              </label>
            </div>
          </div>

          {/* Receipt Header & Footer Content */}
          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Cafe Name on Bill
              </label>
              <input
                type="text"
                value={form.cafeName || ''}
                onChange={(e) => setForm({ ...form, cafeName: e.target.value })}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Tagline on Bill
              </label>
              <input
                type="text"
                value={form.tagline || ''}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Phone Number on Bill
              </label>
              <input
                type="text"
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#3B2314]">Bill Number Prefix</label>
              <input
                type="text"
                maxLength={6}
                value={form.billPrefix || 'KC'}
                onChange={(e) => setForm({ ...form, billPrefix: e.target.value.toUpperCase() })}
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono uppercase"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block font-semibold text-[#3B2314]">
                Address on Bill
              </label>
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

            <div className="md:col-span-2">
              <label className="mb-1 block font-semibold text-[#3B2314]">Bill Footer Note</label>
              <input
                type="text"
                value={form.billFooterNote || ''}
                onChange={(e) => setForm({ ...form, billFooterNote: e.target.value })}
                placeholder="Thank you for visiting! Visit again."
                className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
              />
            </div>
          </div>
        </form>

        {/* Right: Live Bill Preview & Test Print */}
        <div className="flex flex-col rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-6 xl:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D6C3] pb-3">
            <div>
              <h3 className="font-serif text-base font-bold text-[#1F140E]">
                Live Bill Preview ({paperWidth})
              </h3>
              <p className="text-[11px] text-[#6E4B37]">
                Reflects unsaved edits instantly so you can verify layout before saving.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void downloadBillPDF(sampleBill, previewSettingsInfo)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-white px-3 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
              >
                <Download className="h-3.5 w-3.5" />
                Sample PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-3 py-1.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
              >
                <Printer className="h-3.5 w-3.5" />
                Test Print
              </button>
            </div>
          </div>

          <div className="flex flex-1 items-start justify-center rounded-xl border border-[#E2D6C3] bg-[#F6F1E7] p-4">
            <div
              id="printable-bill"
              data-paper-width={paperWidth}
              className={`mx-auto w-full ${previewWidthClass} rounded-lg border border-dashed border-[#C7B69D] bg-white text-[#1F140E] shadow-xs`}
            >
              <div className="text-center">
                {showLogo && previewSettingsInfo.logoUrl && (
                  <img
                    src={previewSettingsInfo.logoUrl}
                    alt={cafeName}
                    referrerPolicy="no-referrer"
                    className="mx-auto mb-2 h-14 w-auto max-w-[180px] rounded-md object-contain"
                  />
                )}
                <h4 className="font-serif text-lg font-bold tracking-wide text-[#1F140E]">
                  {cafeName}
                </h4>
                {tagline && (
                  <p className="text-[11px] font-medium text-[#6E4B37]">{tagline}</p>
                )}
                {address && (
                  <p className="mt-1 text-[11px] leading-snug text-[#5C4435]">{address}</p>
                )}
                {phone && <p className="text-[11px] text-[#5C4435]">Ph: {phone}</p>}
                {showGst && gstin && (
                  <p className="font-mono text-[10px] text-[#5C4435]">GSTIN: {gstin}</p>
                )}
              </div>

              <div className="my-3 border-t border-dashed border-[#C7B69D]" />

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Bill No:</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {sampleBill.billNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Date &amp; Time:</span>
                  <span className="font-mono tabular-nums">
                    {formatDateIST(sampleNow)}, {formatTimeIST(sampleNow)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Table:</span>
                  <span className="font-medium">{sampleBill.tableName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Guest:</span>
                  <span className="font-medium">{sampleBill.customerName}</span>
                </div>
              </div>

              <div className="my-3 border-t border-dashed border-[#C7B69D]" />

              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#5C4435]">
                    <th className="pb-1.5 text-left">Item</th>
                    <th className="pb-1.5 text-right">Qty</th>
                    <th className="pb-1.5 text-right">Rate</th>
                    <th className="pb-1.5 text-right">Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F6F1E7]">
                  {sampleBill.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-1.5 pr-2">
                        <div className="font-medium text-[#1F140E]">{item.productName}</div>
                        {item.notes && (
                          <div className="text-[10px] italic text-[#6E4B37]">
                            Note: {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums">
                        {Number(item.unitPrice).toFixed(0)}
                      </td>
                      <td className="py-1.5 text-right font-mono font-medium tabular-nums">
                        {Number(item.lineTotal).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="my-3 border-t border-dashed border-[#C7B69D]" />

              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-[#5C4435]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(sampleBill.subtotal)}</span>
                </div>
                {taxEnabled && (
                  <div className="flex justify-between text-[#5C4435]">
                    <span>{taxLabel}</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(sampleBill.taxAmount)}
                    </span>
                  </div>
                )}
                <div className="mt-2 flex justify-between border-t border-[#1F140E] pt-2 text-sm font-bold text-[#1F140E]">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(sampleBill.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="my-3 border-t border-dashed border-[#C7B69D]" />

              <p className="text-center text-[11px] font-medium text-[#5C4435]">
                {footerNote}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
