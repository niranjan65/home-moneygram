import { useCallback, useEffect, useMemo, useState } from "react";
import Navbar from "../components/layout/Navbar";
import { sessionAxios as axios } from "../api/sessionClient.js";
import {
  Download,
  RefreshCw,
  Search,
  Calendar,
  Building2,
  Filter,
  ArrowRightLeft,
  Users,
  Coins,
} from "lucide-react";

const getTodayISO = () => new Date().toISOString().slice(0, 10);

const formatNumber = (val, decimals = 2) => {
  const num = Number(val || 0);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const downloadCSV = (filename, headers, rows) => {
  if (!rows || rows.length === 0) return;
  const escapeCell = (v) => {
    const str = String(v ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const KpiCardSkeleton = () => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm animate-pulse">
    <div className="h-3.5 w-32 rounded bg-slate-200" />
    <div className="mt-3 h-8 w-28 rounded bg-slate-200" />
  </div>
);

const DailyReport = () => {
  const today = useMemo(() => getTodayISO(), []);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [warehouse, setWarehouse] = useState("All");
  const [transactionType, setTransactionType] = useState("All");
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [warehouses, setWarehouses] = useState([]);
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    const loadWarehouses = async () => {
      try {
        const res = await axios.get(
          "/api/method/moneygram.moneygram.api.get_transactions.get_warehouses_list"
        );
        const list = res?.data?.message || [];
        if (mounted && Array.isArray(list)) {
          setWarehouses(list);
        }
      } catch {
        // Non-blocking: user can still view report with default warehouse scope
      }
    };
    loadWarehouses();
    return () => {
      mounted = false;
    };
  }, []);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get(
        "/api/method/moneygram.moneygram.api.daily_report.get_daily_report",
        {
          params: {
            from_date: fromDate,
            to_date: toDate,
            warehouse,
            transaction_type: transactionType,
            include_cancelled: includeCancelled ? 1 : 0,
          },
        }
      );
      const payload = res?.data?.message;
      if (payload?.status === "success") {
        setReportData(payload);
      } else {
        setError(payload?.message || "Failed to load daily report.");
      }
    } catch (err) {
      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Error loading daily report."
      );
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, warehouse, transactionType, includeCancelled]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const transactions = useMemo(
    () => reportData?.transactions || [],
    [reportData]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter((tx) =>
      [
        tx.name,
        tx.customer_name,
        tx.customer_id,
        tx.transaction_type,
        tx.sub_type,
        tx.from_currency,
        tx.to_currency,
        tx.warehouse,
        tx.owner,
        tx.reference_code,
        tx.invoice_no,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    );
  }, [transactions, searchQuery]);

  const summary = reportData?.summary || {
    total_count: 0,
    submitted_count: 0,
    cancelled_count: 0,
    total_fjd_volume: 0,
    total_fees: 0,
    total_gst: 0,
    by_type: {},
    by_warehouse: {},
    by_teller: {},
    by_currency: {},
  };

  const handleExportCSV = () => {
    const headers = [
      "Date",
      "Time",
      "ID",
      "Type",
      "Sub Type",
      "Status",
      "Customer",
      "From Currency",
      "To Currency",
      "Amount",
      "FJD Equivalent",
      "Fee",
      "GST",
      "Total",
      "Branch",
      "Teller",
      "Reference",
    ];
    const rows = filteredTransactions.map((tx) => [
      tx.posting_date,
      tx.posting_time,
      tx.name,
      tx.transaction_type,
      tx.sub_type,
      tx.status,
      tx.customer_name || tx.customer_id,
      tx.from_currency,
      tx.to_currency,
      tx.amount,
      tx.fjd_equivalent,
      tx.service_fee,
      tx.gst_amount,
      tx.total_amount,
      tx.warehouse,
      tx.owner,
      tx.reference_code || tx.invoice_no,
    ]);
    downloadCSV(`daily-report-${fromDate}-to-${toDate}.csv`, headers, rows);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Daily Report
            </h1>
            <p className="text-sm text-slate-500">
              Consolidated daily summary for Money Exchange, Money Transfer, and
              Dealer Exchange.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFromDate(today);
                setToDate(today);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={fetchReport}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={filteredTransactions.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Calendar className="h-3.5 w-3.5" />
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Calendar className="h-3.5 w-3.5" />
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Building2 className="h-3.5 w-3.5" />
              Branch
            </label>
            <select
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            >
              <option value="All">All Branches</option>
              {warehouses.map((w) => {
                const val = typeof w === "string" ? w : w.name || w.warehouse;
                const label =
                  typeof w === "string"
                    ? w
                    : w.warehouse_name || w.name || w.warehouse;
                return (
                  <option key={val} value={val}>
                    {label}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Filter className="h-3.5 w-3.5" />
              Transaction Type
            </label>
            <select
              value={transactionType}
              onChange={(e) => setTransactionType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            >
              <option value="All">All Types</option>
              <option value="Money Exchange">Money Exchange</option>
              <option value="Money Transfer">Money Transfer</option>
              <option value="Dealer Exchange">Dealer Exchange</option>
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Search className="h-3.5 w-3.5" />
              Search
            </label>
            <input
              type="text"
              placeholder="ID, customer, teller..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              Include Cancelled
            </label>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {loading ? (
            <>
              <KpiCardSkeleton />
              <KpiCardSkeleton />
              <KpiCardSkeleton />
              <KpiCardSkeleton />
            </>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Submitted Transactions
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  {summary.submitted_count}
                </div>
                {includeCancelled && (
                  <div className="mt-1 text-xs text-slate-500">
                    {summary.cancelled_count} cancelled excluded from totals
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Total Volume (FJD)
                </div>
                <div className="mt-2 text-2xl font-bold text-emerald-700">
                  FJD {formatNumber(summary.total_fjd_volume)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Total Fees
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  FJD {formatNumber(summary.total_fees)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                  Total GST
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  FJD {formatNumber(summary.total_gst)}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Breakdowns */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* By Type */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <ArrowRightLeft className="h-4 w-4 text-slate-500" />
              By Transaction Type
            </div>
            <div className="space-y-2 text-sm">
              {Object.keys(summary.by_type || {}).length === 0 ? (
                <p className="text-slate-400">No data</p>
              ) : (
                Object.entries(summary.by_type).map(([type, stats]) => (
                  <div
                    key={type}
                    className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0"
                  >
                    <div>
                      <div className="font-medium text-slate-800">{type}</div>
                      <div className="text-xs text-slate-500">
                        {stats.count} txns
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-slate-900">
                        FJD {formatNumber(stats.fjd_volume)}
                      </div>
                      <div className="text-xs text-slate-500">
                        Fees: {formatNumber(stats.fees)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* By Currency */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Coins className="h-4 w-4 text-slate-500" />
              By Currency Pair
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto text-sm">
              {Object.keys(summary.by_currency || {}).length === 0 ? (
                <p className="text-slate-400">No data</p>
              ) : (
                Object.entries(summary.by_currency).map(([pair, stats]) => (
                  <div
                    key={pair}
                    className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0"
                  >
                    <div>
                      <div className="font-medium text-slate-800">{pair}</div>
                      <div className="text-xs text-slate-500">
                        {stats.count} txns
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-slate-900">
                        FJD {formatNumber(stats.fjd_volume)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* By Teller */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Users className="h-4 w-4 text-slate-500" />
              By Teller
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto text-sm">
              {Object.keys(summary.by_teller || {}).length === 0 ? (
                <p className="text-slate-400">No data</p>
              ) : (
                Object.entries(summary.by_teller).map(([teller, stats]) => (
                  <div
                    key={teller}
                    className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-slate-800">
                        {teller}
                      </div>
                      <div className="text-xs text-slate-500">
                        {stats.count} txns
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-semibold text-slate-900">
                        FJD {formatNumber(stats.fjd_volume)}
                      </div>
                      <div className="text-xs text-slate-500">
                        Fees: {formatNumber(stats.fees)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-800">
              Transactions ({filteredTransactions.length})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date / Time</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Customer / Dealer</th>
                  <th className="px-4 py-3">Currency</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">FJD Equiv.</th>
                  <th className="px-4 py-3 text-right">Fee</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Teller</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {loading ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      Loading daily report...
                    </td>
                  </tr>
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No transactions found for the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => (
                    <tr
                      key={`${tx.doctype}-${tx.name}`}
                      className="hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">
                        <div>{tx.posting_date}</div>
                        <div className="text-slate-400">{tx.posting_time.split('.')[0]}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-medium text-slate-800">
                        {tx.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="font-medium text-slate-800">
                          {tx.transaction_type}
                        </div>
                        <div className="text-xs text-slate-500">
                          {tx.sub_type}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">
                        {tx.customer_name || tx.customer_id || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs font-medium text-slate-700">
                        {tx.from_currency || "—"} → {tx.to_currency || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium text-slate-900">
                        {formatNumber(tx.amount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold text-emerald-700">
                        {formatNumber(tx.fjd_equivalent)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-700">
                        {formatNumber(tx.service_fee)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">
                        {tx.warehouse || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">
                        {tx.owner || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tx.status === "Cancelled"
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-100 text-emerald-700"
                            }`}
                        >
                          {tx.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DailyReport;
