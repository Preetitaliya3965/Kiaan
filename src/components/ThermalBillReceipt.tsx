import { formatDateIST, formatINR, formatTimeIST } from '../lib/format.ts';
import { normalizePaperWidth } from '../lib/printPortal.ts';
import type { ActiveOrder, Bill, CafeSettings } from '../types.ts';

export function resolveOrderTypeLabel(bill: Pick<Bill, 'orderType' | 'tableId' | 'tableName'>): string {
  const raw = (bill.orderType || '').toLowerCase();
  if (raw === 'dine_in' || raw === 'dine-in') return 'Dine-In';
  if (raw === 'delivery') return 'Delivery';
  if (raw === 'takeaway') return 'Takeaway';
  if (bill.tableId != null) return 'Dine-In';
  if (/delivery/i.test(bill.tableName || '')) return 'Delivery';
  return 'Takeaway';
}

export function resolveTableDisplay(bill: Pick<Bill, 'tableId' | 'tableName'>): string | null {
  const name = (bill.tableName || '').trim();
  if (!name) return null;
  if (bill.tableId != null) return name;
  if (/^(counter\s*\/\s*takeaway|takeaway|delivery|counter)$/i.test(name)) {
    return null;
  }
  return name;
}

export function computeGstSplit(bill: Pick<Bill, 'taxAmount' | 'items'>): {
  totalTax: number;
  cgst: number;
  sgst: number;
  cgstLabel: string;
  sgstLabel: string;
} {
  const totalTax = Math.max(0, Math.round(Number(bill.taxAmount || 0) * 100) / 100);
  const cgst = Math.round((totalTax / 2) * 100) / 100;
  const sgst = Math.round((totalTax - cgst) * 100) / 100;

  const nonZeroRates = Array.from(
    new Set(
      (bill.items || [])
        .map((it) => Number(it.taxRate || 0))
        .filter((r) => Number.isFinite(r) && r > 0)
    )
  );

  if (nonZeroRates.length === 1) {
    const half = Number((nonZeroRates[0] / 2).toFixed(2));
    return {
      totalTax,
      cgst,
      sgst,
      cgstLabel: `CGST (${half}%)`,
      sgstLabel: `SGST (${half}%)`,
    };
  }

  return {
    totalTax,
    cgst,
    sgst,
    cgstLabel: 'CGST',
    sgstLabel: 'SGST',
  };
}

export function formatPaymentMethodLabel(method: string): string {
  const m = (method || '').toLowerCase();
  if (m === 'cash') return 'Cash';
  if (m === 'upi') return 'UPI';
  if (m === 'card') return 'Card';
  if (m === 'split') return 'Split Payment';
  if (m === 'credit') return 'Credit / Due';
  return method ? method.toUpperCase() : 'Cash';
}

export function formatPaymentStatusLabel(status: string): string {
  const s = (status || '').toLowerCase();
  if (s === 'paid') return 'Paid';
  if (s === 'partial') return 'Partial';
  if (s === 'unpaid') return 'Unpaid';
  return status || 'Paid';
}

interface ThermalBillReceiptProps {
  bill: Bill;
  settings: Partial<CafeSettings>;
  paperWidth?: string;
  forPrint?: boolean;
}

