import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { SidebarLayout } from './components/SidebarLayout.tsx';
import { BillReceiptModal } from './components/BillReceiptModal.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { TablesPage } from './pages/TablesPage.tsx';
import { PosBillingPage } from './pages/PosBillingPage.tsx';
import { DailyReportsPage } from './pages/DailyReportsPage.tsx';
import { PurchasePage } from './pages/PurchasePage.tsx';
import { SaleOutstandingPage } from './pages/SaleOutstandingPage.tsx';
import { PurchaseOutstandingPage } from './pages/PurchaseOutstandingPage.tsx';
import { FinancialReportsPage } from './pages/FinancialReportsPage.tsx';
import { LoyaltyPage } from './pages/LoyaltyPage.tsx';
import { EmployeesPage } from './pages/EmployeesPage.tsx';
import { MembersPage } from './pages/MembersPage.tsx';
import { MenuPage } from './pages/MenuPage.tsx';
import { PrintSettingsPage } from './pages/PrintSettingsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import type { Bill, CafeTable, NavSection } from './types.ts';

function CafeAppShell() {
  const {
    actor,
    settings,
    loading,
    remotePrintBillId,
    clearRemotePrintBill,
    apiFetch,
  } = useAuth();
  const [section, setSection] = useState<NavSection>('dashboard');
  const [preloadedTable, setPreloadedTable] = useState<CafeTable | null>(null);
  const [remotePrintBill, setRemotePrintBill] = useState<Bill | null>(null);

  // When an employee on a mobile phone checks out with "Trigger live print on laptop",
  // fetch that bill and pop open the printable receipt modal automatically.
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
      <div className="flex min-h-screen items-center justify-center bg-[#F6F1E7]">
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex rounded-xl border border-[#D4C4AC] bg-[#EFEFE9] px-4 py-2 shadow-xs">
            <img
              src="/src/assets/images/kiaan_logo.png"
              alt="KIAAN CAFE"
              className="h-12 w-auto object-contain"
            />
          </div>
          <p className="font-serif text-xl font-bold text-[#3B2314]">KIAAN CAFE</p>
          <p className="mt-0.5 text-xs font-medium text-[#6E4B37]">A Cozy Kingdom of Flavors</p>
          <p className="mt-2 text-[11px] text-[#8A6A56]">Loading POS workspace...</p>
        </div>
      </div>
    );
  }

  if (!actor) {
    return <LoginScreen />;
  }

  const handleProceedToBill = (table: CafeTable) => {
    setPreloadedTable(table);
    setSection('pos');
  };

  return (
    <SidebarLayout activeSection={section} onNavigate={setSection}>
      {section === 'dashboard' && <DashboardPage onNavigate={setSection} />}
      {section === 'tables' && <TablesPage onProceedToBill={handleProceedToBill} />}
      {section === 'pos' && (
        <PosBillingPage
          preloadedTable={preloadedTable}
          onClearPreloadedTable={() => setPreloadedTable(null)}
          onGoToTables={() => setSection('tables')}
        />
      )}
      {section === 'daily_reports' && <DailyReportsPage />}
      {section === 'purchase' && <PurchasePage />}
      {section === 'sale_outstanding' && <SaleOutstandingPage />}
      {section === 'purchase_outstanding' && <PurchaseOutstandingPage />}
      {section === 'financial_reports' && <FinancialReportsPage />}
      {section === 'loyalty' && <LoyaltyPage />}
      {section === 'employees' && <EmployeesPage />}
      {section === 'members' && actor.role === 'admin' && <MembersPage />}
      {section === 'menu' && <MenuPage />}
      {section === 'print_settings' && <PrintSettingsPage />}
      {section === 'settings' && <SettingsPage />}

      {remotePrintBill && settings && (
        <BillReceiptModal
          bill={remotePrintBill}
          settings={settings}
          autoPrint={settings.autoPrintOnLaptop}
          onClose={() => setRemotePrintBill(null)}
        />
      )}
    </SidebarLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CafeAppShell />
    </AuthProvider>
  );
}
