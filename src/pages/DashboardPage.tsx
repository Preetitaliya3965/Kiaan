import React from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClockAlert,
  PackagePlus,
  PlusCircle,
  Printer,
  Receipt,
  Settings,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavSection } from '../types.ts';

interface TileItem {
  label: string;
  subtitle: string;
  target: NavSection;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
}

export function DashboardPage({ onNavigate }: { onNavigate: (s: NavSection) => void }) {
  const { actor, settings } = useAuth();
  const isAdmin = actor?.role === 'admin';

  // Core 5 rectangular quick action buttons requested for dashboard
  const quickActionTiles: TileItem[] = [
    {
      label: 'New Bill',
      subtitle: 'Start a fresh customer bill',
      target: 'pos',
      icon: PlusCircle,
      accent: true,
    },
    {
      label: 'Purchase',
      subtitle: 'Add & manage stock purchases',
      target: 'purchase',
      icon: PackagePlus,
    },
    {
      label: 'Live Reports',
      subtitle: 'View live daily business summary',
      target: 'daily_reports',
      icon: Activity,
    },
    {
      label: 'POS Billing',
      subtitle: 'Open counter billing & bill history',
      target: 'pos',
      icon: Receipt,
    },
    {
      label: 'Tables',
      subtitle: 'Manage dining tables & orders',
      target: 'tables',
      icon: UtensilsCrossed,
    },
    {
      label: 'Menu',
      subtitle: 'Edit menu items, categories & GST',
      target: 'menu',
      icon: BookOpen,
    },
  ];

  // Full Admin workspace in tiles mode
  const adminAllTiles: TileItem[] = [
    {
      label: 'Tables',
      subtitle: 'Floor view, table orders & checks',
      target: 'tables',
      icon: UtensilsCrossed,
    },
    {
      label: 'POS Billing',
      subtitle: 'Counter billing & previous bills',
      target: 'pos',
      icon: Receipt,
    },
    {
      label: 'Daily Report',
      subtitle: 'Cash, UPI & daily collection summary',
      target: 'daily_reports',
      icon: CalendarClock,
    },
    {
      label: 'Purchase',
      subtitle: 'Log purchases & stock expenses',
      target: 'purchase',
      icon: PackagePlus,
    },
    {
      label: 'Sale Outstanding',
      subtitle: 'Pending customer dues & credit bills',
      target: 'sale_outstanding',
      icon: ClockAlert,
    },
    {
      label: 'Purchase Outstanding',
      subtitle: 'Pending supplier payments',
      target: 'purchase_outstanding',
      icon: Wallet,
    },
    {
      label: 'Reports & Profit/Loss',
      subtitle: 'Revenue, expenses & P&L statements',
      target: 'financial_reports',
      icon: BarChart3,
    },
    {
      label: 'Loyalty Rewards',
      subtitle: 'Customer points & reward redemptions',
      target: 'loyalty',
      icon: Award,
    },
    {
      label: 'Employees',
      subtitle: 'Staff accounts, roles & permissions',
      target: 'employees',
      icon: Users,
    },
    {
      label: 'Members',
      subtitle: 'Regular & non-regular customers',
      target: 'members',
      icon: UserCheck,
    },
    {
      label: 'Menu',
      subtitle: 'Edit categories, items, prices & GST',
      target: 'menu',
      icon: BookOpen,
    },
    {
      label: 'Print Settings',
      subtitle: 'Paper width, header, footer & preview',
      target: 'print_settings',
      icon: Printer,
    },
    {
      label: 'Settings',
      subtitle: 'Cafe profile, GST, loyalty & backup',
      target: 'settings',
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Brand Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="shrink-0 rounded-lg border border-[#D4C4AC] bg-[#EFEFE9] px-3 py-1.5">
            <img
              src={settings?.logoUrl || '/src/assets/images/kiaan_logo.png'}
              alt={settings?.cafeName || 'KIAAN CAFE'}
              referrerPolicy="no-referrer"
              className="h-11 w-auto max-w-[140px] object-contain"
            />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-serif text-lg font-bold text-[#1F140E]">
              {settings?.cafeName || 'KIAAN CAFE'} — Quick Workspace
            </h2>
            <p className="truncate text-xs text-[#6E4B37]">
              {settings?.tagline || 'A Cozy Kingdom of Flavors'} · Tap any button below to open
            </p>
          </div>
        </div>
      </div>

      {/* Rectangular Quick-Access Buttons */}
      <div className="space-y-3">
        <h3 className="font-serif text-sm font-bold uppercase tracking-wider text-[#6E4B37]">
          Quick Actions
        </h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {quickActionTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.label}
                type="button"
                onClick={() => onNavigate(tile.target)}
                className={`group flex items-center gap-3.5 rounded-xl border px-4 py-4 text-left transition-all ${
                  tile.accent
                    ? 'border-[#3B2314] bg-[#3B2314] text-[#FCF9F2] shadow-sm hover:bg-[#2C1A10]'
                    : 'border-[#D4C4AC] bg-[#FCF9F2] text-[#1F140E] hover:border-[#3B2314] hover:bg-[#EFE7D8]/70'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                    tile.accent
                      ? 'bg-[#FCF9F2]/15 text-[#FCF9F2]'
                      : 'bg-[#EFE7D8] text-[#3B2314] group-hover:bg-[#3B2314] group-hover:text-[#FCF9F2]'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-serif text-base font-bold">{tile.label}</p>
                  <p
                    className={`truncate text-[11px] ${
                      tile.accent ? 'text-[#E2D6C3]' : 'text-[#6E4B37]'
                    }`}
                  >
                    {tile.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Admin Full Workspace Tiles */}
      {isAdmin && (
        <div className="space-y-3">
          <h3 className="font-serif text-sm font-bold uppercase tracking-wider text-[#6E4B37]">
            Admin Controls — All Modules
          </h3>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {adminAllTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.label}
                  type="button"
                  onClick={() => onNavigate(tile.target)}
                  className="group flex items-center gap-3.5 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-4 py-4 text-left transition-all hover:border-[#3B2314] hover:bg-[#EFE7D8]/60 hover:shadow-xs"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#E2D6C3] bg-[#EFE7D8] text-[#3B2314] transition-colors group-hover:bg-[#3B2314] group-hover:text-[#FCF9F2]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-serif text-base font-bold text-[#1F140E]">
                      {tile.label}
                    </p>
                    <p className="truncate text-[11px] text-[#6E4B37]">{tile.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
