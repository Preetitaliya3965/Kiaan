const ORDER_META_PREFIX = 'kiaan_order_billing_meta_v1_';

export interface SavedOrderBillingMeta {
  selectedOfferId: number | '';
  manualDiscount: string;
  additionalCharges: string;
}

export function saveOrderBillingMeta(
  orderId: number | null | undefined,
  meta: SavedOrderBillingMeta
): void {
  if (!orderId) return;
  try {
    const hasValues =
      Boolean(meta.selectedOfferId) ||
      Number(meta.manualDiscount || 0) > 0 ||
      Number(meta.additionalCharges || 0) > 0;
    if (!hasValues) {
      localStorage.removeItem(`${ORDER_META_PREFIX}${orderId}`);
      return;
    }
    localStorage.setItem(`${ORDER_META_PREFIX}${orderId}`, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOrderBillingMeta(
  orderId: number | null | undefined
): SavedOrderBillingMeta | null {
  if (!orderId) return null;
  try {
    const raw = localStorage.getItem(`${ORDER_META_PREFIX}${orderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      selectedOfferId:
        typeof parsed?.selectedOfferId === 'number' && parsed.selectedOfferId > 0
          ? parsed.selectedOfferId
          : '',
      manualDiscount: typeof parsed?.manualDiscount === 'string' ? parsed.manualDiscount : '',
      additionalCharges:
        typeof parsed?.additionalCharges === 'string' ? parsed.additionalCharges : '',
    };
  } catch {
    return null;
  }
}

export function clearOrderBillingMeta(orderId: number | null | undefined): void {
  if (!orderId) return;
  try {
    localStorage.removeItem(`${ORDER_META_PREFIX}${orderId}`);
  } catch {
    // Ignore storage errors
  }
}

export function parseItemNotesAndDiscount(rawNotes: string | null | undefined): {
  notes: string;
  itemDiscount: number;
} {
  const input = (rawNotes || '').trim();
  if (!input) return { notes: '', itemDiscount: 0 };
  const match = input.match(/(?:^|\s*·\s*)Disc:\s*-₹\s*(\d+(?:\.\d+)?)\s*$/i);
  if (!match) {
    return { notes: input, itemDiscount: 0 };
  }
  const disc = Math.max(0, Number(match[1] || 0));
  const cleanNotes = input.slice(0, match.index ?? input.length).trim();
  return { notes: cleanNotes, itemDiscount: disc };
}
