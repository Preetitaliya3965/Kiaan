import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClockAlert,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  Printer,
  Receipt,
  Settings,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavSection } from '../types.ts';

interface SidebarLayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
  onOpenQuickPrint?: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: keyof import('../types.ts').EmployeePermissions;
  adminOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tables', label: 'Tables', icon: UtensilsCrossed },
  { id: 'pos', label: 'POS / Billing', icon: Receipt },
  { id: 'daily_reports', label: 'Daily Reports', icon: CalendarClock },
  { id: 'purchase', label: 'Purchase', icon: PackagePlus, permission: 'canManagePurchases' },
  { id: 'sale_outstanding', label: 'Sale Outstanding', icon: ClockAlert },
  { id: 'purchase_outstanding', label: 'Purchase Outstanding', icon: Wallet, permission: 'canManagePurchases' },
  { id: 'financial_reports', label: 'Reports & Profit/Loss', icon: BarChart3, permission: 'canViewReports' },
  { id: 'loyalty', label: 'Loyalty & Rewards', icon: Award },
  { id: 'employees', label: 'Employees', icon: Users, permission: 'canManageEmployees' },
  { id: 'members', label: 'Members', icon: UserCheck, adminOnly: true },
  { id: 'menu', label: 'Menu', icon: BookOpen, permission: 'canManageSettings' },
  { id: 'print_settings', label: 'Print Settings', icon: Printer, permission: 'canManageSettings' },
  { id: 'settings', label: 'Settings', icon: Settings, permission: 'canManageSettings' },
];

export function SidebarLayout({
  activeSection,
  onNavigate,
  children,
}: SidebarLayoutProps) {
  const { actor, settings, wsConnected, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return actor?.role === 'admin';
    if (!item.permission || actor?.role === 'admin') return true;
    return Boolean(actor?.permissions?.[item.permission]);
  });

  const currentItem = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];

  const handleSelect = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-[#F6F1E7] text-[#1F140E]">
      {/* Mobile Slide-Over Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#1F140E]/45 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#E2D6C3] bg-[#EFE7D8] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Block */}
        <div className="flex items-start justify-between gap-2 border-b border-[#E2D6C3] px-4 py-4">
          <div className="min-w-0 flex-1">
            <div className="inline-flex rounded-lg border border-[#D4C4AC] bg-[#EFEFE9] px-2.5 py-1.5 shadow-xs">
              <img
                src={settings?.logoUrl || '/src/assets/images/kiaan_logo.png'}
                alt={settings?.cafeName || 'KIAAN CAFE'}
                referrerPolicy="no-referrer"
                className="h-10 w-auto max-w-[165px] object-contain"
              />
            </div>
            <div className="mt-2 min-w-0">
              <span className="block truncate font-serif text-sm font-bold tracking-wide text-[#1F140E]">
                {settings?.cafeName || 'KIAAN CAFE'}
              </span>
              <span className="block truncate text-[11px] text-[#6E4B37]">
                {settings?.tagline || 'A Cozy Kingdom of Flavors'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[#5C4435] hover:bg-[#E2D6C3] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#3B2314] text-[#FCF9F2] shadow-sm'
                    : 'text-[#3B2314] hover:bg-[#E2D6C3]/70'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FCF9F2]' : 'text-[#6E4B37]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Employee Footer */}
        <div className="border-t border-[#E2D6C3] bg-[#E8DEC9]/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#1F140E]">
                {actor?.name}
              </p>
              <p className="truncate text-xs text-[#6E4B37] capitalize">
                {actor?.role} · {actor?.authType === 'staff_token' ? 'Device Session' : 'Google Account'}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              className="rounded-lg border border-[#C7B69D] bg-[#FCF9F2] p-2 text-[#3B2314] transition-colors hover:bg-[#E2D6C3]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Clean 3-Zone Contract) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E2D6C3] bg-[#FCF9F2]/95 px-4 py-3 backdrop-blur-sm lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#E2D6C3] bg-[#EFE7D8] p-2 text-[#3B2314] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-serif text-xl font-bold text-[#1F140E]">
              {currentItem.label}
            </h1>
          </div>

          <div className="hidden items-center gap-4 text-xs text-[#5C4435] md:flex">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {wsConnected ? (
                <Wifi className="h-3.5 w-3.5 text-[#15803D]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#C2410C]" />
              )}
              {wsConnected ? 'Live Sync Active' : 'Reconnecting'}
            </span>
            <span aria-hidden="true">·</span>
            {actor?.role === 'admin' || actor?.permissions?.canManageSettings ? (
              <button
                type="button"
                onClick={() => handleSelect('print_settings')}
                className="whitespace-nowrap font-medium text-[#3B2314] underline-offset-2 hover:underline"
              >
                {settings?.printerPaperWidth || '80mm'} Printer Ready
              </button>
            ) : (
              <span className="whitespace-nowrap">
                {settings?.printerPaperWidth || '80mm'} Printer Ready
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeSection !== 'pos' && (
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B2314] px-4 py-2 text-xs font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5 hidden sm:inline" />
                New Bill
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
