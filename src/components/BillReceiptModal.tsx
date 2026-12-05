import { useEffect, useState } from 'react';
import { AlertTriangle, Download, Printer, X, ZoomIn } from 'lucide-react';
import { formatDateIST } from '../lib/format.ts';
import { downloadBillPDF } from '../lib/pdf.ts';
import {
  normalizePaperWidth,
  ReceiptPrintPortal,
  triggerThermalPrint,
  type PrintPaperWidth,
} from '../lib/printPortal.ts';
import { ThermalBillReceipt, ThermalKotReceipt } from './ThermalBillReceipt.tsx';
import type { ActiveOrder, Bill, CafeSettings } from '../types.ts';

interface BillReceiptModalProps {
  bill: Bill;
  settings: CafeSettings;
  autoPrint?: boolean;
  initialPrintNotice?: string | null;
  onClose: () => void;
}

export function BillReceiptModal({
  bill,
  settings,
  autoPrint = false,
  initialPrintNotice = null,
  onClose,
}: BillReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<PrintPaperWidth>(() =>
    normalizePaperWidth(settings.printerPaperWidth)
  );
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [printNotice, setPrintNotice] = useState<string | null>(initialPrintNotice);

  useEffect(() => {
    setPaperWidth(normalizePaperWidth(settings.printerPaperWidth));
    setPrintNotice(initialPrintNotice);
  }, [settings.printerPaperWidth, bill.id, initialPrintNotice]);

  useEffect(() => {
    if (!autoPrint) return;
    const rafId = window.requestAnimationFrame(() => {
      triggerThermalPrint(paperWidth, (reason) => {
        setPrintNotice(reason);
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [autoPrint, bill.id, paperWidth]);

  const handlePrint = () => {
    setPrintNotice(null);
    triggerThermalPrint(paperWidth, (reason) => {
      setPrintNotice(reason);
    });
  };

  const handleDownloadPDF = () => {
    void downloadBillPDF(bill, { ...settings, printerPaperWidth: paperWidth });
  };

  const modalMaxWidth =
    paperWidth === 'A4' || previewZoom > 1.2 ? 'max-w-3xl' : 'max-w-lg';

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/70 p-2 sm:p-4 backdrop-blur-[2px]">
        <div
          className={`flex max-h-[95vh] w-full ${modalMaxWidth} flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl`}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-tint px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-ink">Bill Receipt Preview</h3>
              <p className="font-mono text-xs text-muted tabular-nums">
                {bill.billNumber} · {formatDateIST(bill.billedAt)} · {bill.items.length} item
                {bill.items.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded-md border border-line bg-surface p-0.5 text-[11px] font-semibold">
                {(['58mm', '80mm', 'A4'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPaperWidth(fmt)}
                    className={`rounded px-2 py-1 font-mono transition-colors ${
                      paperWidth === fmt
                        ? 'bg-espresso text-white'
                        : 'text-ink-soft hover:bg-surface-alt'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <div
                className="hidden sm:flex items-center rounded-md border border-line bg-surface p-0.5 text-[11px] font-semibold"
                title="Preview zoom level"
              >
                <ZoomIn className="mx-1.5 h-3 w-3 text-subtle" />
                {([1, 1.25, 1.4] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setPreviewZoom(z)}
                    className={`rounded px-1.5 py-1 font-mono transition-colors ${
                      previewZoom === z
                        ? 'bg-brand text-white'
                        : 'text-ink-soft hover:bg-surface-alt'
                    }`}
                  >
                    {Math.round(z * 100)}%
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleDownloadPDF}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-alt whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Bill
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close receipt"
                className="rounded-lg p-1.5 text-muted hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {printNotice && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{printNotice}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="rounded border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Retry Print
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  className="rounded bg-amber-800 px-2.5 py-1 font-semibold text-white hover:bg-amber-900"
                >
                  Download PDF
                </button>
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-canvas p-4 sm:p-6">
            <div style={{ zoom: previewZoom }} className="mx-auto w-fit max-w-full pb-2">
              <ThermalBillReceipt bill={bill} settings={settings} paperWidth={paperWidth} />
            </div>
          </div>
        </div>
      </div>

      <ReceiptPrintPortal priority="modal" paperWidth={paperWidth}>
        <ThermalBillReceipt bill={bill} settings={settings} paperWidth={paperWidth} forPrint />
      </ReceiptPrintPortal>
    </>
  );
}

interface KotReceiptModalProps {
  order: ActiveOrder;
  cafeName?: string;
  paperWidth?: string;
  autoPrint?: boolean;
  onClose: () => void;
}

export function KotReceiptModal({
  order,
  cafeName = 'KIAAN CAFE',
  paperWidth = '80mm',
  autoPrint = false,
  onClose,
}: KotReceiptModalProps) {
  const normalizedWidth = normalizePaperWidth(paperWidth);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!autoPrint) return;
    const rafId = window.requestAnimationFrame(() => {
      triggerThermalPrint(normalizedWidth, (reason) => {
        setPrintNotice(reason);
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [autoPrint, order.id, normalizedWidth]);

  const handlePrintKot = () => {
    setPrintNotice(null);
    triggerThermalPrint(normalizedWidth, (reason) => {
      setPrintNotice(reason);
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-espresso/70 p-2 sm:p-4 backdrop-blur-[2px]">
        <div className="flex max-h-[95vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface-tint px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-ink">Kitchen Order Ticket (KOT)</h3>
              <p className="font-mono text-xs text-muted">
                {order.orderNumber} · {order.tableName || 'Counter'} · {normalizedWidth}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintKot}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                <Printer className="h-3.5 w-3.5" />
                Print KOT
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted hover:bg-surface-alt"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {printNotice && (
            <div className="flex shrink-0 items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{printNotice}</span>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-canvas p-4 sm:p-5">
            <ThermalKotReceipt order={order} cafeName={cafeName} paperWidth={normalizedWidth} />
          </div>
        </div>
      </div>

      <ReceiptPrintPortal priority="modal" paperWidth={normalizedWidth}>
        <ThermalKotReceipt
          order={order}
          cafeName={cafeName}
          paperWidth={normalizedWidth}
          forPrint
        />
      </ReceiptPrintPortal>
    </>
  );
}
