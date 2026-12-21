import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/layout/Navbar";
import { sessionAxios as axios } from "../api/sessionClient.js";
import { Search } from "lucide-react";

const getPageNumbers = (currentPage, totalPages) => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) pages.push("...");
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  if (end < totalPages - 1) pages.push("...");
  pages.push(totalPages);
  return pages;
};

const SanctionList = () => {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [entryType, setEntryType] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sourceName, setSourceName] = useState("All");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [entries, setEntries] = useState([]);
  const [sources, setSources] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get(
        "/api/method/moneygram.moneygram.api.sanction_list.get_sanction_list",
        {
          params: {
            search: debouncedSearch,
            entry_type: entryType,
            status: statusFilter,
            source_name: sourceName,
            page,
            page_size: pageSize,
          },
        }
      );
      const data = res?.data?.message;
      if (data?.status === "success") {
        setEntries(data.entries || []);
        setTotal(data.total || 0);
        setTotalAll(data.total_all || 0);
        setTotalPages(data.total_pages || 1);
        setSources(data.sources || []);
      } else {
        setError(data?.message || "Failed to load sanction list.");
      }
    } catch (err) {
      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Error loading sanction list."
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, entryType, statusFilter, sourceName, page, pageSize]);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);
  const pageNumbers = useMemo(
    () => getPageNumbers(page, totalPages),
    [page, totalPages]
  );

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#14171F]">
      <Navbar />

      <main className="mx-auto w-[80%] py-8">
        {/* Header */}
        <div className="mb-6 flex items-start justify-between gap-6">
          <div>
            <h1 className="m-0 text-[28px] font-bold leading-[36px] text-[#14171F]">
              Sanction list
            </h1>
            <div className="mt-1 text-[14px] text-[#4A5160]">
              UN sanctioned individuals and entities ·{" "}
              {totalAll.toLocaleString()} entries
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate("/sanction-list/create")}
            className="inline-flex h-12 cursor-pointer items-center rounded-[12px] border-0 bg-[#C8102E] px-6 text-[15px] font-semibold text-white hover:bg-[#A60D25]"
          >
            Add entry
          </button>
        </div>

        {/* Main Card */}
        <div className="overflow-hidden rounded-[16px] border border-[#E3E6EB] bg-white">
          {/* Filters */}
          <div className="flex flex-wrap items-end gap-3 px-6 py-5">
            <label className="relative min-w-[260px] flex-[2]">
              <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                Search
              </span>
              <Search
                size={18}
                className="pointer-events-none absolute left-3.5 top-[41px] text-[#5B6270]"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Reference number, name or alias"
                className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white pl-[42px] pr-3.5 text-[15px] font-medium text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:border-[#14171F] focus:outline-none"
              />
            </label>

            <label className="min-w-[150px] flex-1">
              <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                Type
              </span>
              <select
                value={entryType}
                onChange={(e) => {
                  setEntryType(e.target.value);
                  setPage(1);
                }}
                className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] focus:border-[#14171F] focus:outline-none"
              >
                <option value="All">All types</option>
                <option value="Individual">Individual</option>
                <option value="Entity">Entity</option>
              </select>
            </label>

            <label className="min-w-[150px] flex-1">
              <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                Status
              </span>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] focus:border-[#14171F] focus:outline-none"
              >
                <option value="All">Active and inactive</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>

            <label className="min-w-[150px] flex-1">
              <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                Source
              </span>
              <select
                value={sourceName}
                onChange={(e) => {
                  setSourceName(e.target.value);
                  setPage(1);
                }}
                className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] focus:border-[#14171F] focus:outline-none"
              >
                <option value="All">All sources</option>
                {sources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 pb-3 text-[14px] text-[#4A5160]">
            <span>
              Showing{" "}
              <strong className="text-[#14171F]">
                {startItem}–{endItem}
              </strong>{" "}
              of{" "}
              <strong className="text-[#14171F]">
                {total.toLocaleString()}
              </strong>
            </span>
            <span>Sorted by primary name, A to Z</span>
          </div>

          {error && (
            <div className="mx-6 mb-4 rounded-[10px] border border-[#F3C6CE] bg-[#FDF1F3] px-4 py-3 text-[14px] font-medium text-[#9E0C24]">
              {error}
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto">
            <div className="min-w-[920px]">
              {/* Header Row */}
              <div className="grid min-h-[44px] grid-cols-[120px_1.7fr_110px_1fr_120px_1.1fr_100px] items-center gap-4 bg-[#FAFAFB] px-6 text-[13px] font-semibold text-[#5B6270]">
                <span>Reference</span>
                <span>Primary name</span>
                <span>Type</span>
                <span>Nationality</span>
                <span>Date of birth</span>
                <span>Source</span>
                <span>Status</span>
              </div>

              {/* Body Rows */}
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="grid min-h-[64px] animate-pulse grid-cols-[120px_1.7fr_110px_1fr_120px_1.1fr_100px] items-center gap-4 border-t border-[#E3E6EB] px-6"
                  >
                    <div className="h-4 w-20 rounded bg-slate-200" />
                    <div className="h-4 w-48 rounded bg-slate-200" />
                    <div className="h-4 w-16 rounded bg-slate-200" />
                    <div className="h-4 w-24 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded bg-slate-200" />
                    <div className="h-4 w-24 rounded bg-slate-200" />
                    <div className="h-7 w-16 rounded-full bg-slate-200" />
                  </div>
                ))
              ) : entries.length === 0 ? (
                <div className="border-t border-[#E3E6EB] px-6 py-10 text-center text-[15px] text-[#5B6270]">
                  No sanction list entries match your filters.
                </div>
              ) : (
                entries.map((entry) => (
                  <div
                    key={entry.name}
                    onClick={() =>
                      navigate(
                        `/sanction-list/${encodeURIComponent(entry.reference_number)}`
                      )
                    }
                    className="grid min-h-[64px] cursor-pointer grid-cols-[120px_1.7fr_110px_1fr_120px_1.1fr_100px] items-center gap-4 border-t border-[#E3E6EB] px-6 py-2.5 text-[15px] transition-colors hover:bg-[#FAFAFB]"
                  >
                    <strong className="tabular-nums text-[#14171F]">
                      {entry.reference_number}
                    </strong>

                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[#14171F]">
                        {entry.primary_name}
                      </strong>
                      {entry.alias_count > 0 && (
                        <span className="inline-flex h-6 items-center rounded-full bg-[#EEF0F3] px-2.5 text-[12px] font-semibold text-[#2C323D]">
                          +{entry.alias_count}{" "}
                          {entry.alias_count === 1 ? "alias" : "aliases"}
                        </span>
                      )}
                    </div>

                    <span className="text-[#14171F]">{entry.entry_type}</span>

                    <span className="text-[#14171F]">
                      {entry.nationality || "—"}
                    </span>

                    <span className="tabular-nums text-[#14171F]">
                      {entry.date_of_birth || "—"}
                    </span>

                    <span className="text-[#14171F]">
                      {entry.source_name || "—"}
                      {entry.source_date && (
                        <span className="block text-[13px] font-normal text-[#5B6270]">
                          {entry.source_date}
                        </span>
                      )}
                    </span>

                    <span>
                      <span
                        className={`inline-flex h-8 items-center rounded-full px-3 text-[13px] font-semibold ${entry.is_active
                          ? "bg-[#E3F3EA] text-[#0B5A33]"
                          : "bg-[#EEF0F3] text-[#2C323D]"
                          }`}
                      >
                        {entry.is_active ? "Active" : "Inactive"}
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E3E6EB] bg-[#FAFAFB] px-6 py-4">
            <label className="flex items-center gap-2 text-[14px] text-[#4A5160]">
              Rows per page
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-10 w-[84px] rounded-[10px] border border-[#BFC5CE] bg-white px-2.5 text-[14px] font-medium text-[#14171F] focus:border-[#14171F] focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>

            <nav
              aria-label="Pagination"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-10 min-w-[40px] rounded-[10px] border border-[#BFC5CE] bg-white px-3 text-[14px] font-semibold text-[#14171F] disabled:cursor-not-allowed disabled:text-[#5B6270] disabled:opacity-60"
              >
                Previous
              </button>

              {pageNumbers.map((item, idx) =>
                item === "..." ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="px-1.5 text-[14px] text-[#5B6270]"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPage(item)}
                    aria-current={page === item ? "page" : undefined}
                    className={`h-10 min-w-[40px] rounded-[10px] border px-2.5 text-[14px] font-semibold ${page === item
                      ? "border-[#14171F] bg-[#14171F] text-white"
                      : "border-[#BFC5CE] bg-white text-[#14171F] hover:bg-[#F4F5F7]"
                      }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-10 min-w-[40px] rounded-[10px] border border-[#BFC5CE] bg-white px-3 text-[14px] font-semibold text-[#14171F] disabled:cursor-not-allowed disabled:text-[#5B6270] disabled:opacity-60"
              >
                Next
              </button>
            </nav>
          </div>
        </div>
      </main>
    </div>
  );
};

export default SanctionList;
