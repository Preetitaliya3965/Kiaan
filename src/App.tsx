import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { TopNavLayout } from './components/TopNavLayout.tsx';
import { BillReceiptModal, KotReceiptModal } from './components/BillReceiptModal.tsx';
import { PosBillingPage, type TablesRedirectPayload } from './pages/PosBillingPage.tsx';
import { TablesPage } from './pages/TablesPage.tsx';
import { OrdersKotPage } from './pages/OrdersKotPage.tsx';
import { InventoryPage } from './pages/InventoryPage.tsx';
import { ConfigurationPage } from './pages/ConfigurationPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import type { ActiveOrder, Bill, CafeTable, NavSection } from './types.ts';

function CafeAppShell() {
  const {
    actor,
    settings,
    loading,
    remotePrintBillId,
    clearRemotePrintBill,
    apiFetch,
  } = useAuth();
  const [section, setSection] = useState<NavSection>('billing');
  const [preloadedTable, setPreloadedTable] = useState<CafeTable | null>(null);
  const [preloadedOrder, setPreloadedOrder] = useState<ActiveOrder | null>(null);
  const [tableViewNotice, setTableViewNotice] = useState<string | null>(null);
  const [remotePrintBill, setRemotePrintBill] = useState<Bill | null>(null);
  const [shellBillModal, setShellBillModal] = useState<{ bill: Bill; autoPrint: boolean } | null>(
    null
  );
  const [shellKotModal, setShellKotModal] = useState<{
    order: ActiveOrder;
    autoPrint: boolean;
  } | null>(null);

  useEffect(() => {
    if (!remotePrintBillId || !actor) return;
    apiFetch<Bill[]>('/api/bills?limit=25')
      .then((list) => {
        const match = list.find((b) => b.id === remotePrintBillId);
        if (match) setRemotePrintBill(match);
      })
      .catch(() => {})
      .finally(() => clearRemotePrintBill());
  }, [remotePrintBillId, actor, apiFetch, clearRemotePrintBill]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex rounded-lg border border-line bg-canvas px-4 py-2.5 shadow-xs">
            <img
              src="/src/assets/images/kiaan_logo.png"
              alt="KIAAN CAFE"
              className="h-12 w-auto object-contain"
            />
          </div>
          <p className="text-lg font-bold tracking-tight text-ink">KIAAN CAFE</p>
          <p className="mt-1 text-xs text-muted">Loading POS terminal...</p>
        </div>
      </div>
    );
  }

  if (!actor) {
    return <LoginScreen />;
  }

  const handleProceedToBill = (table: CafeTable) => {
    setPreloadedOrder(null);
    setPreloadedTable(table);
    setSection('billing');
  };

  const handleOpenOrderInBilling = (order: ActiveOrder) => {
    setPreloadedTable(null);
    setPreloadedOrder(order);
    setSection('billing');
  };

  const handleGoToTables = (payload?: TablesRedirectPayload) => {
    if (payload?.notice) {
      setTableViewNotice(payload.notice);
    }
    if (payload?.billReceipt) {
      setShellBillModal(payload.billReceipt);
    }
    if (payload?.kotReceipt) {
      setShellKotModal(payload.kotReceipt);
    }
    setSection('tables');
  };

  const activeBillModal = shellBillModal
    ? shellBillModal
    : remotePrintBill
    ? { bill: remotePrintBill, autoPrint: Boolean(settings?.autoPrintOnLaptop) }
    : null;

  return (
    <TopNavLayout activeSection={section} onNavigate={setSection}>
      {section === 'billing' && (
        <PosBillingPage
          preloadedTable={preloadedTable}
          preloadedOrder={preloadedOrder}
          onClearPreloadedTable={() => setPreloadedTable(null)}
          onClearPreloadedOrder={() => setPreloadedOrder(null)}
          onGoToTables={handleGoToTables}
        />
      )}
      {section === 'tables' && (
        <TablesPage
          onProceedToBill={handleProceedToBill}
          initialNotice={tableViewNotice}
          onConsumeNotice={() => setTableViewNotice(null)}
        />
      )}
      {section === 'orders' && (
        <OrdersKotPage onOpenOrderInBilling={handleOpenOrderInBilling} />
      )}
      {section === 'purchase' && <InventoryPage />}
      {section === 'configuration' && <ConfigurationPage />}
      {section === 'reports' && <ReportsPage />}

      {activeBillModal && settings && (
        <BillReceiptModal
          bill={activeBillModal.bill}
          settings={settings}
          autoPrint={activeBillModal.autoPrint}
          onClose={() => {
            setShellBillModal(null);
            setRemotePrintBill(null);
          }}
        />
      )}

      {shellKotModal && (
        <KotReceiptModal
          order={shellKotModal.order}
          cafeName={settings?.cafeName}
          paperWidth={settings?.printerPaperWidth}
          autoPrint={shellKotModal.autoPrint}
          onClose={() => setShellKotModal(null)}
        />
      )}
    </TopNavLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CafeAppShell />
    </AuthProvider>
  );
}
