import { createElement, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type PrintPaperWidth = '58mm' | '80mm' | 'A4';

export interface PrintTriggerResult {
  started: boolean;
  blockedReason?: string;
}

let modalPortalCount = 0;
const modalListeners = new Set<() => void>();

function subscribeModalCount(listener: () => void) {
  modalListeners.add(listener);
  return () => {
    modalListeners.delete(listener);
  };
}

function getModalCountSnapshot() {
  return modalPortalCount;
}

function emitModalCountChange() {
  for (const listener of modalListeners) listener();
}

export function normalizePaperWidth(width?: string | null): PrintPaperWidth {
  if (width === '58mm') return '58mm';
  if (width === 'A4') return 'A4';
  return '80mm';
}

function applyDynamicPageStyle(paperWidth: PrintPaperWidth, measuredHeightMm?: number) {
  if (typeof document === 'undefined') return;
  const styleId = 'kiaan-dynamic-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  if (paperWidth === 'A4') {
    styleEl.textContent = '@page { size: A4 portrait; margin: 10mm; }';
    return;
  }
  // Chromium ignores "@page { size: 80mm auto; }" because "auto" cannot pair with a length.
  // Computing exact height in mm from scrollHeight ensures valid CSS and zero cutoff for any item count.
  const heightMm = Math.max(110, measuredHeightMm ?? 297);
  styleEl.textContent = `@page { size: ${paperWidth} ${heightMm}mm; margin: 0mm; }`;
}

interface ReceiptPrintPortalProps {
  paperWidth?: string;
  priority: 'modal' | 'preview';
  children: ReactNode;
}

/**
 * Renders printable content directly into #print-root via React Portal in a single synchronous
 * render pass (compatible with ReactDOM.flushSync). Modal portals automatically suppress
 * background preview portals so only the active receipt prints.
 */
export function ReceiptPrintPortal({
  paperWidth,
  priority,
  children,
}: ReceiptPrintPortalProps) {
  const normalizedWidth = normalizePaperWidth(paperWidth);
  const activeModals = useSyncExternalStore(
    subscribeModalCount,
    getModalCountSnapshot,
    () => 0
  );

  useLayoutEffect(() => {
    if (priority !== 'modal') return;
    modalPortalCount += 1;
    emitModalCountChange();
    return () => {
      modalPortalCount = Math.max(0, modalPortalCount - 1);
      emitModalCountChange();
    };
  }, [priority]);

  const shouldRender = priority === 'modal' || activeModals === 0;

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (shouldRender) {
      document.body.classList.add('has-print-portal');
      applyDynamicPageStyle(normalizedWidth);
    }
    return () => {
      const root = document.getElementById('print-root');
      if (!root || root.childElementCount === 0) {
        document.body.classList.remove('has-print-portal');
      }
    };
  }, [shouldRender, normalizedWidth]);

  if (typeof document === 'undefined' || !shouldRender) return null;
  const container = document.getElementById('print-root');
  if (!container) return null;

  return createPortal(
    createElement(
      'div',
      { id: 'printable-bill-sheet', 'data-paper-width': normalizedWidth },
      children
    ),
    container
  );
}

/**
 * Triggers the native browser print dialog for the currently mounted #printable-bill-sheet.
 * Measures full receipt height to prevent clipping, verifies print readiness, and reports
 * a useful diagnostic reason if the browser/iframe blocks window.print().
 */
export function triggerThermalPrint(
  paperWidth?: string | null,
  onBlocked?: (reason: string) => void
): PrintTriggerResult {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const reason = 'Printing is only available in a browser window.';
    onBlocked?.(reason);
    return { started: false, blockedReason: reason };
  }

  const sheet = document.getElementById('printable-bill-sheet');
  if (!sheet || !sheet.innerHTML.trim()) {
    const reason = 'Receipt content is still rendering. Please click Print again.';
    onBlocked?.(reason);
    return { started: false, blockedReason: reason };
  }

  const resolvedWidth = normalizePaperWidth(
    paperWidth || sheet.getAttribute('data-paper-width')
  );
  sheet.setAttribute('data-paper-width', resolvedWidth);
  document.body.classList.add('has-print-portal');

  const printRoot = document.getElementById('print-root');
  let measuredHeightMm = 297;
  if (printRoot) {
    const prevStyle = printRoot.getAttribute('style') || '';
    printRoot.style.display = 'block';
    printRoot.style.position = 'absolute';
    printRoot.style.left = '-9999px';
    printRoot.style.top = '0';
    printRoot.style.visibility = 'hidden';
    const pxHeight = sheet.scrollHeight || sheet.getBoundingClientRect().height || 0;
    if (pxHeight > 0) {
      measuredHeightMm = Math.max(110, Math.ceil(pxHeight * 0.264583) + 14);
    }
    if (prevStyle) {
      printRoot.setAttribute('style', prevStyle);
    } else {
      printRoot.removeAttribute('style');
    }
  }

  applyDynamicPageStyle(resolvedWidth, measuredHeightMm);

  let beforePrintFired = false;
  const handleBeforePrint = () => {
    beforePrintFired = true;
  };
  window.addEventListener('beforeprint', handleBeforePrint, { once: true });

  const startMs = Date.now();
  try {
    window.print();
  } catch (err: any) {
    window.removeEventListener('beforeprint', handleBeforePrint);
    const reason =
      err?.message ||
      'Browser prevented opening the print dialog. Use Download PDF or open in a standalone tab.';
    onBlocked?.(reason);
    return { started: false, blockedReason: reason };
  }
  const elapsedMs = Date.now() - startMs;

  window.setTimeout(() => {
    window.removeEventListener('beforeprint', handleBeforePrint);
    if (!beforePrintFired && elapsedMs < 35) {
      onBlocked?.(
        'The browser or embedded preview frame blocked the native print dialog. Click Print Bill again, use Download PDF, or open this POS URL directly in a browser tab.'
      );
    }
  }, 250);

  return { started: true };
}
