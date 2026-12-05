import React from 'react';
import {
  BarChart3,
  ChefHat,
  LogOut,
  ReceiptText,
  Settings,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavSection } from '../types.ts';

interface TopNavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

interface TopNavLayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
}

export function TopNavLayout({ activeSection, onNavigate, children }: TopNavLayoutProps) {
  const { actor, settings, logout } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const perms = actor?.permissions;

  const navItems: TopNavItem[] = [
    { id: 'billing', label: 'Billing', icon: ReceiptText, visible: true },
    { id: 'tables', label: 'Table View', icon: UtensilsCrossed, visible: true },
    { id: 'orders', label: 'Orders & KOT', icon: ChefHat, visible: true },
    {
      id: 'purchase',
      label: 'Purchase',
      icon: ShoppingBag,
      visible: isAdmin || Boolean(perms?.canManagePurchases || perms?.canManageSettings),
    },
    {
      id: 'configuration',
      label: 'Configuration',
      icon: Settings,
      visible: isAdmin || Boolean(perms?.canManageSettings || perms?.canManageEmployees),
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: BarChart3,
      visible: isAdmin || Boolean(perms?.canViewReports),
    },
  ];

  const visibleItems = navItems.filter((item) => item.visible);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-ink">
      {/* Compact Horizontal Top Navigation Bar */}
      <header className="z-30 flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-3 lg:px-5">
        {/* Zone 1: Brand Title */}
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
        >
          <img
            src={settings?.logoUrl || '/src/assets/images/kiaan_logo.png'}
            alt={settings?.cafeName || 'KIAAN CAFE'}
            referrerPolicy="no-referrer"
            className="h-7 w-7 shrink-0 rounded object-contain mix-blend-multiply"
          />
          <span className="whitespace-nowrap text-sm font-bold tracking-tight text-ink sm:text-base">
            {settings?.cafeName || 'KIAAN CAFE'}
          </span>
        </button>

        {/* Zone 2: Horizontal Navigation Tabs */}
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 sm:justify-center">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-brand text-white'
                    : 'text-ink-soft hover:bg-surface-alt hover:text-ink'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-muted'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Operator & Sign Out */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden text-right lg:block">
            <p className="max-w-[120px] truncate text-xs font-semibold leading-tight text-ink">
              {actor?.name}
            </p>
            <p className="text-[10px] capitalize leading-tight text-muted">{actor?.role}</p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface-tint px-2.5 py-1.5 text-xs font-semibold text-ink-soft whitespace-nowrap transition-colors hover:bg-surface-alt hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {activeSection === 'billing' ? (
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto p-3.5 lg:p-5">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </main>
      )}
    </div>
  );
}
