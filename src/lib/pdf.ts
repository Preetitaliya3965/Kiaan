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
  customerPointsBalance?: number | null;
  customerFavouriteFood?: string | null;
  customerLastOrderFood?: string | null;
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
  const estimatedHeight = isA4 ? 297 : Math.max(220, 175 + bill.items.length * 6);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isA4 ? 'a4' : [pageWidth, estimatedHeight],
  });

  let y = isA4 ? 16 : 8;
  const centerX = pageWidth / 2;
  const left = isA4 ? 20 : is58 ? 3.5 : 5;
  const right = pageWidth - left;
  const qtyX = isA4 ? 128 : is58 ? 33 : 46;
  const rateX = isA4 ? 156 : is58 ? 43 : 59;
  const nameMaxWidth = isA4 ? 95 : is58 ? 23 : 34;

  if (settings.showLogoOnBill !== false) {
    const logoSrc = settings.logoUrl || '/src/assets/images/kiaan_logo.png';
    const loadedLogo = await loadImageAsPngDataUrl(logoSrc);
    if (loadedLogo) {
      const targetW = isA4 ? 46 : is58 ? 28 : 38;
      const targetH = Math.min(22, (targetW * loadedLogo.height) / loadedLogo.width);
      doc.addImage(
        loadedLogo.dataUrl,
        'PNG',
        centerX - targetW / 2,
        y,
        targetW,
        targetH
      );
      y += targetH + 4;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 16 : is58 ? 11 : 13);
  doc.text(settings.cafeName || 'KIAAN CAFE', centerX, y, { align: 'center' });
  y += isA4 ? 5.5 : 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isA4 ? 9.5 : is58 ? 6.8 : 7.5);
  const tagline = settings.tagline || 'A Cozy Kingdom of Flavors';
  if (tagline) {
    doc.text(tagline, centerX, y, { align: 'center' });
    y += isA4 ? 4.5 : 3.8;
  }
  if (settings.address) {
    const addrLines = doc.splitTextToSize(settings.address, right - left - 4);
    doc.text(addrLines, centerX, y, { align: 'center' });
    y += addrLines.length * (isA4 ? 4.2 : 3.5);
  }
  if (settings.phone) {
    doc.text(`Ph: ${settings.phone}`, centerX, y, { align: 'center' });
    y += isA4 ? 4.2 : 3.5;
  }
  if (settings.showGstOnBill && settings.gstin) {
    doc.text(`GSTIN: ${settings.gstin}`, centerX, y, { align: 'center' });
    y += isA4 ? 4.2 : 3.5;
  }

  y += 1.5;
  doc.line(left, y, right, y);
  y += isA4 ? 5.5 : 4;

  doc.setFontSize(isA4 ? 9.5 : is58 ? 7 : 8);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bill #: ${bill.billNumber}`, left, y);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDateIST(bill.billedAt), right, y, { align: 'right' });
  y += isA4 ? 5 : 4;

  doc.text(`Time: ${formatTimeIST(bill.billedAt)}`, left, y);
  doc.text(`Table: ${bill.tableName || 'Counter'}`, right, y, { align: 'right' });
  y += isA4 ? 5 : 4;

  doc.text(`Staff: ${bill.employeeName}`, left, y);
  if (bill.customerName) {
    doc.text(`Guest: ${bill.customerName}`, right, y, { align: 'right' });
  }
  y += isA4 ? 4.5 : 3.5;
  if (bill.customerPhone) {
    doc.text(`Contact: ${bill.customerPhone}`, left, y);
    y += isA4 ? 4.5 : 3.5;
  }
  y += isA4 ? 1 : 0.5;

  doc.line(left, y, right, y);
  y += isA4 ? 5 : 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isA4 ? 9 : is58 ? 6.8 : 7.5);
  doc.text('ITEM', left, y);
  doc.text('QTY', qtyX, y, { align: 'right' });
  doc.text('RATE', rateX, y, { align: 'right' });
  doc.text('AMT', right, y, { align: 'right' });
  y += 2;
  doc.line(left, y, right, y);
  y += isA4 ? 5 : 4;

  doc.setFont('helvetica', 'normal');
  for (const item of bill.items) {
    const nameLines = doc.splitTextToSize(item.productName, nameMaxWidth);
    doc.text(nameLines, left, y);
    doc.text(String(item.quantity), qtyX, y, { align: 'right' });
    doc.text(Number(item.unitPrice).toFixed(0), rateX, y, { align: 'right' });
    doc.text(Number(item.lineTotal).toFixed(2), right, y, { align: 'right' });
    y += nameLines.length * (isA4 ? 4.5 : 3.6);
    if (item.notes) {
      doc.setFontSize(isA4 ? 8 : 6.5);
      doc.text(`  Note: ${item.notes}`, left, y);
      y += isA4 ? 4 : 3.2;
      doc.setFontSize(isA4 ? 9 : is58 ? 6.8 : 7.5);
    }
  }

  y += 1;
  doc.line(left, y, right, y);
  y += 4;

  doc.text('Subtotal', left, y);
  doc.text(pdfCurrency(bill.subtotal), right, y, { align: 'right' });
  y += 4;

  if (Number(bill.discountAmount) > 0) {
    doc.text('Discount', left, y);
    doc.text(`-${pdfCurrency(bill.discountAmount)}`, right, y, { align: 'right' });
    y += 4;
  }

  if (Number(bill.loyaltyDiscountAmount ?? 0) > 0) {
    doc.text(`Loyalty Redeem (${bill.loyaltyPointsRedeemed ?? 0} pts)`, left, y);
    doc.text(`-${pdfCurrency(bill.loyaltyDiscountAmount ?? 0)}`, right, y, { align: 'right' });
    y += 4;
  }

  if (Number(bill.taxAmount) > 0) {
    doc.text(settings.taxLabel || 'GST', left, y);
    doc.text(pdfCurrency(bill.taxAmount), right, y, { align: 'right' });
    y += 4;
  }

  doc.line(left, y, right, y);
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('GRAND TOTAL', left, y);
  doc.text(pdfCurrency(bill.totalAmount), right, y, { align: 'right' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Payment Mode: ${bill.paymentMethod.toUpperCase()}`, left, y);
  doc.text(`Status: ${bill.paymentStatus.toUpperCase()}`, right, y, { align: 'right' });
  y += 4;

  doc.text(`Paid: ${pdfCurrency(bill.paidAmount)}`, left, y);
  if (Number(bill.outstandingAmount) > 0) {
    doc.text(`Due: ${pdfCurrency(bill.outstandingAmount)}`, right, y, { align: 'right' });
  }
  y += 4;

  if (bill.payments && bill.payments.length > 0) {
    for (const p of bill.payments) {
      doc.setFontSize(6.8);
      doc.text(`- ${p.method.toUpperCase()}: ${pdfCurrency(p.amount)}`, left + 2, y);
      y += 3.3;
    }
  }

  if (
    (bill.loyaltyPointsEarned ?? 0) > 0 ||
    (bill.loyaltyPointsRedeemed ?? 0) > 0 ||
    (bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined)
  ) {
    doc.setFontSize(7.2);
    if ((bill.loyaltyPointsEarned ?? 0) > 0) {
      doc.text(`Loyalty Points Earned: +${bill.loyaltyPointsEarned} pts`, left, y);
      y += 3.5;
    }
    if ((bill.loyaltyPointsRedeemed ?? 0) > 0) {
      doc.text(`Loyalty Points Redeemed: -${bill.loyaltyPointsRedeemed} pts`, left, y);
      y += 3.5;
    }
    if (bill.customerPointsBalance !== null && bill.customerPointsBalance !== undefined) {
      doc.setFont('helvetica', 'bold');
      doc.text(`Available Points Balance: ${bill.customerPointsBalance} pts`, left, y);
      doc.setFont('helvetica', 'normal');
      y += 3.5;
    }
  }

  if (
    bill.customerFavouriteFood ||
    bill.customerLastOrderFood ||
    (bill.tableId != null && (bill.customerId || bill.customerPhone || bill.customerName))
  ) {
    y += 1;
    doc.setFontSize(isA4 ? 8.5 : 7);
    doc.setFont('helvetica', 'bold');
    doc.text('Customer Taste History:', left, y);
    y += 3.5;
    doc.setFont('helvetica', 'normal');
    const favLines = doc.splitTextToSize(
      `Favourite: ${bill.customerFavouriteFood || 'First Visit'}`,
      right - left
    );
    doc.text(favLines, left, y);
    y += favLines.length * 3.4;
    const lastLines = doc.splitTextToSize(
      `Last Ordered: ${bill.customerLastOrderFood || 'First Visit'}`,
      right - left
    );
    doc.text(lastLines, left, y);
    y += lastLines.length * 3.4;
  }

  y += 3;
  doc.line(left, y, right, y);
  y += 4.5;
  doc.setFontSize(7.5);
  doc.text(settings.billFooterNote || 'Kiaan · Warm Bites. Cozy Vibes.', centerX, y, {
    align: 'center',
  });

  doc.save(`${bill.billNumber}.pdf`);
}
