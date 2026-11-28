import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { formatDateIST, formatDateTimeIST, formatINR, getTodayIST } from '../lib/format.ts';
import type { Bill, Expense, OtherIncome } from '../types.ts';

interface FinancialReport {
  period: string;
  from: string;
  to: string;
  income: {
    totalSales: number;
    cashCollected: number;
    upiCollected: number;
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
  series: Array<{ date: string; income: number; expense: number; profit: number }>;
  bills: Bill[];
  expensesList: Expense[];
  otherIncomesList: OtherIncome[];
}

export function FinancialReportsPage() {
  const { apiFetch, actor, settings, syncVersion } = useAuth();
  const isAdmin = actor?.role === 'admin';
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [from, setFrom] = useState(`${getTodayIST().slice(0, 7)}-01`);
  const [to, setTo] = useState(getTodayIST());
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [billSearch, setBillSearch] = useState('');
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);

  // Add Operating Expense Form
  const [expDate, setExpDate] = useState(getTodayIST());
  const [expCategory, setExpCategory] = useState('Operating');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState('cash');

  // Add Other Income Form
  const [incDate, setIncDate] = useState(getTodayIST());
  const [incTitle, setIncTitle] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incMethod, setIncMethod] = useState('cash');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs =
        period === 'custom'
          ? `period=custom&from=${from}&to=${to}`
          : `period=${period}`;
      const res = await apiFetch<FinancialReport>(`/api/reports/financial?${qs}`);
      setReport(res);
    } catch (err) {
      console.error('Financial report error:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, period, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport, syncVersion.bills, syncVersion.purchases, syncVersion.expenses, syncVersion.incomes]);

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
    await loadReport();
  };

  const handleDeleteExpense = async (id: number) => {
    await apiFetch(`/api/expenses/${id}`, { method: 'DELETE' });
    await loadReport();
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
    await loadReport();
  };

  const handleDeleteIncome = async (id: number) => {
    await apiFetch(`/api/other-incomes/${id}`, { method: 'DELETE' });
    await loadReport();
  };

  const maxChart = report
    ? Math.max(100, ...report.series.map((s) => Math.max(s.income, s.expense)))
    : 100;

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-[#1F140E]">
            Business Financial Report &amp; Profit / Loss
          </h2>
          {report && (
            <p className="text-xs text-[#6E4B37]">
              Period: {formatDateIST(report.from)} — {formatDateIST(report.to)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#EFE7D8] p-1">
            {(['daily', 'weekly', 'monthly', 'custom'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                  period === p
                    ? 'bg-[#FCF9F2] text-[#1F140E] shadow-sm'
                    : 'text-[#5C4435] hover:text-[#1F140E]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
              />
              <span>to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-1.5 font-mono"
              />
            </div>
          )}
        </div>
      </div>

      {loading || !report ? (
        <div className="h-48 animate-pulse rounded-xl border border-[#E2D6C3] bg-[#FCF9F2]" />
      ) : (
        <>
          {/* 3-Column Accounting Ledger: Income | Expenses | Profit & Loss */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Income */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <h3 className="border-b border-[#E2D6C3] pb-2.5 font-serif text-base font-bold text-[#1F140E]">
                Income Breakdown
              </h3>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5C4435]">Total Billed Sales</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatINR(report.income.totalSales)}
                  </span>
                </div>
                <div className="flex justify-between pl-3 text-[11px] text-[#6E4B37]">
                  <span>Cash Collected</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.income.cashCollected)}
                  </span>
                </div>
                <div className="flex justify-between pl-3 text-[11px] text-[#6E4B37]">
                  <span>UPI Collected</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.income.upiCollected)}
                  </span>
                </div>
                <div className="flex justify-between pl-3 text-[11px] text-[#C2410C]">
                  <span>Credit / Outstanding Receivables</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.income.creditReceivables)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5C4435]">Other Income</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatINR(report.income.otherIncome)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#D4C4AC] pt-2.5 text-sm font-bold text-[#15803D]">
                  <span>Total Income</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.income.totalIncome)}
                  </span>
                </div>
              </div>
            </div>

            {/* Expenses */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <h3 className="border-b border-[#E2D6C3] pb-2.5 font-serif text-base font-bold text-[#1F140E]">
                Expenses Breakdown
              </h3>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5C4435]">Purchase Expenses (Total)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatINR(report.expenses.purchaseExpenses)}
                  </span>
                </div>
                <div className="flex justify-between pl-3 text-[11px] text-[#6E4B37]">
                  <span>Purchases Paid</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.expenses.purchasePaid)}
                  </span>
                </div>
                <div className="flex justify-between pl-3 text-[11px] text-[#C2410C]">
                  <span>Purchase Payables (Pending)</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.expenses.purchasePayables)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5C4435]">Operating &amp; Other Expenses</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatINR(report.expenses.operatingExpenses)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#D4C4AC] pt-2.5 text-sm font-bold text-[#B91C1C]">
                  <span>Total Expenses</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(report.expenses.totalExpenses)}
                  </span>
                </div>
              </div>
            </div>

            {/* Profit & Loss */}
            <div className="flex flex-col justify-between rounded-xl border border-[#3B2314] bg-[#3B2314] p-5 text-[#FCF9F2]">
              <div>
                <h3 className="border-b border-[#6E4B37] pb-2.5 font-serif text-base font-bold">
                  Profit &amp; Loss Statement
                </h3>
                <div className="mt-4 space-y-2.5 text-xs">
                  <div className="flex justify-between text-[#EFE7D8]">
                    <span>Total Income</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatINR(report.profitLoss.totalIncome)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#EFE7D8]">
                    <span>Total Expenses</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -{formatINR(report.profitLoss.totalExpenses)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#6E4B37] pt-3 text-lg font-bold">
                    <span>
                      {report.profitLoss.netProfit >= 0 ? 'Net Profit' : 'Net Loss'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatINR(report.profitLoss.netProfit)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-lg bg-[#2C1A10] p-3 text-xs">
                <div className="flex justify-between text-[#EFE7D8]">
                  <span>Actual Cash Flow (Collected − Paid)</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatINR(report.profitLoss.netCashFlow)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Income vs Expenses Visual Chart */}
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-serif text-base font-bold text-[#1F140E]">
                  Income vs Expenses Trend
                </h3>
                <p className="text-xs text-[#6E4B37]">
                  Dark Brown = Income · Terracotta = Expenses
                </p>
              </div>
            </div>
            {report.series.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#6E4B37]">
                No financial transactions recorded in this date range.
              </p>
            ) : (
              <div className="flex h-52 items-end gap-3 overflow-x-auto border-b border-[#E2D6C3] pb-2 pt-4">
                {report.series.map((pt) => {
                  const incH = Math.max(4, Math.round((pt.income / maxChart) * 100));
                  const expH = Math.max(4, Math.round((pt.expense / maxChart) * 100));
                  return (
                    <div
                      key={pt.date}
                      className="flex min-w-[48px] flex-1 flex-col items-center justify-end h-full"
                    >
                      <div className="flex w-full items-end justify-center gap-1 h-full">
                        <div
                          title={`Income: ${formatINR(pt.income)}`}
                          style={{ height: `${pt.income > 0 ? incH : 2}%` }}
                          className="w-3.5 rounded-t bg-[#3B2314]"
                        />
                        <div
                          title={`Expense: ${formatINR(pt.expense)}`}
                          style={{ height: `${pt.expense > 0 ? expH : 2}%` }}
                          className="w-3.5 rounded-t bg-[#C2410C]"
                        />
                      </div>
                      <span className="mt-1.5 font-mono text-[10px] text-[#6E4B37]">
                        {pt.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Operating Expenses & Other Income Entry Panels */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Operating Expenses */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <h3 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
                Operating &amp; Additional Expenses
              </h3>
              <form onSubmit={handleAddExpense} className="mb-4 grid grid-cols-2 gap-2.5 text-xs">
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-2 font-mono"
                />
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-2"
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
                  placeholder="Expense title (e.g. Electricity Bill)"
                  className="col-span-2 rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono tabular-nums"
                />
                <div className="flex gap-2">
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value)}
                    className="w-full rounded-lg border border-[#D4C4AC] bg-white px-2 py-2"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#3B2314] px-3 py-2 font-semibold text-[#FCF9F2] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </form>

              <div className="max-h-60 divide-y divide-[#EFE7D8] overflow-y-auto text-xs">
                {report.expensesList.map((ex) => (
                  <div key={ex.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold text-[#1F140E]">{ex.title}</p>
                      <p className="text-[11px] text-[#6E4B37]">
                        {formatDateIST(ex.expenseDate)} · {ex.category} · {ex.paymentMethod.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#B91C1C] tabular-nums">
                        {formatINR(ex.amount)}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(ex.id)}
                          className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                          title="Delete Expense (Admin Only)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {report.expensesList.length === 0 && (
                  <p className="py-6 text-center text-[#6E4B37]">
                    No operating expenses in this period.
                  </p>
                )}
              </div>
            </div>

            {/* Other Income */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <h3 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
                Other Income Entries
              </h3>
              <form onSubmit={handleAddOtherIncome} className="mb-4 grid grid-cols-2 gap-2.5 text-xs">
                <input
                  type="date"
                  value={incDate}
                  onChange={(e) => setIncDate(e.target.value)}
                  className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-2 font-mono"
                />
                <select
                  value={incMethod}
                  onChange={(e) => setIncMethod(e.target.value)}
                  className="rounded-lg border border-[#D4C4AC] bg-white px-2.5 py-2"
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
                  placeholder="Income source (e.g. Catering Advance, Scrap)"
                  className="col-span-2 rounded-lg border border-[#D4C4AC] bg-white px-3 py-2"
                />
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={incAmount}
                  onChange={(e) => setIncAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="rounded-lg border border-[#D4C4AC] bg-white px-3 py-2 font-mono tabular-nums"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#3B2314] px-3 py-2 font-semibold text-[#FCF9F2]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Other Income
                </button>
              </form>

              <div className="max-h-60 divide-y divide-[#EFE7D8] overflow-y-auto text-xs">
                {report.otherIncomesList.map((inc) => (
                  <div key={inc.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold text-[#1F140E]">{inc.title}</p>
                      <p className="text-[11px] text-[#6E4B37]">
                        {formatDateIST(inc.incomeDate)} · {inc.paymentMethod.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#15803D] tabular-nums">
                        {formatINR(inc.amount)}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteIncome(inc.id)}
                          className="p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                          title="Delete Income (Admin Only)"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {report.otherIncomesList.length === 0 && (
                  <p className="py-6 text-center text-[#6E4B37]">
                    No other income entries in this period.
                  </p>
                )}
              </div>
            </div>
          </div>
          {/* Historical Bills & Receipts */}
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-base font-bold text-[#1F140E]">
                  Bill History in Selected Period ({report.bills?.length ?? 0})
                </h3>
                <p className="text-xs text-[#6E4B37]">
                  View or reprint customer receipts from {formatDateIST(report.from)} to{' '}
                  {formatDateIST(report.to)}
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8A6A56]" />
                <input
                  type="text"
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Search bill #, table, guest, staff..."
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white py-2 pl-9 pr-3 text-xs text-[#1F140E] outline-none focus:border-[#3B2314]"
                />
              </div>
            </div>

            {(() => {
              const filteredBills = (report.bills || []).filter((b) => {
                if (!billSearch.trim()) return true;
                const q = billSearch.toLowerCase();
                return (
                  b.billNumber.toLowerCase().includes(q) ||
                  (b.tableName || '').toLowerCase().includes(q) ||
                  (b.customerName || '').toLowerCase().includes(q) ||
                  (b.customerPhone || '').toLowerCase().includes(q) ||
                  b.employeeName.toLowerCase().includes(q)
                );
              });

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                        <th className="py-2.5 pr-3">Bill #</th>
                        <th className="py-2.5 pr-3">Date &amp; Time</th>
                        <th className="py-2.5 pr-3">Table</th>
                        <th className="py-2.5 pr-3">Guest</th>
                        <th className="py-2.5 pr-3">Employee</th>
                        <th className="py-2.5 pr-3">Mode</th>
                        <th className="py-2.5 pr-3 text-right">Bill Total</th>
                        <th className="py-2.5 pr-3 text-right">Paid</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE7D8]">
                      {filteredBills.map((b) => (
                        <tr key={b.id} className="hover:bg-[#EFE7D8]/40">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-[#1F140E] tabular-nums">
                            {b.billNumber}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[#5C4435] tabular-nums whitespace-nowrap">
                            {formatDateTimeIST(b.billedAt)}
                          </td>
                          <td className="py-2.5 pr-3">{b.tableName || 'Counter'}</td>
                          <td className="py-2.5 pr-3">{b.customerName || 'Walk-in'}</td>
                          <td className="py-2.5 pr-3">{b.employeeName}</td>
                          <td className="py-2.5 pr-3 uppercase">{b.paymentMethod}</td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums">
                            {formatINR(b.totalAmount)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                            {formatINR(b.paidAmount)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAutoPrintReceipt(false);
                                  setSelectedBill(b);
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#C7B69D] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3B2314] hover:bg-[#EFE7D8]"
                              >
                                <Eye className="h-3 w-3" />
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAutoPrintReceipt(true);
                                  setSelectedBill(b);
                                }}
                                className="inline-flex items-center gap-1 rounded bg-[#3B2314] px-2.5 py-1 text-[11px] font-semibold text-[#FCF9F2] hover:bg-[#2C1A10]"
                                title={`Reprint receipt for ${b.billNumber}`}
                              >
                                <Printer className="h-3 w-3" />
                                Print
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredBills.length === 0 && (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-[#6E4B37]">
                            No bills recorded in this date range.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </>
      )}

      {selectedBill && settings && (
        <BillReceiptModal
          bill={selectedBill}
          settings={settings}
          autoPrint={autoPrintReceipt}
          onClose={() => {
            setSelectedBill(null);
            setAutoPrintReceipt(false);
          }}
        />
      )}
    </div>
  );
}