export function ThermalBillReceipt({
  bill,
  settings,
  paperWidth,
  forPrint = false,
}: ThermalBillReceiptProps) {
  const paper = normalizePaperWidth(paperWidth || settings.printerPaperWidth);
  const is58 = paper === '58mm';
  const isA4 = paper === 'A4';

  const cafeName = (settings.cafeName || 'KIAAN CAFE').trim();
  const address = (settings.address || '').trim();
  const phone = (settings.phone || '').trim();
  const gstin = (settings.gstin || '').trim();
  const fssai = (settings.fssaiNumber || '').trim();
  const email = (settings.email || '').trim();
  const showGst = settings.showGstOnBill !== false;
  const showLogo = settings.showLogoOnBill === true && Boolean(settings.logoUrl);

  const orderTypeLabel = resolveOrderTypeLabel(bill);
  const tableDisplay = resolveTableDisplay(bill);
  const { totalTax, cgst, sgst, cgstLabel, sgstLabel } = computeGstSplit(bill);
  const discountAmt = Math.max(0, Number(bill.discountAmount || 0));
  const loyaltyDiscountAmt = Math.max(0, Number(bill.loyaltyDiscountAmount || 0));
  const extraCharges = Math.max(0, Number(bill.additionalCharges || 0));
  const outstandingAmt = Math.max(0, Number(bill.outstandingAmount || 0));
  const footerNote = (settings.billFooterNote || '').trim();

  // Screen preview uses readable proportions; forPrint uses exact physical mm dimensions
  const containerClass = forPrint
    ? 'bg-white text-black'
    : is58
    ? 'mx-auto w-[256px] max-w-full rounded border border-dashed border-neutral-300 bg-white px-3 py-3.5 text-[10.5px] leading-[1.38] text-black shadow-xs'
    : isA4
    ? 'mx-auto w-full max-w-[620px] rounded border border-dashed border-neutral-300 bg-white p-7 text-[12.5px] leading-[1.45] text-black shadow-xs'
    : 'mx-auto w-[332px] max-w-full rounded border border-dashed border-neutral-300 bg-white px-4 py-4.5 text-[12px] leading-[1.42] text-black shadow-xs';

  const printInlineStyle = forPrint
    ? is58
      ? {
          width: '58mm',
          maxWidth: '58mm',
          padding: '2mm 2.5mm',
          fontSize: '9px',
          lineHeight: 1.35,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
      : isA4
      ? {
          width: '100%',
          maxWidth: '185mm',
          margin: '0 auto',
          padding: '4mm',
          fontSize: '12px',
          lineHeight: 1.45,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
      : {
          width: '80mm',
          maxWidth: '80mm',
          padding: '3mm 3.5mm',
          fontSize: '10.5px',
          lineHeight: 1.4,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
    : undefined;

  const colWidths = is58
    ? { qty: '11%', item: '44%', price: '22%', amount: '23%' }
    : isA4
    ? { qty: '9%', item: '55%', price: '18%', amount: '18%' }
    : { qty: '11%', item: '47%', price: '20%', amount: '22%' };

  const sepClass = 'my-2 border-t border-dashed border-neutral-500';
  const subtleTextClass = forPrint ? 'text-black' : 'text-neutral-700';

  return (
    <div
      id={forPrint ? undefined : 'printable-bill'}
      data-paper-width={paper}
      style={printInlineStyle}
      className={`box-border font-sans antialiased ${containerClass}`}
    >
      {/* 1. RECEIPT HEADER (Centered) */}
      <div className="text-center">
        {showLogo && settings.logoUrl && (
          <img
            src={settings.logoUrl}
            alt={cafeName}
            referrerPolicy="no-referrer"
            className={`mx-auto mb-1.5 w-auto object-contain ${
              is58 ? 'h-9 max-w-[110px]' : isA4 ? 'h-14 max-w-[200px]' : 'h-11 max-w-[150px]'
            }`}
          />
        )}
        <h2
          className={`font-extrabold uppercase tracking-wider text-black ${
            is58 ? 'text-[13px]' : isA4 ? 'text-[20px]' : 'text-[16px]'
          }`}
        >
          {cafeName}
        </h2>
        {address && (
          <p className={`mt-1 whitespace-pre-line break-words ${is58 ? 'text-[9px]' : 'text-[10.5px]'} ${subtleTextClass}`}>
            {address}
          </p>
        )}
        {phone && (
          <p className={`mt-0.5 font-mono tabular-nums ${is58 ? 'text-[9px]' : 'text-[10.5px]'} ${subtleTextClass}`}>
            Ph: {phone}
          </p>
        )}
        {showGst && gstin && (
          <p className={`mt-0.5 font-mono tabular-nums ${is58 ? 'text-[8.5px]' : 'text-[10px]'} ${subtleTextClass}`}>
            GSTIN: {gstin}
          </p>
        )}
        {fssai && (
          <p className={`mt-0.5 font-mono tabular-nums ${is58 ? 'text-[8.5px]' : 'text-[10px]'} ${subtleTextClass}`}>
            FSSAI Lic. No: {fssai}
          </p>
        )}
        {email && (
          <p className={`mt-0.5 break-all ${is58 ? 'text-[8.5px]' : 'text-[10px]'} ${subtleTextClass}`}>
            Email: {email}
          </p>
        )}
      </div>

      <div className={sepClass} />

      {/* 2. BILL INFORMATION */}
      <div className="space-y-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Bill No:</span>
          <span className="font-mono font-bold tabular-nums text-right text-black">
            {bill.billNumber}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Date:</span>
          <span className="font-mono tabular-nums text-right text-black">
            {formatDateIST(bill.billedAt)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Time:</span>
          <span className="font-mono tabular-nums text-right text-black">
            {formatTimeIST(bill.billedAt)}
          </span>
        </div>
        {tableDisplay && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>Table No:</span>
            <span className="font-semibold text-right text-black">{tableDisplay}</span>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Order Type:</span>
          <span className="font-semibold text-right text-black">{orderTypeLabel}</span>
        </div>
        {bill.customerName && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>Customer:</span>
            <span className="max-w-[65%] break-words text-right font-medium text-black">
              {bill.customerName}
            </span>
          </div>
        )}
        {bill.customerPhone && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>Mobile:</span>
            <span className="font-mono tabular-nums text-right text-black">
              {bill.customerPhone}
            </span>
          </div>
        )}
      </div>

      <div className={sepClass} />

      {/* 3. ITEM DETAILS (Qty | Item | Price | Amount) */}
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col style={{ width: colWidths.qty }} />
          <col style={{ width: colWidths.item }} />
          <col style={{ width: colWidths.price }} />
          <col style={{ width: colWidths.amount }} />
        </colgroup>
        <thead>
          <tr className="border-b border-black font-bold text-black">
            <th className="py-1 pr-1 text-left">Qty</th>
            <th className="py-1 pr-1 text-left">Item</th>
            <th className="py-1 px-0.5 text-right">Price</th>
            <th className="py-1 pl-0.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, idx) => {
            const unitPrice = Number(item.unitPrice || 0);
            const lineAmt = Math.round(unitPrice * Number(item.quantity || 0) * 100) / 100;
            return (
              <tr
                key={item.id ?? `${item.productName}-${idx}`}
                className="border-b border-dotted border-neutral-300 last:border-b-0 [break-inside:avoid] [page-break-inside:avoid]"
              >
                <td className="py-1 pr-1 align-top text-left font-mono font-semibold tabular-nums text-black">
                  {item.quantity}
                </td>
                <td className="py-1 pr-1 align-top text-left text-black">
                  <div className="font-medium leading-tight break-words [overflow-wrap:anywhere]">
                    {item.productName}
                  </div>
                  {item.notes && (
                    <div className={`mt-0.5 text-[9px] italic break-words [overflow-wrap:anywhere] ${subtleTextClass}`}>
                      Note: {item.notes}
                    </div>
                  )}
                </td>
                <td className="py-1 px-0.5 align-top text-right font-mono tabular-nums whitespace-nowrap text-black">
                  {unitPrice.toFixed(2)}
                </td>
                <td className="py-1 pl-0.5 align-top text-right font-mono font-semibold tabular-nums whitespace-nowrap text-black">
                  {lineAmt.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className={sepClass} />

      {/* 4. BILL SUMMARY */}
      <div className="space-y-1 [break-inside:avoid] [page-break-inside:avoid]">
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Subtotal</span>
          <span className="font-mono tabular-nums text-right text-black">
            {formatINR(bill.subtotal)}
          </span>
        </div>

        {discountAmt > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>Discount</span>
            <span className="font-mono tabular-nums text-right text-black">
              -{formatINR(discountAmt)}
            </span>
          </div>
        )}

        {loyaltyDiscountAmt > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>
              Loyalty Redeem ({bill.loyaltyPointsRedeemed} pts)
            </span>
            <span className="font-mono tabular-nums text-right text-black">
              -{formatINR(loyaltyDiscountAmt)}
            </span>
          </div>
        )}

        {totalTax > 0 && (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <span className={subtleTextClass}>{cgstLabel}</span>
              <span className="font-mono tabular-nums text-right text-black">
                {formatINR(cgst)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className={subtleTextClass}>{sgstLabel}</span>
              <span className="font-mono tabular-nums text-right text-black">
                {formatINR(sgst)}
              </span>
            </div>
          </>
        )}

        {extraCharges > 0 && (
          <div className="flex items-baseline justify-between gap-2">
            <span className={subtleTextClass}>Other Charges</span>
            <span className="font-mono tabular-nums text-right text-black">
              {formatINR(extraCharges)}
            </span>
          </div>
        )}

        <div
          className={`mt-1.5 flex items-baseline justify-between gap-2 border-t-[1.5px] border-black pt-1.5 font-extrabold text-black ${
            is58 ? 'text-[12.5px]' : isA4 ? 'text-[16px]' : 'text-[14px]'
          }`}
        >
          <span>GRAND TOTAL</span>
          <span className="font-mono tabular-nums text-right">
            {formatINR(bill.totalAmount)}
          </span>
        </div>
      </div>

      <div className={sepClass} />

      {/* 5. PAYMENT DETAILS */}
      <div className="space-y-0.5 [break-inside:avoid] [page-break-inside:avoid]">
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Payment Method:</span>
          <span className="font-semibold text-right text-black">
            {formatPaymentMethodLabel(bill.paymentMethod)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Amount Paid:</span>
          <span className="font-mono font-semibold tabular-nums text-right text-black">
            {formatINR(bill.paidAmount)}
          </span>
        </div>
        {outstandingAmt > 0 && (
          <div className="flex items-baseline justify-between gap-2 font-semibold text-black">
            <span>Balance Due:</span>
            <span className="font-mono tabular-nums text-right">
              {formatINR(outstandingAmt)}
            </span>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-2">
          <span className={subtleTextClass}>Payment Status:</span>
          <span className="font-semibold text-right text-black">
            {formatPaymentStatusLabel(bill.paymentStatus)}
          </span>
        </div>

        {bill.payments && bill.payments.length > 1 && (
          <div className="mt-1 border-t border-dotted border-neutral-400 pt-1 text-[10px]">
            {bill.payments.map((p, i) => (
              <div key={p.id ?? i} className="flex justify-between">
                <span className={subtleTextClass}>
                  {formatPaymentMethodLabel(p.method)} ({formatTimeIST(p.paidAt)})
                </span>
                <span className="font-mono tabular-nums text-black">{formatINR(p.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {(bill.loyaltyPointsEarned > 0 ||
          bill.loyaltyPointsRedeemed > 0 ||
          (bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined)) && (
          <div className="mt-1 border-t border-dotted border-neutral-400 pt-1 text-[10px]">
            {bill.loyaltyPointsEarned > 0 && (
              <div className="flex justify-between">
                <span className={subtleTextClass}>Loyalty Earned:</span>
                <span className="font-mono font-semibold tabular-nums text-black">
                  +{bill.loyaltyPointsEarned} pts
                </span>
              </div>
            )}
            {bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined && (
              <div className="flex justify-between font-semibold text-black">
                <span>Points Balance:</span>
                <span className="font-mono tabular-nums">{bill.customerPointsBalance} pts</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={sepClass} />

      {/* 6. FOOTER (Centered) */}
      <div className="text-center [break-inside:avoid] [page-break-inside:avoid]">
        <p className={`font-bold text-black ${is58 ? 'text-[10.5px]' : 'text-[11.5px]'}`}>
          Thank You! Visit Again!
        </p>
        {footerNote && !/^thank you!\s*visit again!?$/i.test(footerNote) && (
          <p className={`mt-0.5 break-words ${is58 ? 'text-[9px]' : 'text-[10px]'} ${subtleTextClass}`}>
            {footerNote}
          </p>
        )}
        <p className={`mt-1 tracking-wide ${is58 ? 'text-[8.5px]' : 'text-[9.5px]'} ${subtleTextClass}`}>
          Powered by KIAAN CAFE POS
        </p>
      </div>
    </div>
  );
}

interface ThermalKotReceiptProps {
  order: ActiveOrder;
  cafeName?: string;
  paperWidth?: string;
  forPrint?: boolean;
}

export function ThermalKotReceipt({
  order,
  cafeName = 'KIAAN CAFE',
  paperWidth = '80mm',
  forPrint = false,
}: ThermalKotReceiptProps) {
  const paper = normalizePaperWidth(paperWidth);
  const is58 = paper === '58mm';
  const isA4 = paper === 'A4';

  const containerClass = forPrint
    ? 'bg-white text-black'
    : 'mx-auto w-[320px] max-w-full rounded border border-dashed border-neutral-300 bg-white p-4 text-xs text-black';

  const printInlineStyle = forPrint
    ? is58
      ? {
          width: '58mm',
          maxWidth: '58mm',
          padding: '2mm 2.5mm',
          fontSize: '10px',
          lineHeight: 1.35,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
      : isA4
      ? {
          width: '100%',
          maxWidth: '185mm',
          margin: '0 auto',
          padding: '4mm',
          fontSize: '12px',
          lineHeight: 1.45,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
      : {
          width: '80mm',
          maxWidth: '80mm',
          padding: '3mm 3.5mm',
          fontSize: '11px',
          lineHeight: 1.4,
          backgroundColor: '#ffffff',
          color: '#000000',
        }
    : undefined;

  return (
    <div
      id={forPrint ? undefined : 'printable-bill'}
      data-paper-width={paper}
      style={printInlineStyle}
      className={`box-border font-sans antialiased ${containerClass}`}
    >
      <div className="text-center">
        <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-700">
          KITCHEN ORDER TICKET
        </p>
        <h2 className="mt-0.5 text-base font-extrabold uppercase text-black">{cafeName}</h2>
      </div>

      <div className="my-2 border-t border-dashed border-neutral-500" />

      <div className="space-y-0.5">
        <div className="flex justify-between gap-2">
          <span className="text-neutral-700">KOT #:</span>
          <span className="font-mono font-bold text-black">{order.orderNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-neutral-700">Table / Mode:</span>
          <span className="font-bold text-black">
            {order.tableName || (order.orderType === 'delivery' ? 'Delivery' : 'Takeaway')}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-neutral-700">Date &amp; Time:</span>
          <span className="font-mono tabular-nums text-black">
            {formatDateIST(order.createdAt)}, {formatTimeIST(order.createdAt)}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-neutral-700">Staff:</span>
          <span className="text-black">{order.employeeName}</span>
        </div>
        {order.customerName && (
          <div className="flex justify-between gap-2">
            <span className="text-neutral-700">Customer:</span>
            <span className="text-black">{order.customerName}</span>
          </div>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-neutral-500" />

      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col style={{ width: '18%' }} />
          <col style={{ width: '82%' }} />
        </colgroup>
        <thead>
          <tr className="border-b border-black font-bold text-black">
            <th className="pb-1 text-left">Qty</th>
            <th className="pb-1 text-left">Item</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, idx) => (
            <tr
              key={item.id ?? idx}
              className="border-b border-dotted border-neutral-300 last:border-b-0 [break-inside:avoid] [page-break-inside:avoid]"
            >
              <td className="py-1.5 pr-1 align-top font-mono font-bold tabular-nums text-black">
                x{item.quantity}
              </td>
              <td className="py-1.5 align-top text-black">
                <div className="font-semibold break-words [overflow-wrap:anywhere]">
                  {item.productName}
                </div>
                {item.notes && (
                  <div className="text-[10px] font-medium text-neutral-700 break-words">
                    * {item.notes}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {order.notes && (
        <>
          <div className="my-2 border-t border-dashed border-neutral-500" />
          <p className="font-medium text-black break-words">Order Note: {order.notes}</p>
        </>
      )}
    </div>
  );
}
