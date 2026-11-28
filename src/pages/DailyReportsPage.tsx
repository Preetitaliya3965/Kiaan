import { useCallback, useEffect, useState } from 'react';
import { Eye, Printer } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { BillReceiptModal } from '../components/BillReceiptModal.tsx';
import { formatDateIST, formatINR, formatTimeIST, getTodayIST } from '../lib/format.ts';
import type { Bill } from '../types.ts';

interface CollectionEntry {
  id: number;
  billId: number;
  billNumber: string;
  paidAt: string;
  tableName: string;
  employeeName: string;
  amount: number;
  notes: string;
}

interface DailyReportResponse {
  date: string;
  upiCollections: CollectionEntry[];
  cashCollections: CollectionEntry[];
  bills: Bill[];
  totals: {
    cashReceived: number;
    upiReceived: number;
    totalCollected: number;
    totalSales: number;
    totalBills: number;
    totalDiscounts: number;
    totalRefunds: number;
  };
}

export function DailyReportsPage() {
  const { apiFetch, settings, syncVersion } = useAuth();
  const [date, setDate] = useState(getTodayIST());
  const [report, setReport] = useState<DailyReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<DailyReportResponse>(`/api/reports/daily?date=${date}`);
      setReport(res);
    } catch (err) {
      console.error('Daily report fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, date]);

  useEffect(() => {
    loadReport();
  }, [loadReport, syncVersion.bills]);

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] px-5 py-4">
        <div>
          <h2 className="font-serif text-lg font-bold text-[#1F140E]">
            Daily Cash &amp; UPI Collection Report
          </h2>
          <p className="text-xs text-[#6E4B37]">
            Transactions for {formatDateIST(date)}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <label className="text-xs font-semibold text-[#3B2314]">Select Date:</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-[#D4C4AC] bg-white px-3 py-1.5 font-mono text-xs text-[#1F140E] outline-none focus:border-[#3B2314]"
          />
          <button
            type="button"
            onClick={() => setDate(getTodayIST())}
            className="rounded-lg border border-[#C7B69D] bg-[#EFE7D8] px-3 py-1.5 text-xs font-semibold text-[#3B2314] hover:bg-[#E2D6C3]"
          >
            Today
          </button>
        </div>
      </div>

      {loading || !report ? (
        <div className="h-48 animate-pulse rounded-xl border border-[#E2D6C3] bg-[#FCF9F2]" />
      ) : (
        <>
          {/* Summary Totals */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
              <p className="text-xs text-[#6E4B37]">Total Cash Received</p>
              <p className="mt-1.5 font-mono text-lg font-bold text-[#1F140E] tabular-nums">
                {formatINR(report.totals.cashReceived)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
              <p className="text-xs text-[#6E4B37]">Total UPI Received</p>
              <p className="mt-1.5 font-mono text-lg font-bold text-[#15803D] tabular-nums">
                {formatINR(report.totals.upiReceived)}
              </p>
            </div>
            <div className="rounded-xl border border-[#3B2314] bg-[#3B2314] p-4 text-[#FCF9F2]">
              <p className="text-xs text-[#EFE7D8]">Total Sales (Billed)</p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {formatINR(report.totals.totalSales)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
              <p className="text-xs text-[#6E4B37]">Total Bills</p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {report.totals.totalBills}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
              <p className="text-xs text-[#6E4B37]">Total Discounts</p>
              <p className="mt-1.5 font-mono text-lg font-bold tabular-nums">
                {formatINR(report.totals.totalDiscounts)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-4">
              <p className="text-xs text-[#6E4B37]">Total Refunds</p>
              <p className="mt-1.5 font-mono text-lg font-bold text-[#B91C1C] tabular-nums">
                {formatINR(report.totals.totalRefunds)}
              </p>
            </div>
          </div>

          {/* A. UPI Received & B. Cash Received */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* A. UPI Received */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <div className="mb-3 flex items-center justify-between border-b border-[#E2D6C3] pb-2.5">
                <h3 className="font-serif text-base font-bold text-[#1F140E]">
                  A. UPI Received
                </h3>
                <span className="font-mono text-sm font-bold text-[#15803D] tabular-nums">
                  {formatINR(report.totals.upiReceived)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EFE7D8] text-[11px] font-semibold text-[#6E4B37]">
                      <th className="py-2 pr-2">Bill #</th>
                      <th className="py-2 pr-2">Time</th>
                      <th className="py-2 pr-2">Table</th>
                      <th className="py-2 pr-2">Employee</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE7D8]">
                    {report.upiCollections.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-2 font-mono font-semibold tabular-nums">
                          {row.billNumber}
                        </td>
                        <td className="py-2.5 pr-2 font-mono text-[#5C4435] tabular-nums">
                          {formatTimeIST(row.paidAt)}
                        </td>
                        <td className="py-2.5 pr-2">{row.tableName}</td>
                        <td className="py-2.5 pr-2">{row.employeeName}</td>
                        <td className="py-2.5 text-right font-mono font-bold text-[#15803D] tabular-nums">
                          {formatINR(row.amount)}
                        </td>
                      </tr>
                    ))}
                    {report.upiCollections.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#6E4B37]">
                          No UPI collections on this date.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* B. Cash Received */}
            <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
              <div className="mb-3 flex items-center justify-between border-b border-[#E2D6C3] pb-2.5">
                <h3 className="font-serif text-base font-bold text-[#1F140E]">
                  B. Cash Received
                </h3>
                <span className="font-mono text-sm font-bold text-[#1F140E] tabular-nums">
                  {formatINR(report.totals.cashReceived)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EFE7D8] text-[11px] font-semibold text-[#6E4B37]">
                      <th className="py-2 pr-2">Bill #</th>
                      <th className="py-2 pr-2">Time</th>
                      <th className="py-2 pr-2">Table</th>
                      <th className="py-2 pr-2">Employee</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE7D8]">
                    {report.cashCollections.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-2 font-mono font-semibold tabular-nums">
                          {row.billNumber}
                        </td>
                        <td className="py-2.5 pr-2 font-mono text-[#5C4435] tabular-nums">
                          {formatTimeIST(row.paidAt)}
                        </td>
                        <td className="py-2.5 pr-2">{row.tableName}</td>
                        <td className="py-2.5 pr-2">{row.employeeName}</td>
                        <td className="py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatINR(row.amount)}
                        </td>
                      </tr>
                    ))}
                    {report.cashCollections.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#6E4B37]">
                          No Cash collections on this date.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* All Bills on Selected Date */}
          <div className="rounded-xl border border-[#E2D6C3] bg-[#FCF9F2] p-5">
            <h3 className="mb-3 font-serif text-base font-bold text-[#1F140E]">
              Bills Generated on {formatDateIST(date)}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2D6C3] text-[11px] font-semibold text-[#6E4B37]">
                    <th className="py-2 pr-3">Bill #</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Table</th>
                    <th className="py-2 pr-3">Employee</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3 text-right">Bill Total</th>
                    <th className="py-2 pr-3 text-right">Paid</th>
                    <th className="py-2 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7D8]">
                  {report.bills.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums">
                        {b.billNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#5C4435] tabular-nums">
                        {formatTimeIST(b.billedAt)}
                      </td>
                      <td className="py-2.5 pr-3">{b.tableName}</td>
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
                  {report.bills.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[#6E4B37]">
                        No bills generated on this date.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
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
