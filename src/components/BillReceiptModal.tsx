import { useEffect } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { formatDateIST, formatINR, formatTimeIST } from '../lib/format.ts';
import { downloadBillPDF } from '../lib/pdf.ts';
import type { Bill, CafeSettings } from '../types.ts';

interface BillReceiptModalProps {
  bill: Bill;
  settings: CafeSettings;
  autoPrint?: boolean;
  onClose: () => void;
}

export function BillReceiptModal({ bill, settings, autoPrint = false, onClose }: BillReceiptModalProps) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoPrint, bill.id]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    void downloadBillPDF(bill, settings);
  };

  const paperWidth = settings.printerPaperWidth || '80mm';
  const modalMaxWidth = paperWidth === 'A4' ? 'max-w-2xl' : 'max-w-md';
  const receiptMaxWidth =
    paperWidth === '58mm'
      ? 'max-w-[235px] p-3.5 text-[11px]'
      : paperWidth === 'A4'
      ? 'max-w-[600px] p-8'
      : 'max-w-[320px] p-5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/60 p-4 backdrop-blur-[2px]">
      <div className={`flex max-h-[92vh] w-full ${modalMaxWidth} flex-col overflow-hidden rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] shadow-2xl`}>
        {/* Action Header */}
        <div className="flex items-center justify-between border-b border-[#E2D6C3] bg-[#EFE7D8] px-4 py-3">
          <div>
            <h3 className="font-serif text-base font-semibold text-[#1F140E]">
              Bill Receipt
            </h3>
            <p className="font-mono text-xs text-[#6E4B37] tabular-nums">
              {bill.billNumber} · {formatDateIST(bill.billedAt)} · {paperWidth}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPDF}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C7B69D] bg-[#FCF9F2] px-3 py-1.5 text-xs font-medium text-[#3B2314] transition-colors hover:bg-[#EFE7D8] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B2314] px-3 py-1.5 text-xs font-medium text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="rounded-lg p-1.5 text-[#5C4435] hover:bg-[#E2D6C3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Thermal Receipt */}
        <div className="overflow-y-auto p-5">
          <div
            id="printable-bill"
            data-paper-width={paperWidth}
            className={`mx-auto w-full ${receiptMaxWidth} rounded-lg border border-dashed border-[#C7B69D] bg-white text-[#1F140E]`}
          >
            {/* Header */}
            <div className="text-center">
              {settings.showLogoOnBill && settings.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt={settings.cafeName}
                  referrerPolicy="no-referrer"
                  className="mx-auto mb-2 h-14 w-auto max-w-[200px] rounded-md object-contain"
                />
              )}
              <h2 className="font-serif text-xl font-bold tracking-wide text-[#1F140E]">
                {settings.cafeName}
              </h2>
              <p className="text-[11px] font-medium text-[#6E4B37]">
                {settings.tagline || 'A Cozy Kingdom of Flavors'}
              </p>
              {settings.address && (
                <p className="mt-1 text-[11px] leading-snug text-[#5C4435]">
                  {settings.address}
                </p>
              )}
              {settings.phone && (
                <p className="text-[11px] text-[#5C4435]">Ph: {settings.phone}</p>
              )}
              {settings.showGstOnBill && settings.gstin && (
                <p className="font-mono text-[10px] text-[#5C4435]">
                  GSTIN: {settings.gstin}
                </p>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-[#C7B69D]" />

            {/* Meta Grid */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Bill No:</span>
                <span className="font-mono font-semibold tabular-nums">
                  {bill.billNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Date &amp; Time:</span>
                <span className="font-mono tabular-nums">
                  {formatDateIST(bill.billedAt)}, {formatTimeIST(bill.billedAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Table:</span>
                <span className="font-medium">{bill.tableName || 'Counter'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Served By:</span>
                <span className="font-medium">{bill.employeeName}</span>
              </div>
              {bill.customerName && (
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Guest:</span>
                  <span className="font-medium">{bill.customerName}</span>
                </div>
              )}
              {bill.customerPhone && (
                <div className="flex justify-between">
                  <span className="text-[#6E4B37]">Contact:</span>
                  <span className="font-mono tabular-nums">{bill.customerPhone}</span>
                </div>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-[#C7B69D]" />

            {/* Items Table */}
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
                {bill.items.map((item) => (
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

            {/* Totals */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-[#5C4435]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(bill.subtotal)}</span>
              </div>
              {Number(bill.discountAmount) > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatINR(bill.discountAmount)}
                  </span>
                </div>
              )}
              {Number(bill.loyaltyDiscountAmount) > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>Loyalty Redeem ({bill.loyaltyPointsRedeemed} pts)</span>
                  <span className="font-mono tabular-nums">
                    -{formatINR(bill.loyaltyDiscountAmount)}
                  </span>
                </div>
              )}
              {Number(bill.taxAmount) > 0 && (
                <div className="flex justify-between text-[#5C4435]">
                  <span>{settings.taxLabel || 'GST'}</span>
                  <span className="font-mono tabular-nums">{formatINR(bill.taxAmount)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-[#1F140E] pt-2 text-sm font-bold text-[#1F140E]">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatINR(bill.totalAmount)}</span>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-[#C7B69D]" />

            {/* Payment Info */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Payment Mode:</span>
                <span className="font-semibold uppercase">{bill.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6E4B37]">Amount Paid:</span>
                <span className="font-mono font-medium tabular-nums">
                  {formatINR(bill.paidAmount)}
                </span>
              </div>
              {Number(bill.outstandingAmount) > 0 && (
                <div className="flex justify-between text-[#B91C1C]">
                  <span>Balance Due:</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatINR(bill.outstandingAmount)}
                  </span>
                </div>
              )}
              {bill.payments && bill.payments.length > 0 && (
                <div className="mt-1.5 rounded bg-[#F6F1E7] p-2 text-[11px]">
                  {bill.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-[#5C4435]">
                      <span>
                        {p.method.toUpperCase()} ({formatTimeIST(p.paidAt)})
                      </span>
                      <span className="font-mono tabular-nums">{formatINR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              {(bill.loyaltyPointsEarned > 0 ||
                bill.loyaltyPointsRedeemed > 0 ||
                (bill.customerPointsBalance !== null &&
                  bill.customerPointsBalance !== undefined)) && (
                <div className="mt-1.5 rounded border border-[#E2D6C3] bg-[#FCF9F2] p-2 text-[11px]">
                  {bill.loyaltyPointsEarned > 0 && (
                    <div className="flex justify-between text-[#15803D]">
                      <span>Loyalty Points Earned:</span>
                      <span className="font-mono font-semibold tabular-nums">
                        +{bill.loyaltyPointsEarned} pts
                      </span>
                    </div>
                  )}
                  {bill.loyaltyPointsRedeemed > 0 && (
                    <div className="flex justify-between text-[#C2410C]">
                      <span>Points Redeemed:</span>
                      <span className="font-mono font-semibold tabular-nums">
                        -{bill.loyaltyPointsRedeemed} pts
                      </span>
                    </div>
                  )}
                  {bill.customerPointsBalance !== null &&
                    bill.customerPointsBalance !== undefined && (
                      <div className="flex justify-between border-t border-[#EFE7D8] pt-1 mt-1 font-semibold text-[#3B2314]">
                        <span>Available Points Balance:</span>
                        <span className="font-mono tabular-nums">
                          {bill.customerPointsBalance} pts
                        </span>
                      </div>
                    )}
                </div>
              )}
              {(bill.customerFavouriteFood ||
                bill.customerLastOrderFood ||
                (bill.tableId != null && (bill.customerId || bill.customerPhone || bill.customerName))) && (
                <div className="mt-1.5 rounded border border-[#E2D6C3] bg-[#FCF9F2] p-2 text-[11px] space-y-0.5">
                  <p className="font-semibold text-[#3B2314]">Customer Taste History</p>
                  <div className="flex justify-between gap-2">
                    <span className="shrink-0 text-[#6E4B37]">Favourite Food:</span>
                    <span className="text-right font-medium text-[#1F140E]">
                      {bill.customerFavouriteFood || 'First Visit'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="shrink-0 text-[#6E4B37]">Last Ordered:</span>
                    <span className="text-right font-medium text-[#1F140E]">
                      {bill.customerLastOrderFood || 'First Visit'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="my-3 border-t border-dashed border-[#C7B69D]" />
            <p className="text-center text-[11px] font-medium text-[#5C4435]">
              {settings.billFooterNote || 'Kiaan · Warm Bites. Cozy Vibes.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
