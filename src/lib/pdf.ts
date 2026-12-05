import { jsPDF } from 'jspdf';
import { formatDateIST, formatTimeIST } from './format.ts';

export interface PrintableBillItem {
  productName: string;
  quantity: number;
  unitPrice: string | number;
  taxRate: string | number;
  taxAmount: string | number;
  lineTotal: string | number;
  notes?: string | null;
}

export interface PrintableBillData {
  id: number;
  billNumber: string;
  orderType?: string;
  tableId?: number | null;
  tableName?: string | null;
  customerId?: number | null;
  customerName?: string | null;
  customerPhone?: string | null;
  employeeName: string;
  subtotal: string | number;
  discountAmount: string | number;
  loyaltyDiscountAmount?: string | number;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  additionalCharges?: string | number;
  customerPointsBalance?: number | null;
  taxAmount: string | number;
  totalAmount: string | number;
  paidAmount: string | number;
  outstandingAmount: string | number;
  paymentMethod: string;
  paymentStatus: string;
  billedAt: string;
  items: PrintableBillItem[];
  payments?: Array<{
    amount: string | number;
    method: string;
    paidAt: string;
  }>;
}

export interface CafeSettingsInfo {
  cafeName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  fssaiNumber?: string;
  logoUrl?: string;
  showLogoOnBill?: boolean;
  taxLabel: string;
  showGstOnBill: boolean;
  billFooterNote: string;
  printerPaperWidth?: string;
}

function pdfCurrency(val: string | number): string {
  const num = Number(val ?? 0);
  return `Rs. ${num.toFixed(2)}`;
}

function pdfOrderType(bill: PrintableBillData): string {
  const raw = (bill.orderType || '').toLowerCase();
  if (raw === 'dine_in' || raw === 'dine-in') return 'Dine-In';
  if (raw === 'delivery') return 'Delivery';
  if (raw === 'takeaway') return 'Takeaway';
  if (bill.tableId != null) return 'Dine-In';
  if (/delivery/i.test(bill.tableName || '')) return 'Delivery';
  return 'Takeaway';
}

function pdfTableDisplay(bill: PrintableBillData): string | null {
  const name = (bill.tableName || '').trim();
  if (!name) return null;
  if (bill.tableId != null) return name;
  if (/^(counter\s*\/\s*takeaway|takeaway|delivery|counter)$/i.test(name)) return null;
  return name;
}

function pdfPaymentMethod(method: string): string {
  const m = (method || '').toLowerCase();
  if (m === 'cash') return 'Cash';
  if (m === 'upi') return 'UPI';
  if (m === 'card') return 'Card';
  if (m === 'split') return 'Split Payment';
  if (m === 'credit') return 'Credit / Due';
  return method ? method.toUpperCase() : 'Cash';
}

function pdfPaymentStatus(status: string): string {
  const s = (status || '').toLowerCase();
  if (s === 'paid') return 'Paid';
  if (s === 'partial') return 'Partial';
  if (s === 'unpaid') return 'Unpaid';
  return status || 'Paid';
}

async function loadImageAsPngDataUrl(
  url: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof window === 'undefined' || !url) return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = url;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
    };
  } catch {
    return null;
  }
}

