import React, { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, Eye, Plus, Printer, Trash2 } from 'lucide-react';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { triggerThermalPrint } from '../lib/printPortal.ts';
import {
  formatDateIST,
  formatINR,
  formatTimeIST,
  getDateDaysAgoIST,
  getTodayIST,
} from '../lib/format.ts';
import type { Bill, Expense, OtherIncome } from '../types.ts';

interface AnalyticsReport {
  from: string;
  to: string;
  summary: {
    totalSales: number;
    netSales: number;
    totalTax: number;
    totalDiscounts: number;
    totalRefunds: number;
    totalBills: number;
    averageOrderValue: number;
    cashCollected: number;
    upiCollected: number;
    cardCollected: number;
    outstandingAmount: number;
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
  };
  productSales: Array<{
    productName: string;
    categoryName: string;
    quantity: number;
    revenue: number;
    taxAmount: number;
    orderCount: number;
  }>;
  categorySales: Array<{ categoryName: string; quantity: number; revenue: number }>;
  paymentBreakdown: Array<{ method: string; label: string; amount: number; count: number }>;
  gstBreakdown: Array<{ taxRate: number; taxableAmount: number; taxAmount: number; totalAmount: number }>;
  dailyTrend: Array<{ date: string; sales: number; orders: number; cash: number; upi: number; card: number }>;
}

interface DailyReportResponse {
  date: string;
  upiCollections: Array<{ id: number; billNumber: string; paidAt: string; tableName: string; employeeName: string; amount: number }>;
  cashCollections: Array<{ id: number; billNumber: string; paidAt: string; tableName: string; employeeName: string; amount: number }>;
  cardCollections?: Array<{ id: number; billNumber: string; paidAt: string; tableName: string; employeeName: string; amount: number }>;
  bills: Bill[];
  totals: {
    cashReceived: number;
    upiReceived: number;
    cardReceived?: number;
    totalCollected: number;
    totalSales: number;
    totalBills: number;
    totalDiscounts: number;
    totalRefunds: number;
  };
}

interface FinancialReport {
  from: string;
  to: string;
  income: {
    totalSales: number;
    cashCollected: number;
    upiCollected: number;
    cardCollected?: number;
    totalCollected: number;
    creditReceivables: number;
    otherIncome: number;
    totalIncome: number;
  };
  expenses: {
    purchaseExpenses: number;
    purchasePaid: number;
    purchasePayables: number;
    operatingExpenses: number;
    totalExpenses: number;
  };
  profitLoss: {
    totalIncome: number;
    totalExpenses: number;
    netProfit: number;
    netCashFlow: number;
  };
  expensesList: Expense[];
  otherIncomesList: OtherIncome[];
}

function downloadCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { actor, apiFetch, settings, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const canViewReports = isAdmin || actor?.permissions?.canViewReports;

  const [tab, setTab] = useState<'overview' | 'products' | 'gst_daily' | 'pnl'>('overview');
  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'custom'>('month');
  const [from, setFrom] = useState(`${getTodayIST().slice(0, 7)}-01`);
  const [to, setTo] = useState(getTodayIST());

  const [analytics, setAnalytics] = useState<AnalyticsReport | null>(null);
  const [dailyDate, setDailyDate] = useState(getTodayIST());
  const [dailyReport, setDailyReport] = useState<DailyReportResponse | null>(null);
  const [financial, setFinancial] = useState<FinancialReport | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  // Expenses / Other income forms
  const [expDate, setExpDate] = useState(getTodayIST());
  const [expCategory, setExpCategory] = useState('Operating');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState('cash');

  const [incDate, setIncDate] = useState(getTodayIST());
  const [incTitle, setIncTitle] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incMethod, setIncMethod] = useState('cash');

  const applyPreset = (p: 'today' | 'week' | 'month' | 'custom') => {
    setPreset(p);
    const today = getTodayIST();
    if (p === 'today') {
      setFrom(today);
      setTo(today);
    } else if (p === 'week') {
      setFrom(getDateDaysAgoIST(6));
      setTo(today);
    } else if (p === 'month') {
      setFrom(`${today.slice(0, 7)}-01`);
      setTo(today);
    }
  };

  const loadAnalyticsAndFinancial = useCallback(async () => {
    setLoading(true);
    try {
      const [anaRes, finRes] = await Promise.all([
        apiFetch<AnalyticsReport>(`/api/reports/analytics?from=${from}&to=${to}`),
        apiFetch<FinancialReport>(`/api/reports/financial?period=custom&from=${from}&to=${to}`),
      ]);
      setAnalytics(anaRes);
      setFinancial(finRes);
    } catch (err) {
      console.error('Reports load error:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, from, to]);

  const loadDaily = useCallback(async () => {
    try {
      const res = await apiFetch<DailyReportResponse>(`/api/reports/daily?date=${dailyDate}`);
      setDailyReport(res);
    } catch (err) {
      console.error('Daily register load error:', err);
    }
  }, [apiFetch, dailyDate]);

  useEffect(() => {
    if (!canViewReports) return;
    loadAnalyticsAndFinancial();
  }, [canViewReports, loadAnalyticsAndFinancial, syncVersion.bills, syncVersion.purchases, syncVersion.expenses, syncVersion.incomes]);

  useEffect(() => {
    if (!canViewReports) return;
    if (tab === 'gst_daily') loadDaily();
  }, [canViewReports, tab, loadDaily, syncVersion.bills]);

  if (!canViewReports) {
    return (
      <div className="rounded-lg border border-line bg-surface p-8 text-center">
        <p className="text-sm font-bold text-ink">Report Access Restricted</p>
        <p className="mt-1 text-xs text-muted">
          Contact Admin to enable Reports &amp; Analytics access for your account.
        </p>
      </div>
    );
  }

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || Number(expAmount) <= 0) return;
    await apiFetch('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({
        expenseDate: expDate,
        category: expCategory,
        title: expTitle,
        amount: Number(expAmount),
        paymentMethod: expMethod,
      }),
    });
    setExpTitle('');
    setExpAmount('');
    await loadAnalyticsAndFinancial();
  };

  const handleAddOtherIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incTitle.trim() || Number(incAmount) <= 0) return;
    await apiFetch('/api/other-incomes', {
      method: 'POST',
      body: JSON.stringify({
        incomeDate: incDate,
        title: incTitle,
        amount: Number(incAmount),
        paymentMethod: incMethod,
      }),
    });
    setIncTitle('');
    setIncAmount('');
    await loadAnalyticsAndFinancial();
  };

  return (
    <div className="space-y-5">
      {/* Navigation Tabs + Date Range */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'overview', label: 'Sales & Payments' },
              { id: 'products', label: 'Products & Categories' },
              { id: 'gst_daily', label: 'GST & Daily Register' },
              { id: 'pnl', label: 'Profit, Loss & Expenses' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-espresso text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(['today', 'week', 'month', 'custom'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => applyPreset(p)}
              className={`rounded-md px-2.5 py-1.5 font-semibold capitalize transition-colors ${
                preset === p
                  ? 'bg-brand text-white'
                  : 'bg-surface-alt text-ink-soft hover:bg-line hover:text-ink'
              }`}
            >
              {p === 'week' ? '7 Days' : p === 'month' ? 'This Month' : p}
            </button>
          ))}
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setPreset('custom');
              setFrom(e.target.value);
            }}
            className="rounded-md border border-line px-2.5 py-1.5 font-mono"
          />
          <span className="text-subtle">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setPreset('custom');
              setTo(e.target.value);
            }}
            className="rounded-md border border-line px-2.5 py-1.5 font-mono"
          />
        </div>
      </div>

      {loading || !analytics ? (
        <div className="h-48 animate-pulse rounded-lg border border-line bg-surface" />
      ) : (
        <>
          {/* TAB 1: SALES OVERVIEW & PAYMENTS */}
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs font-medium text-muted">Net Billed Sales</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
                    {formatINR(analytics.summary.netSales)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    {analytics.summary.totalBills} bills · Avg {formatINR(analytics.summary.averageOrderValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs font-medium text-muted">Cash Collected</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
                    {formatINR(analytics.summary.cashCollected)}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs font-medium text-muted">UPI &amp; Card Collected</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-brand tabular-nums">
                    {formatINR(analytics.summary.upiCollected + analytics.summary.cardCollected)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    UPI {formatINR(analytics.summary.upiCollected)} · Card {formatINR(analytics.summary.cardCollected)}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs font-medium text-muted">GST Collected</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-ink tabular-nums">
                    {formatINR(analytics.summary.totalTax)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    {analytics.summary.completedOrders} completed orders
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface p-4">
                  <p className="text-xs font-medium text-muted">Discounts &amp; Cancellations</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                    {formatINR(analytics.summary.totalDiscounts)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    Refunds {formatINR(analytics.summary.totalRefunds)} · {analytics.summary.cancelledOrders} cancelled
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Payment Breakdown */}
                <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-5">
                  <h3 className="mb-3 text-sm font-bold text-ink">Payment-Wise Breakdown</h3>
                  <div className="divide-y divide-line/60 text-xs">
                    {analytics.paymentBreakdown.map((p) => (
                      <div key={p.method} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="font-semibold text-ink">{p.label}</p>
                          <p className="text-[11px] text-subtle">{p.count} transactions</p>
                        </div>
                        <span className="font-mono font-bold text-ink tabular-nums">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Daily Sales Table + CSV Export */}
                <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-7">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-ink">
                      Daily Sales Summary ({analytics.dailyTrend.length} days)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCSV(
                          `kiaan-daily-sales-${from}-to-${to}.csv`,
                          ['Date', 'Bills', 'Sales', 'Cash', 'UPI', 'Card'],
                          analytics.dailyTrend.map((d) => [d.date, d.orders, d.sales, d.cash, d.upi, d.card])
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
                    >
                      <Download className="h-3.5 w-3.5" /> Export CSV
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase text-muted">
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2 text-right">Bills</th>
                          <th className="px-3 py-2 text-right">Cash</th>
                          <th className="px-3 py-2 text-right">UPI</th>
                          <th className="px-3 py-2 text-right">Card</th>
                          <th className="px-3 py-2 text-right">Net Sales</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60">
                        {analytics.dailyTrend.map((d) => (
                          <tr key={d.date}>
                            <td className="px-3 py-2 font-mono text-ink-soft tabular-nums">{formatDateIST(d.date)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{d.orders}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(d.cash)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(d.upi)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(d.card)}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{formatINR(d.sales)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRODUCT & CATEGORY SALES */}
          {tab === 'products' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Category-Wise Sales</h3>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCSV(
                        `kiaan-category-sales-${from}-to-${to}.csv`,
                        ['Category', 'Qty Sold', 'Revenue'],
                        analytics.categorySales.map((c) => [c.categoryName, c.quantity, c.revenue])
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    <Download className="h-3 w-3" /> CSV
                  </button>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase text-muted">
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {analytics.categorySales.map((c) => (
                      <tr key={c.categoryName}>
                        <td className="px-3 py-2.5 font-semibold text-ink">{c.categoryName}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{c.quantity}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(c.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-line bg-surface p-5 lg:col-span-7">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    Product-Wise Sales ({analytics.productSales.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCSV(
                        `kiaan-product-sales-${from}-to-${to}.csv`,
                        ['Product', 'Category', 'Qty', 'Bills', 'Tax', 'Revenue'],
                        analytics.productSales.map((p) => [
                          p.productName,
                          p.categoryName,
                          p.quantity,
                          p.orderCount,
                          p.taxAmount,
                          p.revenue,
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    <Download className="h-3.5 w-3.5" /> Export CSV
                  </button>
                </div>
                <div className="max-h-[460px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase text-muted">
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">GST</th>
                        <th className="px-3 py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {analytics.productSales.map((p) => (
                        <tr key={p.productName}>
                          <td className="px-3 py-2 font-semibold text-ink">{p.productName}</td>
                          <td className="px-3 py-2 text-muted">{p.categoryName}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{p.quantity}</td>
                          <td className="px-3 py-2 text-right font-mono text-muted tabular-nums">{formatINR(p.taxAmount)}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{formatINR(p.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: GST & DAILY REGISTER */}
          {tab === 'gst_daily' && (
            <div className="space-y-5">
              {/* GST Slab Table */}
              <div className="rounded-lg border border-line bg-surface p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">
                    GST Tax Summary ({formatDateIST(from)} – {formatDateIST(to)})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCSV(
                        `kiaan-gst-report-${from}-to-${to}.csv`,
                        ['GST Rate %', 'Taxable Value', 'GST Amount', 'Gross Total'],
                        analytics.gstBreakdown.map((g) => [g.taxRate, g.taxableAmount, g.taxAmount, g.totalAmount])
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-surface-tint"
                  >
                    <Download className="h-3.5 w-3.5" /> Export GST CSV
                  </button>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase text-muted">
                      <th className="px-3 py-2">GST Rate</th>
                      <th className="px-3 py-2 text-right">Taxable Value</th>
                      <th className="px-3 py-2 text-right">Tax Collected</th>
                      <th className="px-3 py-2 text-right">Gross Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {analytics.gstBreakdown.map((g) => (
                      <tr key={g.taxRate}>
                        <td className="px-3 py-2 font-mono font-semibold">{g.taxRate}% GST</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(g.taxableAmount)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{formatINR(g.taxAmount)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{formatINR(g.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Daily Cash/UPI/Card Register */}
              <div className="rounded-lg border border-line bg-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <h3 className="text-sm font-bold text-ink">
                    Day Register — {formatDateIST(dailyDate)}
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="date"
                      value={dailyDate}
                      onChange={(e) => setDailyDate(e.target.value)}
                      className="rounded-md border border-line px-2.5 py-1.5 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setDailyDate(getTodayIST())}
                      className="rounded-md border border-line px-3 py-1.5 font-semibold text-ink-soft hover:bg-surface-tint"
                    >
                      Today
                    </button>
                  </div>
                </div>

                {dailyReport && (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
                      <div className="rounded-md bg-surface-tint p-3">
                        <p className="text-muted">Cash</p>
                        <p className="font-mono text-base font-bold text-ink tabular-nums">
                          {formatINR(dailyReport.totals.cashReceived)}
                        </p>
                      </div>
                      <div className="rounded-md bg-surface-tint p-3">
                        <p className="text-muted">UPI</p>
                        <p className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                          {formatINR(dailyReport.totals.upiReceived)}
                        </p>
                      </div>
                      <div className="rounded-md bg-surface-tint p-3">
                        <p className="text-muted">Card</p>
                        <p className="font-mono text-base font-bold text-brand tabular-nums">
                          {formatINR(dailyReport.totals.cardReceived ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-md bg-surface-tint p-3">
                        <p className="text-muted">Billed Sales</p>
                        <p className="font-mono text-base font-bold text-ink tabular-nums">
                          {formatINR(dailyReport.totals.totalSales)}
                        </p>
                      </div>
                      <div className="rounded-md bg-surface-tint p-3">
                        <p className="text-muted">Bills</p>
                        <p className="font-mono text-base font-bold text-ink tabular-nums">
                          {dailyReport.totals.totalBills}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-line bg-surface-tint text-[11px] font-semibold uppercase text-muted">
                            <th className="px-3 py-2">Bill #</th>
                            <th className="px-3 py-2">Time</th>
                            <th className="px-3 py-2">Table</th>
                            <th className="px-3 py-2">Staff</th>
                            <th className="px-3 py-2">Mode</th>
                            <th className="px-3 py-2 text-right">Total</th>
                            <th className="px-3 py-2 text-right">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/60">
                          {dailyReport.bills.map((b) => (
                            <tr key={b.id}>
                              <td className="px-3 py-2 font-mono font-semibold">{b.billNumber}</td>
                              <td className="px-3 py-2 font-mono text-muted tabular-nums">
                                {formatTimeIST(b.billedAt)}
                              </td>
                              <td className="px-3 py-2">{b.tableName}</td>
                              <td className="px-3 py-2">{b.employeeName}</td>
                              <td className="px-3 py-2 uppercase">{b.paymentMethod}</td>
                              <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                                {formatINR(b.totalAmount)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAutoPrint(false);
                                      setPrintNotice(null);
                                      setSelectedBill(b);
                                    }}
                                    className="rounded border border-line p-1 text-ink-soft hover:bg-surface-tint"
                                    title="View Receipt"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      flushSync(() => {
                                        setAutoPrint(false);
                                        setPrintNotice(null);
                                        setSelectedBill(b);
                                      });
                                      triggerThermalPrint(settings?.printerPaperWidth, (reason) => {
                                        setPrintNotice(reason);
                                      });
                                    }}
                                    className="rounded border border-line p-1 text-ink-soft hover:bg-surface-tint"
                                    title="Print Receipt"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PROFIT, LOSS & EXPENSES */}
          {tab === 'pnl' && financial && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                <div className="rounded-lg border border-line bg-surface p-5 text-xs space-y-2">
                  <h3 className="border-b border-line pb-2 text-sm font-bold text-ink">
                    Income Summary
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-muted">Total Billed Sales</span>
                    <span className="font-mono font-bold tabular-nums">{formatINR(financial.income.totalSales)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Other Income</span>
                    <span className="font-mono font-semibold tabular-nums">{formatINR(financial.income.otherIncome)}</span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-2 text-sm font-bold text-emerald-700">
                    <span>Total Income</span>
                    <span className="font-mono tabular-nums">{formatINR(financial.income.totalIncome)}</span>
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-surface p-5 text-xs space-y-2">
                  <h3 className="border-b border-line pb-2 text-sm font-bold text-ink">
                    Expense Summary
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-muted">Stock Purchases</span>
                    <span className="font-mono font-bold tabular-nums">{formatINR(financial.expenses.purchaseExpenses)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Operating Expenses</span>
                    <span className="font-mono font-bold tabular-nums">{formatINR(financial.expenses.operatingExpenses)}</span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-2 text-sm font-bold text-red-600">
                    <span>Total Expenses</span>
                    <span className="font-mono tabular-nums">{formatINR(financial.expenses.totalExpenses)}</span>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-lg bg-espresso p-5 text-white text-xs">
                  <div>
                    <h3 className="border-b border-espresso-line pb-2 text-sm font-bold">
                      Net Profit &amp; Loss
                    </h3>
                    <div className="mt-3 flex justify-between text-lg font-bold">
                      <span>{financial.profitLoss.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}</span>
                      <span className="font-mono tabular-nums">{formatINR(financial.profitLoss.netProfit)}</span>
                    </div>
                  </div>
                  <div className="mt-4 flex justify-between rounded bg-espresso-soft px-3 py-2 text-stone-200">
                    <span>Actual Cash Flow</span>
                    <span className="font-mono font-bold tabular-nums">{formatINR(financial.profitLoss.netCashFlow)}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="rounded-lg border border-line bg-surface p-5">
                  <h3 className="mb-3 text-sm font-bold text-ink">Operating Expenses</h3>
                  <form onSubmit={handleAddExpense} className="mb-4 grid grid-cols-2 gap-2 text-xs">
                    <input
                      type="date"
                      value={expDate}
                      onChange={(e) => setExpDate(e.target.value)}
                      className="rounded-md border border-line px-2.5 py-2 font-mono"
                    />
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value)}
                      className="rounded-md border border-line bg-surface px-2.5 py-2"
                    >
                      <option value="Rent">Rent</option>
                      <option value="Electricity">Electricity</option>
                      <option value="Salary">Staff Salary</option>
                      <option value="Maintenance">Maintenance</option>
                      <option value="Gas & Water">Gas &amp; Water</option>
                      <option value="Operating">Other Operating</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder="Expense title"
                      className="col-span-2 rounded-md border border-line px-3 py-2"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="rounded-md border border-line px-3 py-2 font-mono"
                    />
                    <div className="flex gap-2">
                      <select
                        value={expMethod}
                        onChange={(e) => setExpMethod(e.target.value)}
                        className="w-full rounded-md border border-line bg-surface px-2 py-2"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="bank">Bank</option>
                      </select>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-md bg-brand px-3 py-2 font-semibold text-white hover:bg-brand-hover whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
                      </button>
                    </div>
                  </form>
                  <div className="max-h-56 divide-y divide-line/60 overflow-y-auto text-xs">
                    {financial.expensesList.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between py-2">
                        <div>
                          <p className="font-semibold text-ink">{ex.title}</p>
                          <p className="text-[11px] text-subtle">
                            {formatDateIST(ex.expenseDate)} · {ex.category} · {ex.paymentMethod.toUpperCase()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-red-600 tabular-nums">
                            {formatINR(ex.amount)}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/expenses/${ex.id}`, { method: 'DELETE' });
                                await loadAnalyticsAndFinancial();
                              }}
                              className="p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-surface p-5">
                  <h3 className="mb-3 text-sm font-bold text-ink">Other Income Entries</h3>
                  <form onSubmit={handleAddOtherIncome} className="mb-4 grid grid-cols-2 gap-2 text-xs">
                    <input
                      type="date"
                      value={incDate}
                      onChange={(e) => setIncDate(e.target.value)}
                      className="rounded-md border border-line px-2.5 py-2 font-mono"
                    />
                    <select
                      value={incMethod}
                      onChange={(e) => setIncMethod(e.target.value)}
                      className="rounded-md border border-line bg-surface px-2.5 py-2"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="bank">Bank</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={incTitle}
                      onChange={(e) => setIncTitle(e.target.value)}
                      placeholder="Income source"
                      className="col-span-2 rounded-md border border-line px-3 py-2"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      value={incAmount}
                      onChange={(e) => setIncAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="rounded-md border border-line px-3 py-2 font-mono"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1 rounded-md bg-espresso px-3 py-2 font-semibold text-white hover:bg-brand"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Income
                    </button>
                  </form>
                  <div className="max-h-56 divide-y divide-line/60 overflow-y-auto text-xs">
                    {financial.otherIncomesList.map((inc) => (
                      <div key={inc.id} className="flex items-center justify-between py-2">
                        <div>
                          <p className="font-semibold text-ink">{inc.title}</p>
                          <p className="text-[11px] text-subtle">
                            {formatDateIST(inc.incomeDate)} · {inc.paymentMethod.toUpperCase()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-emerald-700 tabular-nums">
                            {formatINR(inc.amount)}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/other-incomes/${inc.id}`, { method: 'DELETE' });
                                await loadAnalyticsAndFinancial();
                              }}
                              className="p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {selectedBill && settings && (
        <BillReceiptModal
          bill={selectedBill}
          settings={settings}
          autoPrint={autoPrint}
          initialPrintNotice={printNotice}
          onClose={() => {
            setSelectedBill(null);
            setAutoPrint(false);
            setPrintNotice(null);
          }}
        />
      )}
    </div>
  );
}