export async function downloadBillPDF(bill: PrintableBillData, settings: CafeSettingsInfo) {
  const paper = settings.printerPaperWidth || '80mm';
  const isA4 = paper === 'A4';
  const is58 = paper === '58mm';
  const pageWidth = isA4 ? 210 : is58 ? 58 : 80;

  // Estimate wrapped height generously so multi-item thermal PDFs never clip
  const extraItemLines = bill.items.reduce(
    (sum, it) => sum + Math.max(1, Math.ceil((it.productName?.length || 1) / (is58 ? 14 : 22))) + (it.notes ? 1 : 0),
    0
  );
  const estimatedHeight = isA4 ? 297 : Math.max(195, 130 + extraItemLines * 4.5 + (bill.payments?.length || 0) * 4);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isA4 ? 'a4' : [pageWidth, estimatedHeight],
  });

  let y = isA4 ? 14 : 7;
  const centerX = pageWidth / 2;
  const left = isA4 ? 18 : is58 ? 2.8 : 4;
  const right = pageWidth - left;

  // Columns: | Qty | Item | Price | Amount |
  const qtyX = left;
  const itemX = isA4 ? left + 16 : is58 ? left + 6.5 : left + 8.5;
  const priceRightX = isA4 ? right - 34 : is58 ? right - 13 : right - 17;
  const amountRightX = right;
  const itemMaxWidth = Math.max(14, priceRightX - itemX - (is58 ? 10 : 14));

  if (settings.showLogoOnBill === true && settings.logoUrl) {
    const loadedLogo = await loadImageAsPngDataUrl(settings.logoUrl);
    if (loadedLogo) {
      const targetW = isA4 ? 42 : is58 ? 24 : 32;
      const targetH = Math.min(18, (targetW * loadedLogo.height) / loadedLogo.width);
      doc.addImage(loadedLogo.dataUrl, 'PNG', centerX - targetW / 2, y, targetW, targetH);
      y += targetH + 3.5;
    }
  }

  // 1. HEADER (Centered)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 16 : is58 ? 10.5 : 12.5);
  doc.text((settings.cafeName || 'KIAAN CAFE').toUpperCase(), centerX, y, { align: 'center' });
  y += isA4 ? 5 : 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA4 ? 9 : is58 ? 6.5 : 7.5);
  if (settings.address) {
    const addrLines = doc.splitTextToSize(settings.address, right - left - 2);
    doc.text(addrLines, centerX, y, { align: 'center' });
    y += addrLines.length * (isA4 ? 4 : 3.2);
  }
  if (settings.phone) {
    doc.text(`Ph: ${settings.phone}`, centerX, y, { align: 'center' });
    y += isA4 ? 4 : 3.2;
  }
  if (settings.showGstOnBill !== false && settings.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, centerX, y, { align: 'center' });
    y += isA4 ? 4 : 3.2;
  }
  if (settings.fssaiNumber) {
    doc.text(`FSSAI Lic. No: ${settings.fssaiNumber}`, centerX, y, { align: 'center' });
    y += isA4 ? 4 : 3.2;
  }
  if (settings.email) {
    doc.text(`Email: ${settings.email}`, centerX, y, { align: 'center' });
    y += isA4 ? 4 : 3.2;
  }

  y += 1.5;
  doc.setLineWidth(0.2);
  doc.line(left, y, right, y);
  y += isA4 ? 5 : 3.8;

  // 2. BILL INFORMATION
  doc.setFontSize(isA4 ? 9.5 : is58 ? 6.8 : 7.8);
  const rowStep = isA4 ? 4.4 : 3.4;

  const infoRows: Array<[string, string, boolean?]> = [
    ['Bill No:', bill.billNumber, true],
    ['Date:', formatDateIST(bill.billedAt)],
    ['Time:', formatTimeIST(bill.billedAt)],
  ];
  const tableDisp = pdfTableDisplay(bill);
  if (tableDisp) infoRows.push(['Table No:', tableDisp]);
  infoRows.push(['Order Type:', pdfOrderType(bill)]);
  if (bill.customerName) infoRows.push(['Customer:', bill.customerName]);
  if (bill.customerPhone) infoRows.push(['Mobile:', bill.customerPhone]);

  for (const [label, value, isBold] of infoRows) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, left, y);
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.text(String(value), right, y, { align: 'right' });
    y += rowStep;
  }

  y += 1;
  doc.line(left, y, right, y);
  y += isA4 ? 5 : 3.8;

  // 3. ITEM DETAILS (Qty | Item | Price | Amount)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 9 : is58 ? 6.6 : 7.5);
  doc.text('Qty', qtyX, y);
  doc.text('Item', itemX, y);
  doc.text('Price', priceRightX, y, { align: 'right' });
  doc.text('Amount', amountRightX, y, { align: 'right' });
  y += 1.8;
  doc.line(left, y, right, y);
  y += isA4 ? 4.5 : 3.6;

  doc.setFont('helvetica', 'normal');
  for (const item of bill.items) {
    const unitPrice = Number(item.unitPrice || 0);
    const lineAmt = Math.round(unitPrice * Number(item.quantity || 0) * 100) / 100;
    const nameLines = doc.splitTextToSize(item.productName, itemMaxWidth);

    doc.text(String(item.quantity), qtyX, y);
    doc.text(nameLines, itemX, y);
    doc.text(unitPrice.toFixed(2), priceRightX, y, { align: 'right' });
    doc.text(lineAmt.toFixed(2), amountRightX, y, { align: 'right' });

    y += nameLines.length * (isA4 ? 4.3 : 3.4);
    if (item.notes) {
      doc.setFontSize(isA4 ? 8 : is58 ? 6 : 6.5);
      const noteLines = doc.splitTextToSize(`Note: ${item.notes}`, itemMaxWidth);
      doc.text(noteLines, itemX, y);
      y += noteLines.length * (isA4 ? 3.8 : 3);
      doc.setFontSize(isA4 ? 9 : is58 ? 6.6 : 7.5);
    }
    y += 0.6;
  }

  y += 1;
  doc.line(left, y, right, y);
  y += isA4 ? 4.5 : 3.8;

  // 4. BILL SUMMARY
  const summaryStep = isA4 ? 4.4 : 3.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA4 ? 9.5 : is58 ? 6.8 : 7.8);

  doc.text('Subtotal', left, y);
  doc.text(pdfCurrency(bill.subtotal), right, y, { align: 'right' });
  y += summaryStep;

  if (Number(bill.discountAmount) > 0) {
    doc.text('Discount', left, y);
    doc.text(`-${pdfCurrency(bill.discountAmount)}`, right, y, { align: 'right' });
    y += summaryStep;
  }

  if (Number(bill.loyaltyDiscountAmount ?? 0) > 0) {
    doc.text(`Loyalty Redeem (${bill.loyaltyPointsRedeemed ?? 0} pts)`, left, y);
    doc.text(`-${pdfCurrency(bill.loyaltyDiscountAmount ?? 0)}`, right, y, { align: 'right' });
    y += summaryStep;
  }

  const totalTax = Math.max(0, Math.round(Number(bill.taxAmount || 0) * 100) / 100);
  if (totalTax > 0) {
    const cgst = Math.round((totalTax / 2) * 100) / 100;
    const sgst = Math.round((totalTax - cgst) * 100) / 100;
    const nonZeroRates = Array.from(
      new Set(bill.items.map((it) => Number(it.taxRate || 0)).filter((r) => r > 0))
    );
    const halfSuffix =
      nonZeroRates.length === 1 ? ` (${Number((nonZeroRates[0] / 2).toFixed(2))}%)` : '';
    doc.text(`CGST${halfSuffix}`, left, y);
    doc.text(pdfCurrency(cgst), right, y, { align: 'right' });
    y += summaryStep;

    doc.text(`SGST${halfSuffix}`, left, y);
    doc.text(pdfCurrency(sgst), right, y, { align: 'right' });
    y += summaryStep;
  }

  if (Number(bill.additionalCharges ?? 0) > 0) {
    doc.text('Other Charges', left, y);
    doc.text(pdfCurrency(bill.additionalCharges ?? 0), right, y, { align: 'right' });
    y += summaryStep;
  }

  doc.setLineWidth(0.35);
  doc.line(left, y, right, y);
  y += isA4 ? 5 : 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 12 : is58 ? 8.5 : 10);
  doc.text('GRAND TOTAL', left, y);
  doc.text(pdfCurrency(bill.totalAmount), right, y, { align: 'right' });
  y += isA4 ? 5.5 : 4.5;

  doc.setLineWidth(0.2);
  doc.line(left, y, right, y);
  y += isA4 ? 4.5 : 3.8;

  // 5. PAYMENT DETAILS
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA4 ? 9 : is58 ? 6.6 : 7.5);
  doc.text('Payment Method:', left, y);
  doc.text(pdfPaymentMethod(bill.paymentMethod), right, y, { align: 'right' });
  y += rowStep;

  doc.text('Amount Paid:', left, y);
  doc.text(pdfCurrency(bill.paidAmount), right, y, { align: 'right' });
  y += rowStep;

  if (Number(bill.outstandingAmount) > 0) {
    doc.setFont('helvetica', 'bold');
    doc.text('Balance Due:', left, y);
    doc.text(pdfCurrency(bill.outstandingAmount), right, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += rowStep;
  }

  doc.text('Payment Status:', left, y);
  doc.text(pdfPaymentStatus(bill.paymentStatus), right, y, { align: 'right' });
  y += rowStep;

  if (bill.payments && bill.payments.length > 1) {
    for (const p of bill.payments) {
      doc.setFontSize(isA4 ? 8 : is58 ? 6.2 : 6.8);
      doc.text(`  ${pdfPaymentMethod(p.method)}`, left, y);
      doc.text(pdfCurrency(p.amount), right, y, { align: 'right' });
      y += 3.2;
    }
  }

  if (
    (bill.loyaltyPointsEarned ?? 0) > 0 ||
    (bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined)
  ) {
    doc.setFontSize(isA4 ? 8.5 : is58 ? 6.4 : 7);
    if ((bill.loyaltyPointsEarned ?? 0) > 0) {
      doc.text(`Loyalty Earned: +${bill.loyaltyPointsEarned} pts`, left, y);
      y += 3.4;
    }
    if (bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined) {
      doc.text(`Points Balance: ${bill.customerPointsBalance} pts`, left, y);
      y += 3.4;
    }
  }

  // 6. FOOTER (Centered)
  y += 1.5;
  doc.line(left, y, right, y);
  y += isA4 ? 5 : 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 9.5 : is58 ? 7 : 8);
  doc.text('Thank You! Visit Again!', centerX, y, { align: 'center' });
  y += isA4 ? 4.2 : 3.4;

  const customNote = (settings.billFooterNote || '').trim();
  if (customNote && !/^thank you!\s*visit again!?$/i.test(customNote)) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isA4 ? 8.5 : is58 ? 6.2 : 7);
    const noteLines = doc.splitTextToSize(customNote, right - left - 2);
    doc.text(noteLines, centerX, y, { align: 'center' });
    y += noteLines.length * (isA4 ? 3.8 : 3);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA4 ? 8 : is58 ? 6 : 6.6);
  doc.text('Powered by KIAAN CAFE POS', centerX, y, { align: 'center' });

  doc.save(`${bill.billNumber}.pdf`);
}
