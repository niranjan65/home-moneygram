import { sessionFetch as fetch } from "../api/sessionClient.js";
//MoneyTransfer.jsx
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { sessionAxios as axios } from "../api/sessionClient.js";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";
import { useERPFileUpload } from "../hooks/useERPFileUpload";
import { useUser } from "../context/UserContext";
import { getCustomerById, createCustomer, updateCustomer, fetchNewCustomerId, updateCustomerRiskLevel } from "../features/exchange/api/customer";
import { fetchCustomerLastTransaction, extractMoneyTransferPrefill } from "../features/exchange/api/lastTransaction";
import DocumentUploadTable from "../components/money-transfer-new/DocumentUploadTable";
import { ExchangeProgressAccordionComponent as ExchangeProgressAccordion, transferProgressSections } from "../components/exchange-new/ExchangeProgressAccordion";
import TransactionTabBar from "../components/common/TransactionTabBar";
import { SanctionMatchModal } from "../components/sanctions/SanctionMatchModal";
import BoardRatesBar from "../components/common/BoardRatesBar";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  RotateCcw,
  User,
  UserPlus,
  Phone,
  Search,
  RefreshCw,
  X,
  Check,
  Hash,
  FileText,
} from "lucide-react";
import { useAppConfiguration } from "../hooks/useAppConfiguration";
import { createMoneyTransfer } from "../features/exchange/api/createMoneyTransfer";
import TransferAmountSection from "../components/money-transfer-new/TransferAmountSection";
import { DenominationPanel } from "../components/money-transfer-new/DenominationPanel";
import { RbfComplianceSection } from "../components/money-transfer-new/RbfComplianceSection";
import { MoneyTransferInvoiceDocument } from "../components/money-transfer-new/MoneyTransferInvoice";
import { CustomerPhotoCard } from "../components/money-transfer-new/CustomerPhotoCard";
import { CurrencyInput } from "../components/common/CurrencyInput";
import PhoneNumberInput from "../components/common/PhoneNumberInput";
import {
  normalizePhoneInputValue,
  validatePhoneNumber,
} from "../utils/phoneValidation";
import { useBaseCurrency } from "../hooks/useDenomination";
import { useCountries } from "../hooks/useCountry";
import { buildApiUrl, getFetchOptions } from "../features/exchange/config/erpConfig";
import { useSettings } from "../context/SettingsContext";
import { validateStockAvailability } from "../hooks/useStockValidation";
import { useLocation, Link, useNavigate } from "react-router-dom";
import {
  sanitizeCustomerInput,
  isAllowedCustomerChar,
  sanitizeAlphanumericWithSpaces,
  isAllowedAlphanumericWithSpaces,
  sanitizeLettersWithSpaces,
  isAllowedLettersWithSpaces,
  sanitizeDigitsOnly,
  isAllowedDigitsOnly,
} from "../utils/sanitizeInput";
import {
  buildFullName,
  splitFullNameFallback,
  resolveCustomerNameParts,
} from "../utils/customerName";
import { validateCustomerChecklistInfo } from "../utils/customerInfoChecklist";

// ── ID Expiry Calculation Helper ──────────────────────────────────────────────
export const getIdExpiryStatus = (rawDate) => {
  if (!rawDate) {
    return {
      isExpired: false,
      isExpiringSoon: false,
      daysDiff: null,
      daysExpired: 0,
      formattedDate: "",
    };
  }

  let expDate = null;
  if (rawDate instanceof Date) {
    if (!isNaN(rawDate.getTime())) {
      expDate = new Date(rawDate.getFullYear(), rawDate.getMonth(), rawDate.getDate());
    }
  } else if (typeof rawDate === "string") {
    const trimmed = rawDate.trim();
    if (!trimmed) {
      return {
        isExpired: false,
        isExpiringSoon: false,
        daysDiff: null,
        daysExpired: 0,
        formattedDate: "",
      };
    }
    const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10);
      const month = parseInt(isoMatch[2], 10) - 1;
      const day = parseInt(isoMatch[3], 10);
      expDate = new Date(year, month, day);
    } else {
      const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10) - 1;
        const year = parseInt(dmyMatch[3], 10);
        expDate = new Date(year, month, day);
      } else {
        const parsed = new Date(trimmed);
        if (!isNaN(parsed.getTime())) {
          expDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
        }
      }
    }
  }

  if (!expDate || isNaN(expDate.getTime())) {
    return {
      isExpired: false,
      isExpiringSoon: false,
      daysDiff: null,
      daysExpired: 0,
      formattedDate: typeof rawDate === "string" ? rawDate : "",
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysDiff = Math.round((expDate.getTime() - today.getTime()) / msPerDay);
  const isExpired = daysDiff < 0;
  const daysExpired = isExpired ? Math.abs(daysDiff) : 0;
  const isExpiringSoon = !isExpired && daysDiff <= 30;

  const yyyy = expDate.getFullYear();
  const mm = String(expDate.getMonth() + 1).padStart(2, "0");
  const dd = String(expDate.getDate()).padStart(2, "0");
  const formattedDate = `${yyyy}-${mm}-${dd}`;

  return {
    isExpired,
    daysExpired,
    isExpiringSoon,
    daysDiff,
    expiryDate: expDate,
    formattedDate,
  };
};

// ── Fuzzy Customer Autocomplete Input for full_name / phone_number ────────────
function CustomerAutocompleteInput({
  value,
  onChange,
  onSelectCustomer,
  onClear,
  onAddFromSearch,
  selectedCustomerName = "",
  inputStyle,
  disabled,
  loginUser,
  searchField = "name", // "name" | "phone"
  placeholder = "Search customer by name, ID, or phone number...",
  hasError = false,
  isUnifiedSearch = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(
    isUnifiedSearch
      ? sanitizeAlphanumericWithSpaces(value || "")
      : sanitizeCustomerInput(value || "")
  );
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef(null);
  const debounceRef = useRef(null);
  const masterListRef = useRef([]);
  const activeSearchTermRef = useRef("");

  // Sync internal query when value prop changes externally
  useEffect(() => {
    setQuery(
      searchField === "phone"
        ? (value || "").replace(/\D/g, "")
        : isUnifiedSearch
          ? sanitizeAlphanumericWithSpaces(value || "")
          : sanitizeCustomerInput(value || "")
    );
  }, [value, searchField, isUnifiedSearch]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Fetch customers from backend API
  const searchCustomers = useCallback(
    async (searchTerm = "") => {
      if (!loginUser?.user) return;
      const trimmedTerm = searchTerm.trim();
      activeSearchTermRef.current = trimmedTerm.toLowerCase();
      setLoading(true);
      try {
        const authHeaders = {
        };

        const res = await axios.get(
          "/api/method/moneygram.moneygram.api.get_transactions.get_customers_list",
          {
            params: {
              search: trimmedTerm || undefined,
              limit: 25,
            },
            headers: authHeaders,
          }
        );
        let list = res.data?.message ?? [];
        if (!Array.isArray(list)) list = [];

        // Exclude Dealer and Warehouse customer groups
        list = list.filter((c) => {
          const grp = (c?.customer_group || "").trim().toLowerCase();
          return grp !== "dealer" && grp !== "warehouse branch" && grp !== "warehouse vault";
        });

        // Direct search on Customer DocType by mobile_no if searchField is phone
        if (searchField === "phone" && trimmedTerm) {
          try {
            const phoneFilters = [
              ["mobile_no", "like", `%${trimmedTerm}%`],
              ["customer_group", "not in", ["Warehouse Branch", "Warehouse Vault", "Dealer"]]
            ];
            const directCustRes = await axios.get("/api/resource/Customer", {
              params: {
                filters: JSON.stringify(phoneFilters),
                fields: JSON.stringify([
                  "name",
                  "customer_name",
                  "customer_group",
                  "custom_customer_id",
                  "custom_full_name",
                  "custom_first_name",
                  "custom_middle_name",
                  "custom_last_name",
                  "custom_second_last_name_family_name",
                  "custom_date_of_birth",
                  "mobile_no",
                  "custom_government_id",
                  "custom_passport_number",
                  "custom_drivers_licence_number",
                  "custom_voter_id_number",
                  "custom_tin_number",
                  "image",
                ]),
                limit_page_length: 25,
              },
              headers: authHeaders,
            });
            const directCusts = directCustRes.data?.data ?? [];
            directCusts.forEach((dc) => {
              if ((dc.customer_group || "").trim().toLowerCase() === "dealer") return;
              dc.customer_id = dc.custom_customer_id || dc.name;
              dc.phone_number = dc.mobile_no || "";
              if (!list.some((existing) => existing.name === dc.name)) {
                list.push(dc);
              }
            });
          } catch (e) {
            console.warn("Direct Customer mobile_no search query error:", e);
          }
        }

        // Direct search on Customer DocType by custom_customer_id or name if searchField is id
        if (searchField === "id" && trimmedTerm) {
          try {
            const idTerm = trimmedTerm;
            const directCustRes = await axios.get("/api/resource/Customer", {
              params: {
                filters: JSON.stringify([
                  ["customer_group", "not in", ["Warehouse Branch", "Warehouse Vault", "Dealer"]],
                ]),
                or_filters: JSON.stringify([
                  ["custom_customer_id", "like", `%${idTerm}%`],
                  ["name", "like", `%${idTerm}%`],
                ]),
                fields: JSON.stringify([
                  "name",
                  "customer_name",
                  "customer_group",
                  "custom_customer_id",
                  "custom_full_name",
                  "custom_first_name",
                  "custom_middle_name",
                  "custom_last_name",
                  "custom_second_last_name_family_name",
                  "custom_date_of_birth",
                  "mobile_no",
                  "custom_government_id",
                  "custom_passport_number",
                  "custom_drivers_licence_number",
                  "custom_voter_id_number",
                  "custom_tin_number",
                  "custom_government_document",
                  "image",
                  "custom_risk_level",
                ]),
                limit_page_length: 25,
              },
              headers: authHeaders,
            });
            const directCusts = directCustRes.data?.data ?? [];
            directCusts.forEach((dc) => {
              if ((dc.customer_group || "").trim().toLowerCase() === "dealer") return;
              dc.customer_id = dc.custom_customer_id || dc.name;
              dc.phone_number = dc.mobile_no || "";
              if (!list.some((existing) => existing.name === dc.name)) {
                list.push(dc);
              }
            });
          } catch (e) {
            console.warn("Direct Customer ID search query error:", e);
          }
        }

        // Direct search on Customer DocType by name, ID, or phone if searchField is name
        if (searchField === "name" && trimmedTerm) {
          try {
            const nameTerm = trimmedTerm;
            const directCustRes = await axios.get("/api/resource/Customer", {
              params: {
                filters: JSON.stringify([
                  ["customer_group", "not in", ["Warehouse Branch", "Warehouse Vault", "Dealer"]],
                ]),
                or_filters: JSON.stringify([
                  ["mobile_no", "like", `%${nameTerm}%`],
                  ["custom_customer_id", "like", `%${nameTerm}%`],
                  ["custom_full_name", "like", `%${nameTerm}%`],
                  ["custom_first_name", "like", `%${nameTerm}%`],
                  ["custom_last_name", "like", `%${nameTerm}%`],
                  ["customer_name", "like", `%${nameTerm}%`],
                  ["name", "like", `%${nameTerm}%`],
                ]),
                fields: JSON.stringify([
                  "name",
                  "customer_name",
                  "customer_group",
                  "custom_customer_id",
                  "custom_full_name",
                  "custom_first_name",
                  "custom_middle_name",
                  "custom_last_name",
                  "custom_second_last_name_family_name",
                  "custom_date_of_birth",
                  "mobile_no",
                  "custom_government_id",
                  "custom_passport_number",
                  "custom_drivers_licence_number",
                  "custom_voter_id_number",
                  "custom_tin_number",
                  "custom_government_document",
                  "image",
                  "custom_risk_level",
                ]),
                limit_page_length: 25,
              },
              headers: authHeaders,
            });
            const directCusts = directCustRes.data?.data ?? [];
            directCusts.forEach((dc) => {
              if ((dc.customer_group || "").trim().toLowerCase() === "dealer") return;
              dc.customer_id = dc.custom_customer_id || dc.name;
              dc.phone_number = dc.mobile_no || "";
              if (!list.some((existing) => existing.name === dc.name)) {
                list.push(dc);
              }
            });
          } catch (e) {
            console.warn("Direct Customer Name search query error:", e);
          }
        }

        // Check if any returned customers lack mobile_no, and fetch directly from Customer doctype
        const missingPhoneNames = list
          .filter((c) => !c.mobile_no && !c.phone_number)
          .map((c) => c.name);
        if (missingPhoneNames.length > 0) {
          try {
            const custLookupRes = await axios.get("/api/resource/Customer", {
              params: {
                filters: JSON.stringify([["name", "in", missingPhoneNames]]),
                fields: JSON.stringify(["name", "mobile_no"]),
                limit_page_length: missingPhoneNames.length,
              },
              headers: authHeaders,
            });
            const lookupList = custLookupRes.data?.data ?? [];
            const phoneMap = {};
            lookupList.forEach((cd) => {
              if (cd.mobile_no) phoneMap[cd.name] = cd.mobile_no;
            });
            list.forEach((c) => {
              if ((!c.mobile_no || !c.phone_number) && phoneMap[c.name]) {
                c.mobile_no = phoneMap[c.name];
                c.phone_number = phoneMap[c.name];
              }
            });
          } catch (e) {
            console.warn("Could not batch lookup Customer mobile_no:", e);
          }
        }

        if (Array.isArray(list)) {
          if (!searchTerm && list.length > 0) {
            masterListRef.current = list;
          }
          setCustomers(list);
          if (searchField === "phone" && searchTerm) {
            console.log(
              `📥 [Phone Search API Result] Received ${list.length} customer(s):`,
              list.map((c) => ({
                id: c.custom_customer_id || c.name,
                name: c.custom_full_name || c.customer_name || c.name,
                mobile_no: c.mobile_no,
                phone_number: c.phone_number,
              }))
            );
          }
        }
      } catch (err) {
        console.error("Error searching customers:", err);
      } finally {
        setLoading(false);
      }
    },
    [loginUser, searchField]
  );

  // Initial load: fetch at least 10–25 customers
  useEffect(() => {
    searchCustomers("");
  }, [searchCustomers]);

  // Prevent typing of any disallowed special characters before input is inserted
  const handleBeforeInput = (e) => {
    if (isUnifiedSearch) {
      if (e.data && !isAllowedAlphanumericWithSpaces(e.data)) {
        e.preventDefault();
      }
      return;
    }
    if (searchField === "phone") {
      if (e.data && !/^\d+$/.test(e.data)) {
        e.preventDefault();
      }
      return;
    }
    if (e.data && !isAllowedCustomerChar(e.data)) {
      e.preventDefault();
    }
  };

  // Sanitize text pasted into the input
  const handlePaste = (e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const sanitizeFn =
      searchField === "phone"
        ? (str) => str.replace(/\D/g, "")
        : isUnifiedSearch
          ? sanitizeAlphanumericWithSpaces
          : sanitizeCustomerInput;
    const sanitized = sanitizeFn(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || "";
      const updated = sanitizeFn(
        current.slice(0, start) + sanitized + current.slice(end)
      );
      handleQueryChange(updated);
      const newCursorPos = start + sanitized.length;
      requestAnimationFrame(() => {
        input.setSelectionRange?.(newCursorPos, newCursorPos);
      });
    }
  };

  // Handle typing in input with debounced remote search
  const handleQueryChange = (val) => {
    const sanitizedVal =
      searchField === "phone"
        ? val.replace(/\D/g, "")
        : isUnifiedSearch
          ? sanitizeAlphanumericWithSpaces(val)
          : sanitizeCustomerInput(val);
    setQuery(sanitizedVal);
    onChange(sanitizedVal);
    setIsOpen(true);
    setHighlightedIndex(-1);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      searchCustomers(sanitizedVal);
    }, 250);
  };

  // Fuzzy match scoring function: higher score = closer match
  const getFuzzyScore = (c, q) => {
    if (!q) return 1;
    const cleanQ = q.trim().toLowerCase();
    const name = (
      c.custom_full_name ||
      c.customer_name ||
      buildFullName(
        c.custom_first_name || c.first_name,
        c.custom_middle_name || c.middle_name,
        c.custom_last_name || c.last_name,
        c.custom_second_last_name_family_name || c.second_last_name_family_name
      ) ||
      ""
    ).toLowerCase();
    const partsName = [
      c.custom_first_name || c.first_name,
      c.custom_middle_name || c.middle_name,
      c.custom_last_name || c.last_name,
      c.custom_second_last_name_family_name || c.second_last_name_family_name,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const combinedName = `${name} ${partsName}`.trim();
    const id = (c.custom_customer_id || c.customer_id || c.name || "").toLowerCase();
    const idNum = (c.id_number || c.custom_passport_number || c.custom_drivers_licence_number || c.custom_voter_id_number || c.custom_tin_number || "").toLowerCase();
    const dob = (c.custom_date_of_birth || c.dob || "").toLowerCase();
    const phone = (c.phone_number || c.mobile_no || c.phone || "").toLowerCase();
    const phoneDigits = phone.replace(/[\s\-\(\)\+]/g, "");
    const cleanDigits = cleanQ.replace(/[\s\-\(\)\+]/g, "");

    // Phone matches
    if (cleanDigits && phoneDigits) {
      if (phoneDigits === cleanDigits) return 100;
      if (phoneDigits.endsWith(cleanDigits)) return 98;
      if (phoneDigits.startsWith(cleanDigits)) return 96;
      if (cleanDigits.endsWith(phoneDigits)) return 94;
      if (phoneDigits.includes(cleanDigits) || cleanDigits.includes(phoneDigits)) return 90;
    }

    if (phone && phone.includes(cleanQ)) return 88;

    if (searchField === "phone") {
      if (id === cleanQ) return 80;
      if (name === cleanQ) return 75;
      if (id.startsWith(cleanQ)) return 70;
      if (combinedName.includes(cleanQ)) return 60;
      return 0;
    }

    if (searchField === "id") {
      if (id === cleanQ) return 100;
      if (id.startsWith(cleanQ)) return 95;
      if (id.endsWith(cleanQ)) return 90;
      if (id.includes(cleanQ)) return 85;
      if (name === cleanQ) return 70;
      if (combinedName.includes(cleanQ)) return 60;
      return 0;
    }

    if (id === cleanQ) return 100;
    if (name === cleanQ || partsName === cleanQ) return 95;
    if (idNum === cleanQ) return 90;
    if (id.startsWith(cleanQ)) return 85;
    if (name.startsWith(cleanQ) || partsName.startsWith(cleanQ)) return 80;
    if (idNum.startsWith(cleanQ)) return 75;
    if (dob.includes(cleanQ)) return 70;
    const tokens = cleanQ.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => combinedName.includes(t))) return 65;
    if (combinedName.includes(cleanQ)) return 60;
    if (id.includes(cleanQ)) return 55;
    if (idNum.includes(cleanQ)) return 50;

    return 0;
  };

  // Visible customers sorted by highest match score
  const visibleCustomers = useMemo(() => {
    const q = (query || "").trim().toLowerCase();
    const source = (masterListRef.current.length > 0 ? masterListRef.current : customers)
      .filter((c) => (c?.customer_group || "").trim().toLowerCase() !== "dealer");

    if (!q) {
      return source.slice(0, 20);
    }

    const scored = [];
    const seen = new Set();

    customers.forEach((c) => {
      if ((c?.customer_group || "").trim().toLowerCase() === "dealer") return;
      const cId = c?.custom_customer_id || c?.name;
      if (!cId || seen.has(cId)) return;
      seen.add(cId);
      let score = getFuzzyScore(c, q);
      if (score === 0) {
        if (activeSearchTermRef.current === q) {
          // Backend search found this customer for the current query
          score = 80;
        } else {
          return;
        }
      }
      scored.push({ c, score });
    });

    masterListRef.current.forEach((c) => {
      if ((c?.customer_group || "").trim().toLowerCase() === "dealer") return;
      const cId = c?.custom_customer_id || c?.name;
      if (!cId || seen.has(cId)) return;
      seen.add(cId);
      const score = getFuzzyScore(c, q);
      if (score > 0) scored.push({ c, score });
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.map((item) => item.c).slice(0, 20);
  }, [customers, query, searchField]);

  const handleSelect = (c) => {
    if ((c?.customer_group || "").trim().toLowerCase() === "dealer") return;
    const chosenVal =
      searchField === "phone"
        ? (c.phone_number || c.mobile_no || c.phone || "")
        : searchField === "id"
          ? (c.custom_customer_id || c.customer_id || c.name || "")
          : (c.custom_full_name || c.customer_name || c.custom_customer_id || c.customer_id || c.name || "");
    const sanitizedChosen = isUnifiedSearch ? chosenVal : sanitizeCustomerInput(chosenVal);
    setQuery(sanitizedChosen);
    setIsOpen(false);
    onSelectCustomer(c);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setIsOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIsOpen(true);
      setHighlightedIndex((prev) =>
        prev < visibleCustomers.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : visibleCustomers.length - 1
      );
    } else if (
      e.key === "Enter" &&
      isOpen &&
      highlightedIndex >= 0 &&
      visibleCustomers[highlightedIndex]
    ) {
      e.preventDefault();
      handleSelect(visibleCustomers[highlightedIndex]);
    }
  };

  const trimmedQuery = (query || "").trim();
  const hasAddableInput = /\p{L}/u.test(trimmedQuery) || /\d/.test(trimmedQuery);
  const canShowAddButton =
    Boolean(onAddFromSearch) &&
    !disabled &&
    !loading &&
    Boolean(trimmedQuery) &&
    hasAddableInput;

  return (
    <div className="relative w-full min-w-0" ref={containerRef}>
      <div className="flex items-stretch gap-2 w-full">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            name={`search_customer_${searchField}_field`}
            id={`search_customer_${searchField}_input`}
            inputMode={searchField === "phone" ? "numeric" : undefined}
            pattern={searchField === "phone" ? "[0-9]*" : undefined}
            className={
              inputStyle
                ? `${inputStyle} pr-16`
                : `w-full min-w-0 box-border bg-surface border ${hasError ? "border-danger-border bg-danger-bg" : "border-line"
                } text-ink rounded-xl px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-surface placeholder:text-muted transition-all duration-200 pr-16`
            }
            value={query}
            disabled={disabled}
            placeholder={placeholder}
            autoComplete="one-time-code"
            data-lpignore="true"
            data-1p-ignore="true"
            data-form-type="other"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            onFocus={() => {
              setIsOpen(true);
              if (customers.length === 0) {
                searchCustomers("");
              }
            }}
            onBeforeInput={handleBeforeInput}
            onPaste={handlePaste}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-muted">
            {Boolean(query || selectedCustomerName) && !disabled && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setIsOpen(false);
                  if (onClear) {
                    onClear();
                  } else {
                    onChange("");
                  }
                }}
                title="Clear search"
                className="p-0.5 rounded-md text-muted hover:text-ink hover:bg-surface-alt transition-colors"
              >
                <X size={13} />
              </button>
            )}
            <span className="pointer-events-none">
              {loading ? (
                <RefreshCw size={14} className="animate-spin text-brand-600" />
              ) : (
                <Search size={14} />
              )}
            </span>
          </div>
        </div>
        {canShowAddButton && (
          <button
            type="button"
            onClick={() => {
              onAddFromSearch(trimmedQuery);
              setIsOpen(false);
            }}
            title={
              /[A-Za-z]/.test(trimmedQuery)
                ? "Add this name to new customer fields"
                : "Add this number to phone field"
            }
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <UserPlus size={14} />
            <span>Add</span>
          </button>
        )}
      </div>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-full min-w-full bg-surface border border-line rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in duration-100">
          <div className="px-3.5 py-2 bg-surface-alt border-b border-line flex items-center justify-between text-[11px] text-muted font-medium">
            <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted">
              {searchField === "phone" ? (
                <Phone size={12} className="text-brand-600" />
              ) : searchField === "id" ? (
                <Hash size={12} className="text-brand-600" />
              ) : (
                <User size={12} className="text-brand-600" />
              )}
              {searchField === "phone"
                ? "Matching Customers by Phone"
                : searchField === "id"
                  ? "Matching Customers by Customer ID"
                  : "Matching Customers"}{" "}
              ({visibleCustomers.length})
            </span>
            {loading ? (
              <span className="flex items-center gap-1 text-muted text-[10px] font-medium">
                <RefreshCw size={10} className="animate-spin text-muted" /> Searching…
              </span>
            ) : (
              <span className="text-[10px] text-muted font-medium">Select to auto-populate</span>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-line">
            {loading && visibleCustomers.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-muted flex items-center justify-center gap-2">
                <RefreshCw size={13} className="animate-spin text-muted" />
                <span>Searching customer records…</span>
              </div>
            ) : visibleCustomers.length === 0 ? (
              <div className="px-4 py-4 text-center text-xs text-muted">
                <p className="font-semibold text-ink">No matching customer found</p>
                <p className="text-[11px] text-muted mt-0.5">
                  Try searching by Phone number, Customer ID, Name or ID number
                </p>
              </div>
            ) : (
              visibleCustomers.map((c, idx) => {
                const name = c.custom_full_name || c.customer_name || c.name;
                const cId = c.custom_customer_id || c.customer_id || c.name;
                const idNum = c.id_number || c.custom_passport_number || c.custom_drivers_licence_number || c.custom_voter_id_number || c.custom_tin_number || '';
                const phoneNum = c.phone_number || c.mobile_no || c.phone || c.custom_contact_number || c.contact_number || '';
                const isHighlighted = highlightedIndex === idx;
                const customerExp = getIdExpiryStatus(c.custom_id_expiry_date || c.id_expiry_date);
                return (
                  <div
                    key={c.name}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(c);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className={`px-3.5 py-2.5 cursor-pointer transition-colors flex items-center justify-between ${isHighlighted
                      ? "bg-danger-bg text-brand-600"
                      : "hover:bg-chip text-ink"
                      }`}
                  >
                    <div className="truncate pr-2 flex-1 min-w-0">
                      <div
                        className={`text-xs ${isHighlighted ? "font-bold text-brand-600" : "font-medium text-ink"
                          } truncate flex items-center gap-2`}
                      >
                        {searchField === "id" ? (
                          <>
                            <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 bg-danger-bg text-brand-600 rounded">
                              {cId}
                            </span>
                            <span className="font-semibold">{name}</span>
                          </>
                        ) : (
                          <>
                            <span>{name}</span>
                            <span className="font-mono text-overline font-semibold px-1.5 py-0.5 bg-chip rounded text-muted">
                              {cId}
                            </span>
                          </>
                        )}
                        {customerExp.isExpired && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-overline font-semibold bg-danger-bg text-danger-fg border border-danger-border shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-danger-fg animate-pulse"></span>
                            Expired ID
                          </span>
                        )}
                      </div>
                      <div className="text-caption text-muted font-mono truncate mt-0.5 flex items-center flex-wrap gap-x-2">
                        {phoneNum ? (
                          <strong className="text-ink">📞 {phoneNum}</strong>
                        ) : (
                          <span className="italic text-muted">No phone attached</span>
                        )}
                        {c.custom_date_of_birth ? <span>• DOB: {c.custom_date_of_birth}</span> : null}
                        {idNum ? <span>• ID: {idNum}</span> : null}
                        {customerExp.formattedDate ? (
                          customerExp.isExpired ? (
                            <span className="text-red-600 font-bold">
                              • Exp: {customerExp.formattedDate} (Expired {customerExp.daysExpired}d ago)
                            </span>
                          ) : (
                            <span>• Exp: {customerExp.formattedDate}</span>
                          )
                        ) : null}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                      <span className={isHighlighted ? "text-[#E00000]" : "text-gray-600"}>
                        Select &rarr;
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const MoneyTransferNew = () => {
  const location = useLocation();
  const requestedTransferType = new URLSearchParams(location.search).get("type");
  const launchTransferType = ["Send", "Receive"].includes(requestedTransferType) ? requestedTransferType : "Send";
  console.log("🚨🚨🚨 NEW MONEY TRANSFER FILE IS RUNNING 🚨🚨🚨");
  const { uploadFile } = useERPFileUpload();
  const loginUser = useUser();

  const { potOptions, loading: potLoading, error: potError } = useAppConfiguration();
  const [metaFields, setMetaFields] = useState([]);
  const navigate = useNavigate();
  const [form, setForm] = useState({
    transfer_type: launchTransferType,
    first_name: "",
    middle_name: "",
    last_name: "",
    second_last_name_family_name: "",
    full_name: "",
    custom_full_name: "",
    oet_code: "",
    risk_level: "",
    beneficiary_name: "",
    destination_country: "",
    foreign_amount: "",
    exchange_rate: "",
    exchange_ate: "",
    fees_charged: "",
    sender_name: "",
    sent_country: "",
  });


  const [currencyDenominationRows, setCurrencyDenominationRows] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [enableSplitPayout, setEnableSplitPayout] = useState(false);
  const [splitLegs, setSplitLegs] = useState([]);
  const [splitConsent, setSplitConsent] = useState(false);
  const [successInfo, setSuccessInfo] = useState(null);
  const successAlertRef = useRef(null);

  // Automatically scroll to the success alert banner when backend responds
  useEffect(() => {
    if (successInfo) {
      const scrollTimer = setTimeout(() => {
        const el = successAlertRef.current || document.getElementById("success-info-banner");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }, 100);
      return () => clearTimeout(scrollTimer);
    }
  }, [successInfo]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [complianceAssessment, setComplianceAssessment] = useState(null);
  const [complianceConfig, setComplianceConfig] = useState(null);
  const missingComplianceDocs = useMemo(() => {
    return complianceAssessment?.missing_documents || [];
  }, [complianceAssessment]);
  const hasMissingComplianceDocs = missingComplianceDocs.length > 0;
  const isComplianceEmpty = useMemo(() => {
    const hasPurpose = Boolean(form.rbf_purpose && String(form.rbf_purpose).trim());
    const hasSource = Boolean(
      (form.rbf_source_of_funds && String(form.rbf_source_of_funds).trim()) ||
      (form.source_of_funds && String(form.source_of_funds).trim())
    );
    const hasDocs = Boolean(
      Array.isArray(form.rbf_documents) &&
      form.rbf_documents.length > 0 &&
      form.rbf_documents.some((d) => d.document_type || d.attachment)
    );
    return !hasPurpose && !hasSource && !hasDocs;
  }, [form.rbf_purpose, form.rbf_source_of_funds, form.source_of_funds, form.rbf_documents]);
  const { data: baseCurrencyData, loading: baseDenomLoading, error: baseDenomError } = useBaseCurrency();
  const { countries: hookCountries, loading: hookCountriesLoading } = useCountries();
  const [linkOptionsMap, setLinkOptionsMap] = useState({});
  const [loadingLinkOptions, setLoadingLinkOptions] = useState({});
  const fetchedDoctypesRef = useRef(new Set());
  const selectedFromDropdownRef = useRef(false);

  // Populate Country options from useCountries hook whenever it resolves
  useEffect(() => {
    if (hookCountries && hookCountries.length > 0) {
      const mapped = hookCountries.map((c) => ({
        value: c.name,
        label: c.country_name || c.name,
      }));
      mapped.sort((a, b) => (a.label || a.value).localeCompare(b.label || b.value));
      fetchedDoctypesRef.current.add("Country");
      setLinkOptionsMap((prev) => {
        if (prev["Country"] && prev["Country"].length > 0) return prev;
        return { ...prev, Country: mapped };
      });
    }
  }, [hookCountries]);

  const fetchLinkOptions = useCallback(
    async (doctype) => {
      if (!doctype) return;
      if (fetchedDoctypesRef.current.has(doctype)) return;
      fetchedDoctypesRef.current.add(doctype);

      try {
        setLoadingLinkOptions((prev) => ({ ...prev, [doctype]: true }));

        const headers = {
          "Content-Type": "application/json",
          ...getFetchOptions().headers,
        };

        const isCountry = doctype.toLowerCase() === "country";
        const url = isCountry
          ? buildApiUrl(
            '/api/resource/Country?fields=["name","country_name"]&limit_page_length=300&order_by=name%20asc'
          )
          : buildApiUrl(
            `/api/resource/${encodeURIComponent(doctype)}?fields=["name"]&limit_page_length=300&order_by=name%20asc`
          );

        const res = await fetch(
          url,
          getFetchOptions({
            method: "GET",
            headers,
          })
        );

        if (res.ok) {
          const json = await res.json();
          const records = json.data || [];
          const mapped = records
            .map((item) => ({
              value: item.name,
              label: item.country_name || item.name,
            }))
            .filter((item) => Boolean(item.value));

          mapped.sort((a, b) =>
            (a.label || a.value).localeCompare(b.label || b.value)
          );

          setLinkOptionsMap((prev) => ({
            ...prev,
            [doctype]: mapped,
          }));
        } else {
          // Fallback if specific fields query failed
          const fallbackRes = await fetch(
            buildApiUrl(`/api/resource/${encodeURIComponent(doctype)}?limit_page_length=300`),
            getFetchOptions({ method: "GET", headers })
          );
          if (fallbackRes.ok) {
            const fallbackJson = await fallbackRes.json();
            const fallbackRecords = fallbackJson.data || [];
            const mapped = fallbackRecords
              .map((item) => ({
                value: item.name,
                label: item.country_name || item.name,
              }))
              .filter((item) => Boolean(item.value));

            mapped.sort((a, b) =>
              (a.label || a.value).localeCompare(b.label || b.value)
            );

            setLinkOptionsMap((prev) => ({
              ...prev,
              [doctype]: mapped,
            }));
          }
        }
      } catch (err) {
        console.error(`Failed to fetch Link options for ${doctype}:`, err);
        fetchedDoctypesRef.current.delete(doctype);
      } finally {
        setLoadingLinkOptions((prev) => ({ ...prev, [doctype]: false }));
      }
    },
    [loginUser]
  );

  // Automatically fetch options for any Link fields present in metaFields
  useEffect(() => {
    if (!metaFields || metaFields.length === 0) return;

    const linkDoctypes = [
      ...new Set(
        metaFields
          .filter(
            (f) =>
              f.fieldtype === "Link" &&
              f.options &&
              !["warehouse", "customer_id", "amended_from"].includes(f.fieldname)
          )
          .map((f) => f.options)
      ),
    ];

    linkDoctypes.forEach((dt) => {
      fetchLinkOptions(dt);
    });
  }, [metaFields, fetchLinkOptions]);

  // console.log("Current User:", loginUser);
  const settings = useSettings();
  const selectedWarehouse =
    settings?.selectedWarehouse ||
    (settings?.warehouses?.length > 0 ? settings.warehouses[0] : null);

  // Stock validation states
  const [stockError, setStockError] = useState("");
  const [stockLoading, setStockLoading] = useState(false);

  // Denomination balance validation states matching MoneyExchange
  const [denomBalanceError, setDenomBalanceError] = useState("");
  const denomStatusRef = useRef({ total: 0, target: 0 });
  const denomErrorRef = useRef(null);

  const [availabilityByDenomination, setAvailabilityByDenomination] = useState({});

  useEffect(() => {
    const warehouseName = selectedWarehouse?.warehouse;
    if (!warehouseName || !baseCurrencyData) {
      setAvailabilityByDenomination({});
      return;
    }

    const allItems = [
      ...((baseCurrencyData.notes || []).map((denom, i) => baseCurrencyData.notes_name?.[i]).filter(Boolean).map(item_code => ({ item_code, requested_qty: 0 }))),
      ...((baseCurrencyData.coins || []).map((denom, i) => baseCurrencyData.coins_name?.[i]).filter(Boolean).map(item_code => ({ item_code, requested_qty: 0 }))),
    ];
    if (allItems.length === 0) {
      setAvailabilityByDenomination({});
      return;
    }

    let active = true;
    validateStockAvailability(allItems, warehouseName, loginUser)
      .then(res => {
        if (!active || !res?.qtyMap) return;
        const avail = {};
        (baseCurrencyData.notes || []).forEach((denom, i) => {
          const code = baseCurrencyData.notes_name?.[i];
          if (code) {
            avail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
          }
        });
        (baseCurrencyData.coins || []).forEach((denom, i) => {
          const code = baseCurrencyData.coins_name?.[i];
          if (code) {
            avail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
          }
        });
        setAvailabilityByDenomination(avail);
      })
      .catch(err => {
        console.error('[MoneyTransfer Stock Availability Fetch Error]', err);
        if (active) setAvailabilityByDenomination({});
      });

    return () => { active = false; };
  }, [
    selectedWarehouse?.warehouse,
    baseCurrencyData?.currency,
    baseCurrencyData?.notes_name?.join(','),
    baseCurrencyData?.coins_name?.join(','),
    loginUser,
  ]);

  const [customerLookupDone, setCustomerLookupDone] = useState(false);
  const [customerFound, setCustomerFound] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [sanctionScreening, setSanctionScreening] = useState(null);
  const [sanctionLoading, setSanctionLoading] = useState(false);
  const [showSanctionModal, setShowSanctionModal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const customerId = selectedCustomer?.name || selectedCustomer?.custom_customer_id || selectedCustomer?.customer_id;
    const timer = setTimeout(async () => {
      try {
        let data = null;
        if (customerId) {
          if (!cancelled) setSanctionLoading(true);
          const res = await fetch(
            `/api/method/moneygram.sanctions.service.preview?customer=${encodeURIComponent(customerId)}`
          );
          if (res.ok) {
            const json = await res.json();
            data = json?.message || null;
          }
        } else {
          const combinedName = (form.full_name || `${form.first_name || ""} ${form.last_name || ""}`).trim();
          if (combinedName.length < 3) {
            if (!cancelled) {
              setSanctionLoading(false);
              setSanctionScreening(null);
              setForm((prev) => ({ ...prev, sanction_list_id: "" }));
            }
            return;
          }
          if (!cancelled) setSanctionLoading(true);
          const isPassport = String(form.government_id || "").toLowerCase().includes("passport");
          const subject = {
            name: combinedName,
            date_of_birth: form.date_of_birth || undefined,
            nationality: form.nationality || undefined,
            passport_number: isPassport ? form.id_number || undefined : undefined,
            national_id_number: !isPassport ? form.id_number || undefined : undefined,
          };
          const res = await fetch("/api/method/moneygram.sanctions.service.preview_subject", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(window.csrf_token ? { "X-Frappe-CSRF-Token": window.csrf_token } : {}),
            },
            body: JSON.stringify({ subject }),
          });
          if (res.ok) {
            const json = await res.json();
            data = json?.message || null;
          }
        }

        if (cancelled) return;
        setSanctionScreening(data);
        const topMatch = data?.matches?.[0];
        setForm((prev) => ({
          ...prev,
          sanction_list_id: topMatch ? (topMatch.name || topMatch.reference_number || "") : "",
        }));
      } catch {
        // Non-blocking preview: ignore network errors
      } finally {
        if (!cancelled) setSanctionLoading(false);
      }
    }, customerId ? 0 : 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    selectedCustomer,
    form.first_name,
    form.last_name,
    form.full_name,
    form.date_of_birth,
    form.nationality,
    form.government_id,
    form.id_number,
  ]);
  const [customerImageFile, setCustomerImageFile] = useState(null);
  const [customerImageUrl, setCustomerImageUrl] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("FJ");
  const requestPrefillAppliedRef = useRef(false);

  const normalizeStoredPhone = useCallback(
    (raw, country = phoneCountry) => {
      if (raw === null || raw === undefined) return "";
      const str = String(raw).trim();
      if (!str) return "";
      return normalizePhoneInputValue(str, country) || str.replace(/\D/g, "");
    },
    [phoneCountry]
  );

  const resetForm = useCallback((newType, preserveAmount = true) => {
    const transferField = metaFields.find((f) => f.fieldname === "transfer_type");
    const defaultType =
      newType ||
      form.transfer_type ||
      transferField?.options
        ?.split("\n")
        .map((s) => s.trim())
        .filter(Boolean)[0] || "Send";

    setForm((prev) => ({
      transfer_type: defaultType,
      first_name: "",
      middle_name: "",
      last_name: "",
      second_last_name_family_name: "",
      full_name: "",
      custom_full_name: "",
      risk_level: "",
      oet_code: "",
      documents: [],
      beneficiary_name: "",
      destination_country: "",
      foreign_amount: "",
      exchange_rate: "",
      exchange_ate: "",
      fees_charged: "",
      sender_name: "",
      sent_country: "",
      ...(preserveAmount && prev?.amount ? { amount: prev.amount } : {}),
    }));
    setSelectedCustomer(null);
    setCustomerSearchQuery("");
    setStockError("");
    setFieldErrors({});
    setSubmitError("");
    setCustomerFound(false);
    setCustomerLookupDone(false);
    setCustomerImageFile(null);
    setCustomerImageUrl("");
    setPhoneCountry("FJ");
    setCurrencyDenominationRows([]);
    denomStatusRef.current = { total: 0, target: 0 };
    setDenomBalanceError("");
    setEnableSplitPayout(false);
    setSplitLegs([]);
    setSplitConsent(false);
    setComplianceAssessment(null);
    selectedFromDropdownRef.current = false;
    sessionStorage.removeItem("customerMoneyTransferRequestPrefill");
  }, [metaFields, form.transfer_type]);

  const prevTransferTypeRef = useRef(requestedTransferType || launchTransferType || "Send");
  useEffect(() => {
    if (requestedTransferType && ["Send", "Receive"].includes(requestedTransferType)) {
      if (prevTransferTypeRef.current !== requestedTransferType || (form.transfer_type && form.transfer_type !== requestedTransferType)) {
        prevTransferTypeRef.current = requestedTransferType;
        resetForm(requestedTransferType);
      }
    }
  }, [requestedTransferType, form.transfer_type, resetForm]);

  const [isIdSearchMode, setIsIdSearchMode] = useState(false);

  // Auto-generate 6-character unique ID for customer only when customer details are being entered (not on empty load)
  useEffect(() => {
    if (
      !form.customer_id &&
      loginUser?.user &&
      !isIdSearchMode &&
      (form.first_name?.trim() || form.last_name?.trim() || form.full_name?.trim() || form.custom_full_name?.trim())
    ) {
      fetchNewCustomerId(loginUser).then((code) => {
        if (code) {
          setForm((prev) => ({ ...prev, customer_id: code }));
        }
      });
    }
  }, [form.customer_id, loginUser, isIdSearchMode, form.first_name, form.last_name, form.full_name, form.custom_full_name]);

  const handleRegenerateId = async () => {
    const code = await fetchNewCustomerId(loginUser);
    if (code) {
      setForm((prev) => ({ ...prev, customer_id: code }));
    }
  };

  const handleCancelIdSearch = async () => {
    setIsIdSearchMode(false);
    if (!selectedCustomer) {
      const code = await fetchNewCustomerId(loginUser);
      if (code) {
        setForm((prev) => ({ ...prev, customer_id: code }));
      }
    } else {
      const curId =
        selectedCustomer.custom_customer_id ||
        selectedCustomer.customer_id ||
        selectedCustomer.name;
      setForm((prev) => ({ ...prev, customer_id: curId }));
    }
  };

  const handleDenominationRowsChange = useCallback((rows) => {
    const total = (rows || []).reduce(
      (sum, r) => sum + Number(r.denom || 0) * Number(r.count || 0),
      0
    );
    denomStatusRef.current.total = total;

    setCurrencyDenominationRows(
      rows
        .filter((row) => row.count > 0)
        .map((row) => {
          const denom = Number(row.denom);
          const itemCode = denom >= 1
            ? `FJD $${denom}`
            : `FJD ${Math.round(denom * 100)}c`;

          return {
            denomination: itemCode,
            qty: Number(row.count),
            amount: denom * Number(row.count),
          };
        })
    );

    const target = parseFloat(form.amount || 0);
    denomStatusRef.current.target = target;
    const diff = total - target;

    if (Math.abs(diff) < 0.01) {
      setDenomBalanceError("");
      setFieldErrors((prev) => {
        if (!prev.currency_denomination) return prev;
        const next = { ...prev };
        delete next.currency_denomination;
        return next;
      });
    } else if (diff > 0.01) {
      const label = "overage";
      const err = `Currency Denomination has an ${label} of +${diff.toFixed(
        2
      )} (counted ${total.toFixed(2)}, expected ${target.toFixed(
        2
      )}). Denomination must be Balanced to proceed.`;
      setDenomBalanceError(err);
      setFieldErrors((prev) => ({ ...prev, currency_denomination: err }));
    } else if (total > 0 && diff < -0.01) {
      const label = "shortfall";
      const err = `Currency Denomination has a ${label} of -${Math.abs(diff).toFixed(
        2
      )} (counted ${total.toFixed(2)}, expected ${target.toFixed(
        2
      )}). Denomination must be Balanced to proceed.`;
      setDenomBalanceError(err);
      setFieldErrors((prev) => ({ ...prev, currency_denomination: err }));
    } else {
      setDenomBalanceError("");
    }
  }, [form.amount]);

  useEffect(() => {
    console.log("⚙️ Settings Context:", settings);
    console.log("🏬 Selected Warehouse from Context:", settings?.selectedWarehouse);
    console.log(
      "💾 selected_warehouse from localStorage:",
      localStorage.getItem("selected_warehouse")
    );
  }, [settings]);

  useEffect(() => {
    const shouldShow = Boolean(customerLookupDone && customerFound && form?.customer);
    console.log("📊 [CUSTOMER LIMITS VISIBILITY CHECK]:", {
      shouldShowCustomerLimits: shouldShow,
      customerLookupDone,
      customerFound,
      customer: form?.customer || "(none)",
    });
  }, [customerLookupDone, customerFound, form?.customer]);

  const runStockCheck = async () => {
    // -----------------------------------------
    // 0. Skip stock validation if transaction_type / transfer_type is "Send"
    // -----------------------------------------
    const activeTransferType = (
      form.transfer_type ||
      form.transaction_type ||
      "Send"
    ).trim();

    if (activeTransferType.toLowerCase() === "send") {
      console.log("ℹ️ Transaction type is 'Send'. Stock validation skipped.");
      setStockError("");
      return true;
    }

    // -----------------------------------------
    // 1. Get warehouse from Settings Context
    // -----------------------------------------
    let warehouseObj = selectedWarehouse;

    // -----------------------------------------
    // 2. Fallback to localStorage if context is not yet loaded
    // -----------------------------------------
    if (!warehouseObj) {
      try {
        const stored = localStorage.getItem("selected_warehouse");

        if (stored) {
          warehouseObj = JSON.parse(stored);
          console.log("💾 Loaded warehouse from localStorage:", warehouseObj);
        }
      } catch (err) {
        console.error("❌ Failed to parse selected_warehouse:", err);
      }
    }

    // -----------------------------------------
    // 3. Resolve warehouse name
    // Supports:
    // - { warehouse: "Main Branch - MG" }
    // - { name: "Main Branch - MG" }
    // - { label: "Main Branch - MG" }
    // - "Main Branch - MG"
    // -----------------------------------------
    const warehouseName =
      warehouseObj?.warehouse ||
      warehouseObj?.name ||
      warehouseObj?.label ||
      (typeof warehouseObj === "string" ? warehouseObj : "") ||
      "";

    console.log("🏬 Selected Warehouse Object:", warehouseObj);
    console.log("🏬 Resolved Warehouse Name:", warehouseName);
    console.log("💰 Currency Denomination Rows:", currencyDenominationRows);

    // -----------------------------------------
    // 4. Warehouse is mandatory
    // -----------------------------------------
    if (!warehouseName) {
      console.error("❌ No warehouse selected in Settings.");

      setStockError(
        "User is not assigned to any branch location. Please assign a branch in ERPNext before submitting."
      );

      return false;
    }

    // -----------------------------------------
    // 5. If no denomination rows, skip validation
    // -----------------------------------------
    if (!currencyDenominationRows.length) {
      console.log("ℹ️ No denomination rows entered. Stock validation skipped.");
      setStockError("");
      return true;
    }

    // -----------------------------------------
    // 6. Prepare items array exactly as required
    // validateStockAvailability(items, warehouse, loginUser)
    // -----------------------------------------
    const items = currencyDenominationRows.map((row) => ({
      item_code: row.denomination,
      requested_qty: Number(row.qty || 0),
    }));

    console.log("📤 Sending Stock Validation Request:");
    console.table(items);

    setStockLoading(true);

    try {
      // IMPORTANT:
      // validateStockAvailability expects:
      // 1. items      -> array
      // 2. warehouse  -> string
      // 3. loginUser  -> actual loginUser object (NOT { user })
      const result = await validateStockAvailability(
        items,
        warehouseName,
        loginUser
      );

      console.log("📥 Stock Validation Response:", result);

      const { outOfStock = [], qtyMap = {} } = result;

      // Log stock availability for each denomination
      items.forEach((item) => {
        const availableQty = qtyMap[item.item_code] ?? 0;

        console.log(
          `📦 ${item.item_code}: Requested ${item.requested_qty}, Available ${availableQty}`
        );
      });

      // If any item is out of stock, block submission
      if (outOfStock.length > 0) {
        console.warn("❌ Out of Stock Items:", outOfStock);

        setStockError(
          `Insufficient stock available in ${warehouseName} for: ${outOfStock.join(
            ", "
          )}`
        );

        return false;
      }

      // Success
      console.log("✅ All selected denominations have sufficient stock.");
      setStockError("");
      return true;
    } catch (err) {
      console.error("❌ Stock validation failed:", err);

      setStockError(
        err.message || "Unable to validate stock. Please try again."
      );

      return false;
    } finally {
      setStockLoading(false);
    }
  };
  const sectionMap = React.useMemo(() => {
    const map = new Map();
    let currentSec = null;
    metaFields.forEach((f) => {
      if (f.fieldtype === "Section Break") {
        currentSec = f;
      } else if (currentSec) {
        map.set(f.fieldname, currentSec);
      }
    });
    return map;
  }, [metaFields]);

  const idAttachment = form.document_upload || form.custom_government_document || null;
  const additionalAttachment = form.upload_additional_info || null;
  const documentRows = Array.isArray(form.documents)
    ? form.documents
    : [
      ...(idAttachment ? [{
        document_category: "Proof of Identity",
        document_type: form.government_id_type || form.custom_government_id || "Passport",
        document_number: form.government_id_number || form.passport_number || "",
        issue_date: form.id_issue_date || form.custom_id_issue_date || "",
        expiry_date: form.id_expiry_date || form.custom_id_expiry_date || "",
        issue_country: form.id_issue_country || form.custom_id_issue_country || "",
        attachment: idAttachment,
        file_name: typeof idAttachment === "string" ? idAttachment.split("/").pop() : "document.pdf",
        notes: "",
        isAutoFilled: true,
      }] : []),
      ...(additionalAttachment ? [{
        document_category: "Other",
        document_type: "Other",
        attachment: additionalAttachment,
        file_name: typeof additionalAttachment === "string" ? additionalAttachment.split("/").pop() : "document.pdf",
        notes: "",
        isAutoFilled: true,
      }] : []),
    ];

  const handleDocumentsChange = (rows) => {
    const primaryIdDoc = rows.find((r) => r.document_type && r.document_type !== "Other" && r.document_type !== "Additional Info") || rows[0];

    setForm((prev) => {
      const next = {
        ...prev,
        documents: rows,
        document_upload: rows.find((r) => r.attachment)?.attachment || "",
        upload_additional_info: rows.find((r) => r.document_type === "Additional Info" || r.document_type === "Other")?.attachment || "",
      };

      if (!primaryIdDoc) {
        next.document_upload = "";
        next.custom_government_document = "";
      }

      if (primaryIdDoc) {
        if (primaryIdDoc.document_type) {
          next.government_id_type = primaryIdDoc.document_type;
          next.custom_government_id = primaryIdDoc.document_type;
        }
        if (primaryIdDoc.document_number !== undefined) {
          next.government_id_number = primaryIdDoc.document_number;
          if (primaryIdDoc.document_type === "Passport") {
            next.passport_number = primaryIdDoc.document_number;
            next.custom_passport_number = primaryIdDoc.document_number;
          }
        }
        if (primaryIdDoc.issue_date !== undefined) {
          next.id_issue_date = primaryIdDoc.issue_date;
          next.custom_id_issue_date = primaryIdDoc.issue_date;
        }
        if (primaryIdDoc.expiry_date !== undefined) {
          next.id_expiry_date = primaryIdDoc.expiry_date;
          next.custom_id_expiry_date = primaryIdDoc.expiry_date;
        }
        if (primaryIdDoc.issue_country !== undefined) {
          next.id_issue_country = primaryIdDoc.issue_country;
          next.custom_id_issue_country = primaryIdDoc.issue_country;
        }
      }

      return next;
    });

    setFieldErrors((prev) => {
      if (!prev) return prev;
      const updated = { ...prev };
      delete updated.documents;
      delete updated.document_upload;
      delete updated.government_id_type;
      delete updated.government_id_number;
      delete updated.id_issue_date;
      delete updated.id_expiry_date;
      return updated;
    });
  };

  const usableFields = React.useMemo(() => {
    let fields = metaFields
      .map((f) => (f.fieldname === "amount" ? { ...f, reqd: 1, depends_on: "" } : f))
      .filter(
        (f) =>
          !f.hidden &&
          f.fieldtype !== "Attach" &&
          f.fieldname !== "documents" &&
          f.fieldname !== "documents_section" &&
          f.fieldname !== "government_id_type" &&
          f.fieldname !== "government_id_number" &&
          f.fieldname !== "id_issue_date" &&
          f.fieldname !== "id_expiry_date" &&
          f.fieldname !== "id_issue_country" &&
          f.fieldtype !== "Column Break" &&
          f.fieldname !== "cash_denomination_section" &&
          f.fieldname !== "currency_denomination" &&
          f.fieldname !== "customer_details_section" &&
          f.fieldname !== "warehouse" &&
          f.fieldname !== "amended_from"
      );

    if (fields.length > 0 && !fields.some((f) => f.fieldname === "oet_code")) {
      const refIdx = fields.findIndex((f) => f.fieldname === "reference_number" || f.fieldname === "amount");
      const oetField = {
        fieldname: "oet_code",
        label: "OET Code",
        fieldtype: "Data",
        reqd: 1,
        default: "",
      };
      if (refIdx !== -1) {
        fields = [
          ...fields.slice(0, refIdx + 1),
          oetField,
          ...fields.slice(refIdx + 1),
        ];
      } else {
        fields = [...fields, oetField];
      }
    }

    return fields.map((f) => ({
      ...f,
      section: sectionMap.get(f.fieldname) || null,
    }));
  }, [metaFields, sectionMap]);

  const CUSTOMER_FIELD_NAMES = [
    "customer_id",
    "first_name",
    "middle_name",
    "last_name",
    "second_last_name_family_name",
    "full_name",
    "phone_number",
    "occupation",
  ];

  const NAME_PART_FIELDS = [
    { key: "first_name", label: "First Name", required: true, placeholder: "First name" },
    { key: "middle_name", label: "Middle Name", required: false, placeholder: "Middle name (optional)" },
    { key: "last_name", label: "Last Name", required: true, placeholder: "Last name" },
    {
      key: "second_last_name_family_name",
      label: "Second Last Name / Family Name",
      required: false,
      placeholder: "Second last name (optional)",
    },
  ];

  const TRANSACTION_FIELD_NAMES = [
    "transfer_type",
    "amount",
    "oet_code",
    "risk_level",
    "reference_number",
    "remarks",
  ];

  const IDENTITY_FIELD_NAMES = [
    "dob",
    "tin_number",
  ];

  const SENDER_RECEIVER_FIELD_NAMES = [
    "address",
    "address_line_2",
    "city",
    "stateprovince",
    "postal_code",
    "country",
    "receiver_name",
    "receiver_address",
    "receiver_address_line_2",
    "receiver_city",
    "receiver_stateprovince",
    "receiver_postal_code",
    "receiver_country",
  ];

  const COMPLIANCE_FIELD_NAMES = [];

  const customerFields = React.useMemo(() => {
    return CUSTOMER_FIELD_NAMES.map((name) =>
      usableFields.find((f) => f.fieldname === name)
    ).filter(Boolean);
  }, [usableFields]);

  const transactionFields = React.useMemo(() => {
    return TRANSACTION_FIELD_NAMES.map((name) =>
      usableFields.find((f) => f.fieldname === name)
    ).filter(Boolean);
  }, [usableFields]);

  const identityFields = React.useMemo(() => {
    return IDENTITY_FIELD_NAMES.map((name) =>
      usableFields.find((f) => f.fieldname === name)
    ).filter(Boolean);
  }, [usableFields]);

  const senderReceiverFields = React.useMemo(() => {
    return SENDER_RECEIVER_FIELD_NAMES.map((name) =>
      usableFields.find((f) => f.fieldname === name)
    ).filter(Boolean);
  }, [usableFields]);

  const complianceFields = React.useMemo(() => {
    return COMPLIANCE_FIELD_NAMES.map((name) =>
      usableFields.find((f) => f.fieldname === name)
    ).filter(Boolean);
  }, [usableFields]);

  const otherFields = React.useMemo(() => {
    const knownNames = new Set([
      ...CUSTOMER_FIELD_NAMES,
      ...TRANSACTION_FIELD_NAMES,
      ...IDENTITY_FIELD_NAMES,
      ...SENDER_RECEIVER_FIELD_NAMES,
      ...COMPLIANCE_FIELD_NAMES,
      "enable_currency_denomination",
    ]);
    return usableFields.filter(
      (f) => !knownNames.has(f.fieldname) && f.fieldtype !== "Section Break"
    );
  }, [usableFields]);

  const orderedFields = React.useMemo(() => {
    return [
      ...customerFields,
      ...transactionFields,
      ...identityFields,
      ...senderReceiverFields,
      ...complianceFields,
      ...otherFields,
    ];
  }, [customerFields, transactionFields, identityFields, senderReceiverFields, complianceFields, otherFields]);

  const inputStyle =
    "w-full min-w-0 box-border bg-surface border border-line text-ink rounded-xl px-4 py-3 text-body font-medium tnum focus:outline-none focus:ring-2 focus:ring-brand-600 focus:bg-surface placeholder:text-muted transition-all duration-200";

  const getInputStyle = (fieldname, extra = "") => {
    const hasError = Boolean(fieldErrors && fieldErrors[fieldname]);
    const errorClasses = hasError
      ? "border-danger-border bg-danger-bg ring-1 ring-danger-fg focus:ring-danger-fg"
      : "border-line focus:ring-brand-600";
    return `${inputStyle} ${errorClasses} ${extra}`.trim();
  };

  const labelStyle =
    "text-label font-semibold text-ink mb-1.5 block";

  const formatLocalDate = (date) => {
    if (!date) return "";
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const formatDate = (date) => {
    if (!date) return null;
    const d = new Date(date);
    if (isNaN(d.getTime())) {
      console.error("❌ Invalid date:", date);
      return null;
    }
    return d.toISOString().split("T")[0];
  };

  const maxDobDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return formatLocalDate(d);
  }, []);

  const isFutureDate = (dateVal) => {
    if (!dateVal) return false;
    let y = 0, m = 0, d = 0;
    if (dateVal instanceof Date) {
      if (isNaN(dateVal.getTime())) return false;
      y = dateVal.getFullYear();
      m = dateVal.getMonth() + 1;
      d = dateVal.getDate();
    } else if (typeof dateVal === "string") {
      const trimmed = dateVal.trim();
      if (!trimmed) return false;
      const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (isoMatch) {
        y = parseInt(isoMatch[1], 10);
        m = parseInt(isoMatch[2], 10);
        d = parseInt(isoMatch[3], 10);
      } else {
        const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
        if (dmyMatch) {
          d = parseInt(dmyMatch[1], 10);
          m = parseInt(dmyMatch[2], 10);
          y = parseInt(dmyMatch[3], 10);
        } else {
          const parsed = new Date(trimmed);
          if (isNaN(parsed.getTime())) return false;
          y = parsed.getFullYear();
          m = parsed.getMonth() + 1;
          d = parsed.getDate();
        }
      }
    } else {
      return false;
    }

    const isoStr = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const today = new Date();
    const todayStr = formatLocalDate(today);
    return isoStr >= todayStr;
  };

  const handleDobInput = (e) => {
    const val = e.target.value;
    handleChange("dob", val);
    if (e.target.validity?.rangeOverflow || (val && isFutureDate(val))) {
      setFieldErrors((prev) => ({
        ...prev,
        dob: "Date of birth must be a past date.",
      }));
    }
  };

  const handleNumberBeforeInput = (e) => {
    if (e.data && !isAllowedDigitsOnly(e.data)) {
      e.preventDefault();
    }
  };

  const handleNumberInput = (field, e, onCustomChange) => {
    const raw = e.target.value;
    let digits = sanitizeDigitsOnly(raw);
    if (field === "reference_number") {
      digits = digits.slice(0, 8);
    }
    if (raw !== digits) {
      e.target.value = digits;
    }
    handleChange(field, digits);
    if (onCustomChange) onCustomChange(digits);
  };

  const handleNumberPaste = (field, e, onCustomChange) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const digits = sanitizeDigitsOnly(pasted);
    const input = e.target;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const current = input.value || "";
    const rawUpdated = sanitizeDigitsOnly(current.slice(0, start) + digits + current.slice(end));
    const updated = field === "reference_number" ? rawUpdated.slice(0, 8) : rawUpdated;
    if (digits !== pasted || updated !== current.slice(0, start) + pasted + current.slice(end)) {
      e.preventDefault();
      input.value = updated;
      setTimeout(() => {
        const nextPos = Math.min(start + digits.length, updated.length);
        input.setSelectionRange?.(nextPos, nextPos);
      }, 0);
      handleChange(field, updated);
      if (onCustomChange) onCustomChange(updated);
    }
  };

  const handleNamePartBeforeInput = (e) => {
    if (e.data && !isAllowedLettersWithSpaces(e.data)) {
      e.preventDefault();
    }
  };

  const handleNamePartChange = (fieldKey, nextVal) => {
    const sanitizedVal = sanitizeLettersWithSpaces(nextVal);
    setFieldErrors((prev) => {
      if (!prev || (!prev[fieldKey] && !prev.full_name)) return prev;
      const next = { ...prev };
      delete next[fieldKey];
      delete next.full_name;
      return next;
    });
    if (selectedCustomer) {
      setSelectedCustomer(null);
      setCustomerFound(false);
    }
    selectedFromDropdownRef.current = false;
    setForm((prev) => {
      const updated = {
        ...prev,
        ...(selectedCustomer ? { customer: "" } : {}),
        [fieldKey]: sanitizedVal,
      };
      const computedFullName = buildFullName(
        updated.first_name,
        updated.middle_name,
        updated.last_name,
        updated.second_last_name_family_name
      );
      updated.full_name = computedFullName;
      updated.custom_full_name = computedFullName;
      return updated;
    });
  };

  const handleNamePartPaste = (fieldKey, e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const sanitized = sanitizeLettersWithSpaces(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || "";
      const updated = current.slice(0, start) + sanitized + current.slice(end);
      handleNamePartChange(fieldKey, updated);
    }
  };

  const handleAddCustomerFromSearch = (rawQuery) => {
    const trimmed = (rawQuery || "").trim();
    if (!trimmed) return;
    if (selectedCustomer) {
      clearCustomerDetails();
    }
    setFieldErrors((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      [
        "first_name",
        "middle_name",
        "last_name",
        "second_last_name_family_name",
        "full_name",
        "phone_number",
      ].forEach((k) => delete next[k]);
      return next;
    });
    const hasLetters = /\p{L}/u.test(trimmed);
    const digits = sanitizeDigitsOnly(trimmed);
    if (hasLetters) {
      const cleanedName = sanitizeLettersWithSpaces(trimmed)
        .replace(/\s+/g, " ")
        .trim();
      if (!cleanedName) return;
      const parts = splitFullNameFallback(cleanedName);
      const computedFullName = buildFullName(
        parts.firstName,
        parts.middleName,
        parts.lastName,
        parts.secondLastName
      );
      setCustomerFound(false);
      setSelectedCustomer(null);
      setForm((prev) => ({
        ...prev,
        customer: "",
        first_name: parts.firstName,
        middle_name: parts.middleName,
        last_name: parts.lastName,
        second_last_name_family_name: parts.secondLastName,
        full_name: computedFullName,
        custom_full_name: computedFullName,
      }));
    } else if (digits) {
      setCustomerFound(false);
      setSelectedCustomer(null);
      setForm((prev) => ({
        ...prev,
        customer: "",
        phone_number: normalizeStoredPhone(digits),
      }));
    }
    setCustomerSearchQuery("");
  };

  const handleChange = (key, value) => {
    // Clear error for this field if user modifies it
    setFieldErrors((prev) => {
      if (!prev || !prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

    if (key === "dob") {
      if (isFutureDate(value)) {
        setFieldErrors((prev) => ({
          ...prev,
          dob: "Date of birth must be a past date.",
        }));
      }
    }

    if (key === "tin_number" || key === "reference_number") {
      value = typeof value === "string" ? sanitizeDigitsOnly(value) : value;
      if (key === "reference_number" && typeof value === "string") {
        value = value.slice(0, 8);
      }
    }

    if (key === "full_name") {
      selectedFromDropdownRef.current = false;
      setCustomerFound(false);
      setForm((prev) => ({
        ...prev,
        customer: "",
        [key]: value,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        [key]: value,
      }));
    }

    if (key === "transfer_type" || key === "transaction_type") {
      if (form.transfer_type !== value) {
        resetForm(value);
        navigate(`/money-transfer-new?type=${value}`, { replace: true });
        return;
      }
    }

    if (
      (key === "transfer_type" || key === "transaction_type") &&
      String(value).trim().toLowerCase() === "send"
    ) {
      setStockError("");
    }

    if (key === "amount") {
      const target = parseFloat(value || 0);
      denomStatusRef.current.target = target;
      const total = denomStatusRef.current.total || 0;
      if (total > 0) {
        const diff = total - target;
        if (Math.abs(diff) < 0.01) {
          setDenomBalanceError("");
          setFieldErrors((prev) => {
            if (!prev.currency_denomination) return prev;
            const next = { ...prev };
            delete next.currency_denomination;
            return next;
          });
        } else if (diff > 0.01) {
          const err = `Currency Denomination has an overage of +${diff.toFixed(
            2
          )} (counted ${total.toFixed(2)}, expected ${target.toFixed(
            2
          )}). Denomination must be Balanced to proceed.`;
          setDenomBalanceError(err);
          setFieldErrors((prev) => ({ ...prev, currency_denomination: err }));
        } else {
          const err = `Currency Denomination has a shortfall of -${Math.abs(diff).toFixed(
            2
          )} (counted ${total.toFixed(2)}, expected ${target.toFixed(
            2
          )}). Denomination must be Balanced to proceed.`;
          setDenomBalanceError(err);
          setFieldErrors((prev) => ({ ...prev, currency_denomination: err }));
        }
      }
    }

    if (key === "enable_currency_denomination" && !value) {
      setDenomBalanceError("");
      setFieldErrors((prev) => {
        if (!prev.currency_denomination) return prev;
        const next = { ...prev };
        delete next.currency_denomination;
        return next;
      });
    }

    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  useEffect(() => {
    const fetchMeta = async () => {
      if (!loginUser?.user?.sessionActive) return;

      try {
        const url = buildApiUrl(
          `api/resource/DocType/${encodeURIComponent("Money Transfer")}`
        );

        console.log("🔥 Fetching Money Transfer DocType URL:", url);

        const res = await fetch(
          url,
          getFetchOptions({
            method: "GET",
          })
        );

        const data = await res.json().catch(() => ({}));

        console.log("🔥 FULL RESPONSE STATUS:", res.status);
        console.log("🔥 FULL DOCTYPE RESPONSE:", data);

        if (!res.ok) {
          const message =
            res.status === 401
              ? "Your ERPNext login session is not active. Please log in again."
              : data?.exception || data?.message || "Unable to load Money Transfer fields.";

          setSubmitError(message);
          console.error("❌ Meta fetch failed:", data);
          return;
        }

        if (!data?.data?.fields) {
          setSubmitError("Money Transfer DocType metadata response is invalid.");
          console.error("❌ Invalid meta response:", data);
          return;
        }

        const fields = (data.data.fields || []).map((f) =>
          f.fieldname === "amount" ? { ...f, reqd: 1, depends_on: "" } : f
        );
        setMetaFields(fields);
        setSubmitError("");

        const transferField = fields.find((f) => f.fieldname === "transfer_type");
        const defaultType =
          transferField?.options
            ?.split("\n")
            .map((s) => s.trim())
            .filter(Boolean)[0] || "Send";

        setForm((prev) => ({
          ...prev,
          transfer_type: prev.transfer_type || defaultType,
          risk_level: prev.risk_level || "",
          oet_code: prev.oet_code || "",
        }));

        console.log("✅ FIELDS:", data.data.fields);
      } catch (err) {
        setSubmitError(err.message || "Unable to load Money Transfer fields.");
        console.error("❌ Meta fetch error:", err);
      }
    };

    fetchMeta();
  }, [loginUser?.user?.sessionActive]);

  useEffect(() => {
    const transferField = metaFields.find((f) => f.fieldname === "transfer_type");
    const defaultType =
      transferField?.options
        ?.split("\n")
        .map((s) => s.trim())
        .filter(Boolean)[0] || "Send";

    if (!form.transfer_type) {
      setForm((prev) => ({
        ...prev,
        transfer_type: defaultType,
      }));
    }
  }, [metaFields, form.transfer_type]);



  useEffect(() => {
    const amount = parseFloat(form.amount || 0);
    const fee = parseFloat(form.transfer_fee || 0);

    setForm(prev => ({
      ...prev,
      total_amount: amount + fee
    }));
  }, [form.amount, form.transfer_fee]);

  const getOptions = (fieldname) => {
    const field = metaFields.find(f => f.fieldname === fieldname);
    if (!field || !field.options) return [];

    return field.options.split("\n").map(opt => ({
      label: opt,
      value: opt,
    }));
  };
  // useEffect(() => {
  //   const fetchCustomer = async () => {
  //     if (!form.full_name || !form.dob) return;

  //     const formattedDate = formatDate(form.dob);
  //     if (!formattedDate) return;

  //     const cleanName = form.full_name.trim().replace(/\s+/g, " ");
  //     const customerId = `${cleanName}_${formattedDate}`;

  //     console.log("Searching customer:", customerId);

  //     try {
  //       const customer = await getCustomerById(customerId, loginUser);

  //       if (customer) {
  //         console.log("Customer Auto-filled:", customer);

  //         setForm((prev) => ({
  //           ...prev,
  //           full_name: customer.custom_full_name || customer.full_name || prev.full_name,
  //           custom_full_name: customer.custom_full_name || customer.full_name || "",
  //           dob: customer.custom_date_of_birth || customer.dob || prev.dob,
  //           custom_date_of_birth: customer.custom_date_of_birth || customer.dob || "",
  //           passport_number: customer.custom_passport_number || customer.passport_number || "",
  //           custom_passport_number: customer.custom_passport_number || customer.passport_number || "",
  //           document_upload:
  //             customer.custom_government_document || customer.document_upload || "",
  //           custom_government_document: customer.custom_government_document || "",

  //           // government_id_type: customer.custom_government_id || customer.government_id_type || "",
  //           custom_government_id: customer.custom_government_id || customer.government_id_type || "",

  //           government_id_type:
  //             customer.custom_government_id ||
  //             customer.government_id_type ||
  //             "",

  //           government_id_number:
  //             customer.custom_passport_number ||
  //             customer.custom_drivers_licence_number ||
  //             customer.custom_tin_number ||
  //             customer.custom_voter_id_number ||
  //             prev.government_id_number ||
  //             "",


  //           customer: customer.name || "",
  //         }));
  //       } else {
  //         console.log("Customer not found");
  //       }
  //     } catch (err) {
  //       console.error("Customer fetch error:", err);
  //     }
  //   };

  //   const delay = setTimeout(fetchCustomer, 500);
  //   return () => clearTimeout(delay);
  // ── Handle customer selected from autocomplete dropdown ───────────────────
  const handleSelectCustomer = async (c) => {
    if (!c || (c?.customer_group || "").trim().toLowerCase() === "dealer") return;
    const initialParts = resolveCustomerNameParts(c);
    const nameVal =
      initialParts.fullName ||
      c.custom_full_name ||
      c.customer_name ||
      c.full_name ||
      c.name ||
      "";
    const custId = c.custom_customer_id || c.customer_id || c.name || "";
    const phoneVal = c.mobile_no || c.phone_number || c.phone || c.custom_contact_number || c.contact_number || "";
    const govIdType = c.custom_government_id || c.government_id_type || "";
    let govIdNumber = "";
    if (govIdType === "Passport") govIdNumber = c.custom_passport_number || "";
    else if (govIdType === "Driver's Licence") govIdNumber = c.custom_drivers_licence_number || "";
    else if (govIdType === "TIN Card") govIdNumber = c.custom_tin_number || "";
    else if (govIdType === "Voter ID Card") govIdNumber = c.custom_voter_id_number || "";
    if (!govIdNumber) {
      govIdNumber = c.custom_passport_number || c.custom_drivers_licence_number || c.custom_tin_number || c.custom_voter_id_number || c.id_number || "";
    }
    const existingImg = c.image || c.custom_image || "";

    selectedFromDropdownRef.current = true;
    setSelectedCustomer(c);
    setCustomerSearchQuery(nameVal || custId);
    setCustomerFound(true);
    setCustomerLookupDone(true);
    setFieldErrors((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      [
        "first_name",
        "middle_name",
        "last_name",
        "second_last_name_family_name",
        "full_name",
        "phone_number",
      ].forEach((k) => delete next[k]);
      return next;
    });
    if (existingImg) {
      setCustomerImageUrl(existingImg);
      setCustomerImageFile(null);
    }

    const existingDoc = c.custom_government_document || c.document_upload || "";

    // Immediately populate all fields from selected customer into form (preserving amount section)
    setForm((prev) => ({
      ...prev,
      first_name: initialParts.firstName,
      middle_name: initialParts.middleName,
      last_name: initialParts.lastName,
      second_last_name_family_name: initialParts.secondLastName,
      full_name: nameVal,
      custom_full_name: nameVal,
      customer: c.name,
      customer_id: custId,
      phone_number: normalizeStoredPhone(phoneVal),
      contact_number: phoneVal ? String(phoneVal).replace(/\D/g, "") : "",
      dob: c.custom_date_of_birth || c.dob || "",
      custom_date_of_birth: c.custom_date_of_birth || c.dob || "",
      passport_number: c.custom_passport_number || "",
      custom_passport_number: c.custom_passport_number || "",
      document_upload: existingDoc || "",
      custom_government_document: existingDoc || "",
      documents: existingDoc ? [{
        document_category: "Proof of Identity",
        document_type: govIdType || "Passport",
        document_number: govIdNumber || "",
        issue_date: c.custom_id_issue_date || c.id_issue_date || "",
        expiry_date: c.custom_id_expiry_date || c.id_expiry_date || "",
        issue_country: c.custom_id_issue_country || c.id_issue_country || "",
        attachment: existingDoc,
        file_name: typeof existingDoc === "string" ? existingDoc.split("/").pop() : "document.pdf",
        notes: "",
        isAutoFilled: true,
      }] : [],
      custom_government_id: govIdType || "",
      government_id_type: govIdType || "",
      government_id_number: govIdNumber || "",
      country: c.custom_country || c.address_country || "",
      city: c.custom_city || c.address_city || "",
      address: c.address_line1 || "",
      address_line_2: c.address_line2 || "",
      state: c.address_state || c.custom_id_issue_stateprovince || c.custom_state_province || "",
      postal_code: c.address_pincode || "",
      stateprovince: c.custom_id_issue_stateprovince || c.custom_state_province || "",
      email: c.email_id || c.custom_email || "",
      occupation: c.custom_occupation || "",
      tin_number: c.custom_tin_number ? String(c.custom_tin_number).replace(/\D/g, "") : "",
      id_issue_date: c.custom_id_issue_date || "",
      id_expiry_date: c.custom_id_expiry_date || "",
      id_issue_country: c.custom_id_issue_country || "",
      id_issue_state: c.custom_id_issue_stateprovince || "",
      risk_level: c.custom_risk_level || c.risk_level || "",
      receiver_name: "",
      beneficiary_name: "",
      destination_country: "",
      foreign_amount: "",
      exchange_rate: "",
      exchange_ate: "",
      fees_charged: "",
      sender_name: "",
      sent_country: "",
      receiver_address: "",
      receiver_address_line_2: "",
      receiver_city: "",
      receiver_stateprovince: "",
      receiver_postal_code: "",
      receiver_country: "",
      rbf_purpose: "",
      rbf_source_of_funds: "",
      rbf_nationality_type: "",
      rbf_nationality: "",
      rbf_other_nationality: "",
      rbf_residency_status: "",
      rbf_beneficiary_reference: "",
      rbf_student_reference: "",
      rbf_family_reference: "",
      rbf_invoice_reference: "",
      tf_form_reference: "",
      passport_endorsement_completed: 0,
    }));

    try {
      const fullResponse = await getCustomerById(c.name, loginUser);
      const customer = fullResponse?.data || fullResponse;

      if (customer?.name) {
        let linkedAddress = null;
        try {
          if (customer.customer_primary_address) {
            const addrRes = await axios.get(`/api/resource/Address/${encodeURIComponent(customer.customer_primary_address)}`);
            linkedAddress = addrRes.data?.data || null;
          } else {
            const addrListRes = await axios.get("/api/resource/Address", {
              params: {
                filters: JSON.stringify([
                  ["Dynamic Link", "link_doctype", "=", "Customer"],
                  ["Dynamic Link", "link_name", "=", customer.name],
                ]),
                fields: JSON.stringify(["name", "address_line1", "address_line2", "city", "state", "pincode", "country"]),
                limit_page_length: 1,
              },
            });
            linkedAddress = addrListRes.data?.data?.[0] || null;
          }
        } catch (addrErr) {
          console.warn("⚠️ Could not fetch linked Address for customer:", addrErr);
        }
        setCustomerFound(true);
        setCustomerLookupDone(true);
        const resolvedId = customer.custom_customer_id || customer.customer_id || customer.name || custId;
        const resolvedParts = resolveCustomerNameParts(customer);
        const resolvedFullName =
          resolvedParts.fullName ||
          customer.custom_full_name ||
          customer.customer_name ||
          customer.full_name ||
          nameVal;
        setCustomerSearchQuery(resolvedFullName || resolvedId);

        // Fetch existing customer photo if present
        const existingImg = customer.image || customer.custom_image || "";
        setCustomerImageUrl(existingImg || c.image || c.custom_image || "");
        setCustomerImageFile(null);

        setForm((prev) => {
          const docUrl = customer.custom_government_document || customer.document_upload || existingDoc || prev.document_upload || "";
          const finalGovId = customer.custom_government_id || customer.government_id_type || govIdType || "Passport";
          const finalGovIdNum = customer.custom_passport_number || customer.custom_drivers_licence_number || customer.custom_tin_number || customer.custom_voter_id_number || govIdNumber || "";

          return {
            ...prev,
            customer_id: resolvedId,
            customer: customer.name,
            first_name: resolvedParts.firstName,
            middle_name: resolvedParts.middleName,
            last_name: resolvedParts.lastName,
            second_last_name_family_name: resolvedParts.secondLastName,
            full_name: resolvedFullName,
            custom_full_name: resolvedFullName,
            dob:
              customer.custom_date_of_birth ||
              customer.dob ||
              "",
            custom_date_of_birth:
              customer.custom_date_of_birth ||
              customer.dob ||
              "",
            passport_number:
              customer.custom_passport_number ||
              customer.passport_number ||
              "",
            custom_passport_number:
              customer.custom_passport_number ||
              customer.passport_number ||
              "",
            document_upload: docUrl,
            custom_government_document: docUrl,
            documents: docUrl ? [{
              document_category: "Proof of Identity",
              document_type: finalGovId,
              document_number: finalGovIdNum,
              issue_date: customer.custom_id_issue_date || customer.id_issue_date || "",
              expiry_date: customer.custom_id_expiry_date || customer.id_expiry_date || "",
              issue_country: customer.custom_id_issue_country || customer.id_issue_country || "",
              attachment: docUrl,
              file_name: typeof docUrl === "string" ? docUrl.split("/").pop() : "document.pdf",
              notes: "",
              isAutoFilled: true,
            }] : [],
            custom_government_id:
              customer.custom_government_id ||
              customer.government_id_type ||
              "",
            government_id_type:
              customer.custom_government_id ||
              customer.government_id_type ||
              "",
            government_id_number:
              customer.custom_passport_number ||
              customer.custom_drivers_licence_number ||
              customer.custom_tin_number ||
              customer.custom_voter_id_number ||
              "",
            country:
              customer.custom_country ||
              customer.country ||
              linkedAddress?.country ||
              "",
            address:
              customer.custom_address ||
              customer.address ||
              linkedAddress?.address_line1 ||
              "",
            address_line2:
              customer.custom_address_line2 ||
              customer.address_line2 ||
              linkedAddress?.address_line2 ||
              "",
            city:
              customer.custom_city ||
              customer.city ||
              linkedAddress?.city ||
              "",
            stateprovince:
              customer.custom_state_province ||
              customer.custom_stateprovince ||
              customer.stateprovince ||
              linkedAddress?.state ||
              "",
            postal_code:
              customer.custom_postal_code ||
              customer.postal_code ||
              linkedAddress?.pincode ||
              "",
            email:
              customer.custom_email ||
              customer.email ||
              "",
            contact_number:
              customer.custom_contact_number ||
              customer.contact_number ||
              "",
            gender:
              customer.custom_gender ||
              customer.gender ||
              "",
            occupation:
              customer.custom_occupation ||
              customer.occupation ||
              "",
            phone_number: normalizeStoredPhone(
              customer.mobile_no ||
              customer.phone_number ||
              customer.phone ||
              customer.custom_contact_number ||
              customer.contact_number ||
              phoneVal ||
              ""
            ),
            tin_number:
              (customer.custom_tin_number ||
                customer.tin_number ||
                "").replace(/\D/g, ""),
            id_issue_date:
              customer.custom_id_issue_date ||
              customer.id_issue_date ||
              "",
            id_expiry_date:
              customer.custom_id_expiry_date ||
              customer.id_expiry_date ||
              "",
            risk_level:
              customer.custom_risk_level ||
              customer.risk_level ||
              "",
          };
        });

        // Fetch customer's last transaction and auto-fill form (skipping amount, reference_number, remarks)
        try {
          const activeTransferType = form.transfer_type || "Send";
          const lastTxResult = await fetchCustomerLastTransaction(customer || c, "Money Transfer", activeTransferType);
          if (lastTxResult?.data) {
            const prefill = extractMoneyTransferPrefill(lastTxResult.data);
            setForm((prev) => ({
              ...prev,
              ...prefill,
              phone_number: normalizeStoredPhone(prefill.phone_number || prev.phone_number),
              amount: prev.amount,
              // Always preserve the current transfer_type (set by the URL ?type= param / active tab).
              // The last-transaction prefill may carry a different transfer_type (e.g. "Receive" when
              // the customer's previous transfer was a Receive). Letting it overwrite causes the
              // useEffect that guards requestedTransferType vs form.transfer_type to fire resetForm(),
              // which clears the entire form immediately after a customer is selected.
              transfer_type: prev.transfer_type,
              documents:
                prefill.documents && prefill.documents.length > 0
                  ? prefill.documents
                  : (prev.documents && prev.documents.length > 0 ? prev.documents : []),
            }));
          }
        } catch (txErr) {
          console.warn("Could not prefill last transaction in MoneyTransferNew:", txErr);
        }
      }
    } catch (err) {
      console.error("Error auto-filling customer from dropdown:", err);
    }
  };

  // Use the normal customer-selection flow for Customer Requests so DOB,
  // identity, address, limits, documents, and contact data all come from the
  // current Customer record. Apply request-specific transaction values after
  // that customer lookup finishes.
  useEffect(() => {
    if (requestPrefillAppliedRef.current || !loginUser?.user) return;
    const raw = sessionStorage.getItem("customerMoneyTransferRequestPrefill");
    if (!raw) return;

    requestPrefillAppliedRef.current = true;
    const applyRequestPrefill = async () => {
      try {
        const prefill = JSON.parse(raw);
        const data = prefill?.data || {};
        if (data.customer_id) {
          await handleSelectCustomer({
            name: data.customer_id,
            customer_id: data.customer_id,
            custom_customer_id: data.customer_id,
            custom_full_name: data.full_name,
            mobile_no: data.phone_number,
          });
        }
        setForm((previous) => ({
          ...previous,
          amount: data.amount,
          currency: data.currency,
          destination_country: data.destination_country || previous.destination_country,
          receive_currency: data.receive_currency,
          receiver_name: data.receiver_name,
          beneficiary_name: data.beneficiary_name || data.receiver_name || previous.beneficiary_name,
          purpose_of_transaction: data.purpose_of_transaction,
          source_of_funds: data.source_of_funds,
          remarks: data.remarks,
          customer_request_reference: prefill.request_name,
        }));
      } catch (error) {
        console.warn("Unable to apply customer request prefill", error);
      } finally {
        sessionStorage.removeItem("customerMoneyTransferRequestPrefill");
      }
    };

    applyRequestPrefill();
  }, [loginUser?.user]);

  useEffect(() => {
    const fetchCustomer = async () => {
      if (selectedFromDropdownRef.current) {
        selectedFromDropdownRef.current = false;
        return;
      }

      if (!form.full_name || !form.dob || isFutureDate(form.dob)) {
        if (form.customer && form.full_name) {
          return;
        }
        setCustomerLookupDone(false);
        setCustomerFound(false);

        setForm((prev) => ({
          ...prev,
          customer: "",
        }));

        return;
      }

      const formattedDate = formatDate(form.dob);
      if (!formattedDate) return;

      const cleanName = form.full_name.trim().replace(/\s+/g, " ");
      const customerId = `${cleanName}_${formattedDate}`;

      console.log("🔎 Searching customer:", customerId);

      try {
        const customerResponse = await getCustomerById(
          customerId,
          loginUser
        );

        console.log("🔥 CUSTOMER RESPONSE:", customerResponse);

        /*
         * This makes the code work whether getCustomerById returns:
         *
         * { name: "...", custom_...: ... }
         *
         * OR
         *
         * { data: { name: "...", custom_...: ... } }
         */
        const customer =
          customerResponse?.data || customerResponse;

        // =====================================================
        // EXISTING CUSTOMER
        // =====================================================
        if (customer?.name) {
          console.log("✅ CUSTOMER FOUND:", customer);

          let linkedAddress = null;
          try {
            if (customer.customer_primary_address) {
              const addrRes = await axios.get(`/api/resource/Address/${encodeURIComponent(customer.customer_primary_address)}`);
              linkedAddress = addrRes.data?.data || null;
            } else {
              const addrListRes = await axios.get("/api/resource/Address", {
                params: {
                  filters: JSON.stringify([
                    ["Dynamic Link", "link_doctype", "=", "Customer"],
                    ["Dynamic Link", "link_name", "=", customer.name],
                  ]),
                  fields: JSON.stringify(["name", "address_line1", "address_line2", "city", "state", "pincode", "country"]),
                  limit_page_length: 1,
                },
              });
              linkedAddress = addrListRes.data?.data?.[0] || null;
            }
          } catch (addrErr) {
            console.warn("⚠️ Could not fetch linked Address for customer:", addrErr);
          }

          setCustomerFound(true);
          setCustomerLookupDone(true);

          // Fetch existing customer photo if present
          const existingImg = customer.image || customer.custom_image || "";
          setCustomerImageUrl(existingImg);
          setCustomerImageFile(null);

          setForm((prev) => ({
            ...prev,
            full_name:
              customer.custom_full_name ||
              customer.full_name ||
              prev.full_name,

            custom_full_name:
              customer.custom_full_name ||
              customer.full_name ||
              "",

            dob:
              customer.custom_date_of_birth ||
              customer.dob ||
              prev.dob,

            custom_date_of_birth:
              customer.custom_date_of_birth ||
              customer.dob ||
              "",

            passport_number:
              customer.custom_passport_number ||
              customer.passport_number ||
              "",

            custom_passport_number:
              customer.custom_passport_number ||
              customer.passport_number ||
              "",

            document_upload:
              customer.custom_government_document ||
              customer.document_upload ||
              prev.document_upload ||
              "",

            custom_government_document:
              customer.custom_government_document ||
              prev.custom_government_document ||
              "",

            documents: (customer.custom_government_document || customer.document_upload) ? [{
              document_category: "Proof of Identity",
              document_type: customer.custom_government_id || customer.government_id_type || "Passport",
              document_number: customer.custom_passport_number || customer.custom_drivers_licence_number || customer.custom_tin_number || customer.custom_voter_id_number || prev.government_id_number || "",
              issue_date: customer.custom_id_issue_date || customer.id_issue_date || prev.id_issue_date || "",
              expiry_date: customer.custom_id_expiry_date || customer.id_expiry_date || prev.id_expiry_date || "",
              issue_country: customer.custom_id_issue_country || customer.id_issue_country || prev.id_issue_country || "",
              attachment: customer.custom_government_document || customer.document_upload,
              file_name: typeof (customer.custom_government_document || customer.document_upload) === "string" ? (customer.custom_government_document || customer.document_upload).split("/").pop() : "document.pdf",
              notes: "",
              isAutoFilled: true,
            }] : (prev.documents && prev.documents.length > 0 ? prev.documents : []),

            custom_government_id:
              customer.custom_government_id ||
              customer.government_id_type ||
              "",

            government_id_type:
              customer.custom_government_id ||
              customer.government_id_type ||
              "",

            government_id_number:
              customer.custom_passport_number ||
              customer.custom_drivers_licence_number ||
              customer.custom_tin_number ||
              customer.custom_voter_id_number ||
              prev.government_id_number ||
              "",

            // IMPORTANT
            customer: customer.name,

            phone_number: normalizeStoredPhone(
              customer.phone_number ||
              customer.custom_contact_number ||
              customer.contact_number ||
              customer.mobile_no ||
              customer.phone ||
              prev.phone_number ||
              ""
            ),

            tin_number:
              (customer.custom_tin_number ||
                customer.tin_number ||
                prev.tin_number ||
                "").replace(/\D/g, ""),

            occupation:
              customer.custom_occupation ||
              customer.occupation ||
              prev.occupation ||
              "",

            id_issue_date:
              customer.custom_id_issue_date ||
              customer.id_issue_date ||
              prev.id_issue_date ||
              "",

            id_expiry_date:
              customer.custom_id_expiry_date ||
              customer.id_expiry_date ||
              prev.id_expiry_date ||
              "",

            risk_level:
              customer.custom_risk_level ||
              customer.risk_level ||
              prev.risk_level ||
              "",

            country:
              customer.custom_country ||
              customer.country ||
              linkedAddress?.country ||
              prev.country ||
              "",

            address:
              customer.custom_address ||
              customer.address ||
              linkedAddress?.address_line1 ||
              prev.address ||
              "",

            address_line2:
              customer.custom_address_line2 ||
              customer.address_line2 ||
              linkedAddress?.address_line2 ||
              prev.address_line2 ||
              "",

            city:
              customer.custom_city ||
              customer.city ||
              linkedAddress?.city ||
              prev.city ||
              "",

            stateprovince:
              customer.custom_state_province ||
              customer.custom_stateprovince ||
              customer.stateprovince ||
              linkedAddress?.state ||
              prev.stateprovince ||
              "",

            postal_code:
              customer.custom_postal_code ||
              customer.postal_code ||
              linkedAddress?.pincode ||
              prev.postal_code ||
              "",

            postal_code:
              customer.custom_postal_code ||
              customer.postal_code ||
              prev.postal_code ||
              "",

          }));

          return;
        }

        // =====================================================
        // NEW CUSTOMER
        // =====================================================
        console.log("ℹ️ Customer not found");

        setCustomerFound(false);
        if (!customerImageFile) {
          setCustomerImageUrl("");
        }

        setForm((prev) => ({
          ...prev,

          customer: "",
        }));

        setCustomerLookupDone(true);

      } catch (err) {
        console.error("❌ Customer fetch error:", err);

        /*
         * If your getCustomerById throws a 404 instead of
         * returning null, treat that as a new customer.
         */
        setCustomerFound(false);
        setForm((prev) => ({ ...prev, customer: "" }));
        setCustomerLookupDone(true);
      }
    };

    const delay = setTimeout(fetchCustomer, 500);

    return () => clearTimeout(delay);
  }, [form.full_name, form.dob]);

  // Replace your existing warehouse extraction logic in MoneyTransfer.jsx
  // inside runStockCheck() with the following:



  const handleSubmit = async () => {
    if (!form.rbf_purpose || !String(form.rbf_purpose).trim()) {
      setSubmitError("Please select a purpose of transaction before submitting.");
      scrollToErrorField("rbf_purpose");
      return;
    }

    if (!requiredFieldsInfo.isAllComplete) {
      const msg = `Please complete all required fields (${requiredFieldsInfo.completedCount} of ${requiredFieldsInfo.totalCount} completed).`;
      setSubmitError(msg);
      if (requiredFieldsInfo.missingFields.length > 0) {
        scrollToErrorField(requiredFieldsInfo.missingFields[0].fieldname);
      }
      return;
    }

    if (hasMissingComplianceDocs) {
      const docList = missingComplianceDocs.join(", ");
      const msg = `Cannot submit transaction: missing required compliance documents (${docList}). Please attach them in the Compliance section.`;
      setSubmitError(msg);
      scrollToErrorField("compliance");
      return;
    }

    setIsSubmitting(true);
    setSuccessInfo(null);
    setSubmitError("");

    if (!validateForm()) {
      setIsSubmitting(false);
      return;
    }

    // Denomination balance check matching MoneyExchange approach: block on overage or shortfall
    const denominationsEnabled =
      form.enable_currency_denomination === 1 ||
      form.enable_currency_denomination === "1" ||
      form.enable_currency_denomination === true;

    if (denominationsEnabled) {
      const targetAmount = parseFloat(form.amount || 0);
      const totalCounted = denomStatusRef.current.total !== undefined
        ? denomStatusRef.current.total
        : currencyDenominationRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
      const diff = totalCounted - targetAmount;

      if (currencyDenominationRows.length === 0 && totalCounted === 0) {
        const msg = "Please enter currency denomination counts or disable denomination.";
        setDenomBalanceError(msg);
        setFieldErrors((prev) => ({ ...prev, currency_denomination: msg }));
        setSubmitError(msg);
        setIsSubmitting(false);
        scrollToErrorField("currency_denomination");
        return;
      }

      if (Math.abs(diff) >= 0.01) {
        const label = diff > 0 ? "overage" : "shortfall";
        const msg = `Currency Denomination has an ${label} of ${diff > 0 ? "+" : ""}${diff.toFixed(
          2
        )} (counted ${totalCounted.toFixed(2)}, expected ${targetAmount.toFixed(
          2
        )}). Denomination must be Balanced to proceed.`;
        setDenomBalanceError(msg);
        setFieldErrors((prev) => ({ ...prev, currency_denomination: msg }));
        setSubmitError(msg);
        setIsSubmitting(false);
        scrollToErrorField("currency_denomination");
        return;
      }
    }

    // Split Remittance multi-channel payout validation
    if (enableSplitPayout) {
      const targetAmount = parseFloat(form.amount || 0);
      if (splitLegs.length === 0) {
        const msg = "Please add at least one payout channel leg or disable split payout.";
        setSubmitError(msg);
        setIsSubmitting(false);
        return;
      }
      const sumLegs = splitLegs.reduce((sum, leg) => sum + (parseFloat(leg.amount) || 0), 0);
      const diff = Math.round((targetAmount - sumLegs) * 100) / 100;
      if (Math.abs(diff) >= 0.01) {
        const msg = `Split Remittance total (${sumLegs.toFixed(2)}) must exactly equal transfer amount (${targetAmount.toFixed(2)}). Difference: ${diff > 0 ? "+" : ""}${diff.toFixed(2)}`;
        setSubmitError(msg);
        setIsSubmitting(false);
        return;
      }
      for (let i = 0; i < splitLegs.length; i++) {
        const leg = splitLegs[i];
        if (leg.channel !== "Cash" && (!leg.wallet_reference || !leg.wallet_reference.trim())) {
          const msg = `Please enter mobile/wallet number for leg #${i + 1} (${leg.channel}).`;
          setSubmitError(msg);
          setIsSubmitting(false);
          return;
        }
      }
      if (!splitConsent) {
        const msg = "Customer consent acknowledgment is required for split remittance distribution.";
        setSubmitError(msg);
        setIsSubmitting(false);
        return;
      }
    }

    try {
      const uploadedDocuments = [];
      for (const row of documentRows) {
        const attachment = row.attachment instanceof File
          ? await uploadFile(row.attachment, { isPrivate: 1 })
          : row.attachment;
        if (typeof attachment !== 'string' || !attachment.trim()) throw new Error(`Please go back and reselect the attachment for ${row.document_type}. The selected file was lost after a page refresh.`);
        uploadedDocuments.push({
          document_type: row.document_type.trim(),
          document_number: row.document_number || "",
          issue_date: row.issue_date || "",
          expiry_date: row.expiry_date || "",
          issue_country: row.issue_country || "",
          attachment,
          notes: row.notes || "",
        });
      }
      const primaryDoc = uploadedDocuments.find((row) => row.attachment) || uploadedDocuments[0];
      const documentUrl = primaryDoc?.attachment || "";
      const computedFullName =
        buildFullName(
          form.first_name,
          form.middle_name,
          form.last_name,
          form.second_last_name_family_name
        ) ||
        form.full_name ||
        form.custom_full_name ||
        "";
      const submissionForm = {
        ...form,
        full_name: computedFullName,
        custom_full_name: computedFullName,
        documents: uploadedDocuments,
        document_upload: documentUrl,
        upload_additional_info: uploadedDocuments.find((row) => row.document_type === "Additional Info" || row.document_type === "Other")?.attachment || "",
        enable_split_payout: enableSplitPayout ? 1 : 0,
        customer_consent: splitConsent ? 1 : 0,
        distribution_legs: enableSplitPayout ? splitLegs : [],
      };

      console.log("Using loginUser for createCustomer:", loginUser);
      console.log("Currency Denomination Rows:", currencyDenominationRows);

      // If the user disables denomination, make sure rows are cleared before submitting.
      const denominationsEnabled =
        form.enable_currency_denomination === 1 ||
        form.enable_currency_denomination === "1" ||
        form.enable_currency_denomination === true;

      // const rowsToSubmit = denominationsEnabled ? currencyDenominationRows : [];
      const rowsToSubmit = denominationsEnabled ? currencyDenominationRows : [];

      // Run stock validation only when denomination is enabled and transaction type is Receive
      const activeTransferType = (
        form.transfer_type ||
        form.transaction_type ||
        "Send"
      ).trim();
      const isReceive = activeTransferType.toLowerCase() === "receive";

      if (denominationsEnabled && rowsToSubmit.length > 0 && isReceive) {
        const stockOk = await runStockCheck();

        if (!stockOk) {
          setIsSubmitting(false);
          return; // Stop submission if stock is insufficient
        }
      } else {
        setStockError("");
      }

      // Upload customer photo if a new file was captured or selected
      let customerUploadedImageUrl = "";
      if (customerImageFile instanceof File) {
        customerUploadedImageUrl = await uploadFile(customerImageFile, {
          isPrivate: 0,
        });
      }

      // Create / Fetch Customer
      let customerId = "";
      let customerFullName = "";

      if (selectedCustomer && (form.customer || form.customer_id)) {
        // Existing customer selected: reuse directly without re-creating
        customerId = form.customer || form.customer_id;
        customerFullName = form.custom_full_name || form.full_name;
        console.log("Reusing existing fetched customer:", customerId);

        // Update customer documents and/or photo if changed
        const updates = {};
        if (uploadedDocuments.length > 0 && documentUrl) {
          updates.custom_government_document = documentUrl;
          if (primaryDoc?.document_type) updates.custom_government_id = primaryDoc.document_type;
          if (primaryDoc?.document_number) updates.custom_passport_number = primaryDoc.document_number;
          if (primaryDoc?.issue_date) updates.custom_id_issue_date = primaryDoc.issue_date;
          if (primaryDoc?.expiry_date) updates.custom_id_expiry_date = primaryDoc.expiry_date;
        }
        if (customerImageFile instanceof File && customerUploadedImageUrl) {
          updates.image = customerUploadedImageUrl;
        }
        if (form.phone_number) {
          updates.mobile_no = form.phone_number;
        }
        if (form.risk_level) {
          updates.custom_risk_level = form.risk_level;
        }

        if (Object.keys(updates).length > 0) {
          await updateCustomer(customerId, updates, loginUser).catch((err) => {
            console.warn("Non-critical: could not update customer:", err);
          });
        }
        if (form.risk_level) {
          await updateCustomerRiskLevel(customerId, form.risk_level, loginUser).catch(() => { });
        }
      } else {
        // New customer: createCustomer creates record using 6-character code and image
        const customer = await createCustomer(form, documentUrl, loginUser, customerUploadedImageUrl);
        customerId = customer.name || customer.custom_customer_id || form.customer_id;
        customerFullName = customer.custom_full_name || customer.customer_name || form.full_name;

        const postCreateUpdates = {};
        if (customerUploadedImageUrl) postCreateUpdates.image = customerUploadedImageUrl;
        if (form.phone_number) postCreateUpdates.mobile_no = form.phone_number;
        if (form.risk_level) postCreateUpdates.custom_risk_level = form.risk_level;
        if (Object.keys(postCreateUpdates).length > 0 && customerId) {
          await updateCustomer(customerId, postCreateUpdates, loginUser).catch(() => { });
        }
        if (form.risk_level && customerId) {
          await updateCustomerRiskLevel(customerId, form.risk_level, loginUser).catch(() => { });
        }
      }

      // Create Transaction
      const transfer = await createMoneyTransfer(
        submissionForm,
        customerId,
        loginUser,
        documentUrl,
        rowsToSubmit,
        selectedWarehouse
      );

      if (form.customer_request_reference && transfer?.name) {
        try {
          await fetch("/api/method/moneygram.moneygram.api.customer_requests.complete_money_transfer_request", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              request_name: form.customer_request_reference,
              money_transfer_reference: transfer.name,
            }),
          });
        } catch (requestError) {
          console.warn("Money transfer created, but request completion could not be recorded", requestError);
        }
      }

      const currency =
        transfer.currency ||
        form.currency ||
        baseCurrencyData?.currency ||
        "FJD";

      const formattedAmount = Number(form.amount || transfer.amount || 0).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      const customerPhone =
        transfer.phone_number ||
        transfer.contact_mobile ||
        transfer.mobile_no ||
        transfer.phone ||
        transfer.mobile ||
        transfer.contact_number ||
        form.phone_number ||
        form.contact_number ||
        form.contact_mobile ||
        form.mobile_no ||
        form.phone ||
        form.mobile ||
        selectedCustomer?.mobile_no ||
        selectedCustomer?.phone_number ||
        selectedCustomer?.phone ||
        "";

      const transferWithDetails = {
        ...form,
        ...transfer,
        currency,
        full_name: customerFullName || form.full_name || transfer.full_name,
        customer_name: customerFullName || form.full_name || transfer.customer_name,
        customerFullName,
        phone_number: customerPhone,
        contact_mobile: customerPhone,
        transfer_type: form.transfer_type || transfer.transfer_type || "Send",
        transaction_type: form.transfer_type || transfer.transfer_type || "Send",
        enable_currency_denomination: form.enable_currency_denomination,
        currency_denomination:
          currencyDenominationRows.length > 0
            ? currencyDenominationRows
            : transfer.currency_denomination || [],
        enable_split_payout: enableSplitPayout ? 1 : 0,
        customer_consent: splitConsent ? 1 : 0,
        distribution_legs: enableSplitPayout ? splitLegs : [],
      };

      // success info
      setSuccessInfo({
        customer: customerId,
        customerFullName,
        contact_mobile: customerPhone,
        phone_number: customerPhone,
        transaction: transfer.name,
        amount: Number(form.amount || 0),
        currency,
        transfer: transferWithDetails,
        message: `Your transfer of ${currency} ${formattedAmount} has been securely processed. Your transaction ${transfer.name} is confirmed.`,
      });

      resetForm();
      setCurrencyDenominationRows([]);
      setTimeout(() => {
        const el = successAlertRef.current || document.getElementById("success-info-banner");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }, 100);
    } catch (err) {
      console.error(err);
      setSubmitError(err.message || "Error processing transfer. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const denominationsEnabled =
      form.enable_currency_denomination === 1 ||
      form.enable_currency_denomination === "1" ||
      form.enable_currency_denomination === true;

    if (!denominationsEnabled && currencyDenominationRows.length > 0) {
      setCurrencyDenominationRows([]);
    }
  }, [form.enable_currency_denomination]);

  const evalDependsOn = (condition, doc) => {
    if (!condition) return true;
    try {
      const expr = condition.replace(/^eval:/, "").trim();
      const fn = new Function("doc", `return ${expr}`);
      return Boolean(fn(doc));
    } catch (err) {
      console.warn("Error evaluating depends_on:", condition, err);
      return true;
    }
  };

  const shouldShowField = (field) => {
    if (field.fieldname === "amount") return true;

    const currentType = (form.transfer_type || form.transaction_type || "Send").trim();
    const normalizedType = currentType.toLowerCase() === "receive" ? "Receive" : "Send";

    const docContext = {
      ...form,
      transfer_type: normalizedType,
      transaction_type: normalizedType,
    };

    // 1. If this field is a Section Break itself
    if (field.fieldtype === "Section Break") {
      if (field.fieldname === "sender_details_section") {
        return normalizedType === "Send" && (field.depends_on ? evalDependsOn(field.depends_on, docContext) : true);
      }
      if (field.fieldname === "receiver_details_section") {
        return normalizedType === "Receive" && (field.depends_on ? evalDependsOn(field.depends_on, docContext) : true);
      }
      if (field.depends_on) {
        return evalDependsOn(field.depends_on, docContext);
      }
      return true;
    }

    // 2. The display depends on the section and not on the individual fields
    const parentSection = field.section || sectionMap.get(field.fieldname);
    if (parentSection) {
      if (parentSection.fieldname === "sender_details_section") {
        if (normalizedType !== "Send") return false;
      }
      if (parentSection.fieldname === "receiver_details_section") {
        if (normalizedType !== "Receive") return false;
      }
      if (parentSection.depends_on) {
        const sectionVisible = evalDependsOn(parentSection.depends_on, docContext);
        if (!sectionVisible) return false;
      }
    }

    // 3. Field's own depends_on (e.g. government_id_number depending on government_id_type)
    if (field.depends_on) {
      return evalDependsOn(field.depends_on, docContext);
    }

    return true;
  };

  // ── Auto-calculated Customer ID Expiry Status ──────────────────────────────
  const idExpiryStatus = React.useMemo(() => {
    const raw = form.id_expiry_date || form.custom_id_expiry_date;
    return getIdExpiryStatus(raw);
  }, [form.id_expiry_date, form.custom_id_expiry_date]);

  const requiredFieldsInfo = React.useMemo(() => {
    const fields = [];

    // 1. Identity Document (always mandatory for proceeding with money transfer)
    const hasUploadedIdDoc = Boolean(
      (documentRows && documentRows.some((row) => row.document_type?.trim() && (row.attachment instanceof File || (typeof row.attachment === "string" && row.attachment.trim())))) ||
      (form.document_upload instanceof File || (typeof form.document_upload === "string" && form.document_upload.trim()))
    );
    fields.push({
      fieldname: "documents",
      label: "Identity Document",
      isFilled: hasUploadedIdDoc,
    });

    // 2. Scan usableFields for fields marked reqd
    usableFields.forEach((f) => {
      if (
        f.fieldname === "customer_id" ||
        f.fieldname === "full_name" ||
        f.fieldname === "documents" ||
        f.fieldname === "rbf_purpose" ||
        f.fieldname === "beneficiary_name" ||
        f.fieldname === "sender_name" ||
        f.fieldtype === "Section Break" ||
        !f.reqd ||
        !shouldShowField(f)
      ) {
        return;
      }

      const val = form[f.fieldname];
      let filled = false;

      if (f.fieldname === "amount") {
        const num = Number(val);
        filled = !Number.isNaN(num) && num > 0;
      } else if (f.fieldname === "dob") {
        filled = Boolean(val && formatDate(val) && !isFutureDate(val));
      } else if (f.fieldname === "reference_number") {
        filled = /^\d{8}$/.test(String(val || "").trim());
      } else if (f.fieldname === "phone_number") {
        filled = validatePhoneNumber(val, { country: phoneCountry, required: true }).isValid;
      } else if (f.fieldname === "oet_code") {
        filled = Boolean(val && String(val).trim());
      } else if (f.fieldtype === "Check") {
        filled = val === 1 || val === "1" || val === true;
      } else {
        filled = val !== undefined && val !== null && String(val).trim() !== "";
      }

      fields.push({
        fieldname: f.fieldname,
        label: f.label || f.fieldname,
        isFilled: filled,
      });
    });

    // 3. Fallback core fields to ensure standard required fields are tracked even before metaFields load
    const standardCore = [
      { fieldname: "first_name", label: "First Name" },
      { fieldname: "last_name", label: "Last Name" },
      { fieldname: "dob", label: "Date of Birth" },
      { fieldname: "transfer_type", label: "Transfer Type" },
      { fieldname: "amount", label: "Amount" },
      { fieldname: "oet_code", label: "OET Code" },
      { fieldname: "reference_number", label: "Reference Number" },
      { fieldname: "phone_number", label: "Phone Number" },
      { fieldname: "tin_number", label: "TIN Number" },
      { fieldname: "risk_level", label: "Risk Level" },
    ];

    standardCore.forEach(({ fieldname, label }) => {
      if (!fields.some((item) => item.fieldname === fieldname)) {
        const val = form[fieldname];
        let filled = false;
        if (fieldname === "amount") {
          const num = Number(val);
          filled = !Number.isNaN(num) && num > 0;
        } else if (fieldname === "dob") {
          filled = Boolean(val && formatDate(val) && !isFutureDate(val));
        } else if (fieldname === "reference_number") {
          filled = /^\d{8}$/.test(String(val || "").trim());
        } else if (fieldname === "phone_number") {
          filled = validatePhoneNumber(val, { country: phoneCountry, required: true }).isValid;
        } else {
          filled = val !== undefined && val !== null && String(val).trim() !== "";
        }
        fields.push({
          fieldname,
          label,
          isFilled: filled,
        });
      }
    });

    fields.push({
      fieldname: "rbf_purpose",
      label: "Purpose of Transaction",
      isFilled: Boolean(form.rbf_purpose && String(form.rbf_purpose).trim()),
    });

    // 5. Transfer-type dependent required party name:
    const activeTransferType = form.transfer_type || "Send";
    if (activeTransferType === "Send") {
      fields.push({
        fieldname: "beneficiary_name",
        label: "Beneficiary Name",
        isFilled: Boolean(form.beneficiary_name && String(form.beneficiary_name).trim()),
      });
    } else if (activeTransferType === "Receive") {
      fields.push({
        fieldname: "sender_name",
        label: "Sender Name",
        isFilled: Boolean(form.sender_name && String(form.sender_name).trim()),
      });
    }

    // 4. If cash denomination is enabled, verify it is balanced
    const denominationsEnabled =
      form.enable_currency_denomination === 1 ||
      form.enable_currency_denomination === "1" ||
      form.enable_currency_denomination === true;

    if (denominationsEnabled) {
      const targetAmount = parseFloat(form.amount || 0);
      const totalCounted = denomStatusRef.current.total !== undefined
        ? denomStatusRef.current.total
        : currencyDenominationRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
      const diff = Math.abs(totalCounted - targetAmount);
      const isBalanced = currencyDenominationRows.length > 0 && diff < 0.01;

      fields.push({
        fieldname: "currency_denomination",
        label: "Currency Denomination (Balanced)",
        isFilled: isBalanced,
      });
    }

    const totalCount = fields.length;
    const completedCount = fields.filter((f) => f.isFilled).length;
    const missingFields = fields.filter((f) => !f.isFilled);
    const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const isAllComplete = completedCount === totalCount && totalCount > 0;

    return {
      fields,
      totalCount,
      completedCount,
      missingFields,
      percent,
      isAllComplete,
    };
  }, [usableFields, form, currencyDenominationRows, shouldShowField, documentRows, phoneCountry]);

  const customerInfoChecklist = React.useMemo(
    () =>
      validateCustomerChecklistInfo(
        {
          first_name: form.first_name,
          middle_name: form.middle_name,
          last_name: form.last_name,
          second_last_name_family_name: form.second_last_name_family_name,
          phone_number: form.phone_number,
          dob: form.dob,
          tin_number: form.tin_number,
          risk_level: form.risk_level,
        },
        { phoneCountry }
      ),
    [
      form.first_name,
      form.middle_name,
      form.last_name,
      form.second_last_name_family_name,
      form.phone_number,
      form.dob,
      form.tin_number,
      form.risk_level,
      phoneCountry,
    ]
  );

  const clearCustomerDetails = () => {
    setSelectedCustomer(null);
    setCustomerSearchQuery("");
    setCustomerFound(false);
    setCustomerLookupDone(false);
    setCustomerImageFile(null);
    setCustomerImageUrl("");
    setPhoneCountry("FJ");
    const transferField = metaFields.find((f) => f.fieldname === "transfer_type");
    const defaultType =
      transferField?.options
        ?.split("\n")
        .map((s) => s.trim())
        .filter(Boolean)[0] || "Send";
    setForm((prev) => ({
      ...prev,
      customer: "",
      customer_id: "",
      first_name: "",
      middle_name: "",
      last_name: "",
      second_last_name_family_name: "",
      full_name: "",
      custom_full_name: "",
      phone_number: "",
      dob: "",
      custom_date_of_birth: "",
      passport_number: "",
      custom_passport_number: "",
      document_upload: "",
      custom_government_document: "",
      custom_government_id: "",
      government_id_type: "",
      government_id_number: "",
      country: "",
      address: "",
      city: "",
      stateprovince: "",
      postal_code: "",
      email: "",
      contact_number: "",
      gender: "",
      occupation: "",
      tin_number: "",
      id_issue_date: "",
      id_expiry_date: "",
      id_issue_country: "",
      id_issue_state: "",
      risk_level: "",
      documents: [],
      beneficiary_name: "",
      destination_country: "",
      foreign_amount: "",
      exchange_rate: "",
      exchange_ate: "",
      fees_charged: "",
      sender_name: "",
      sent_country: "",
    }));
  };

  const handleClearForm = () => {
    if (isFormLocked || isSubmitting) return;
    const hasData =
      Boolean(form.amount) ||
      Boolean(form.customer_id) ||
      Boolean(form.full_name) ||
      Boolean(form.phone_number) ||
      Boolean(form.id_number) ||
      Boolean(form.remarks) ||
      Boolean(form.documents && form.documents.length > 0);

    if (hasData) {
      const confirmed = window.confirm(
        "Are you sure you want to clear the form? All entered data will be reset."
      );
      if (!confirmed) return;
    }
    resetForm();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const buildMoneyTransferInvoiceData = (transfer, info = successInfo) => {
    if (!transfer) return null;

    const amount = Number(transfer.amount || info?.amount || form.amount || 0);

    const isDenomEnabled = Boolean(
      transfer.enable_currency_denomination === 1 ||
      transfer.enable_currency_denomination === "1" ||
      transfer.enable_currency_denomination === true ||
      info?.transfer?.enable_currency_denomination === 1 ||
      info?.transfer?.enable_currency_denomination === "1" ||
      info?.transfer?.enable_currency_denomination === true
    );

    const customerName =
      transfer.full_name ||
      info?.customerFullName ||
      transfer.customer_name ||
      transfer.custom_customer_full_name ||
      transfer.custom_full_name ||
      form.full_name ||
      transfer.customer_id ||
      transfer.customer ||
      "—";

    const transferType =
      transfer.transfer_type ||
      transfer.transaction_type ||
      info?.transfer?.transfer_type ||
      info?.transfer?.transaction_type ||
      form.transfer_type ||
      "Send";

    const rawRows =
      transfer.currency_denomination ||
      info?.transfer?.currency_denomination ||
      currencyDenominationRows ||
      [];

    const rows = isDenomEnabled && Array.isArray(rawRows)
      ? rawRows.map((row, idx) => ({
        item_code: row.denomination || row.item_name || `Denomination ${idx + 1}`,
        qty: Number(row.qty || row.quantity || 0),
        rate:
          Number(row.qty || row.quantity || 0) > 0
            ? Number(row.amount || 0) / Number(row.qty || row.quantity || 0)
            : Number(row.amount || 0),
        amount: Number(row.amount || 0),
      }))
      : [];

    const now = new Date();
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const localTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;

    const rawTimestamp =
      transfer.posting_date ||
      transfer.modified ||
      transfer.creation ||
      localDate;

    const cleanPostingDate = String(rawTimestamp).includes(" ")
      ? String(rawTimestamp).split(" ")[0]
      : String(rawTimestamp).includes("T")
        ? String(rawTimestamp).split("T")[0]
        : String(rawTimestamp).split(".")[0];

    const cleanPostingTime =
      (transfer.posting_time ? String(transfer.posting_time).split(".")[0] : "") ||
      (transfer.modified_time ? String(transfer.modified_time).split(".")[0] : "") ||
      (String(rawTimestamp).includes(" ")
        ? String(rawTimestamp).split(" ")[1]?.split(".")[0]
        : String(rawTimestamp).includes("T")
          ? String(rawTimestamp).split("T")[1]?.split(".")[0]
          : "") ||
      localTime;

    return {
      ...transfer,
      company: transfer.company || "MH MoneyGram",
      currency: transfer.currency || "FJD",
      customer_name: customerName,
      custom_customer_full_name: customerName,
      custom_full_name: customerName,
      full_name: customerName,
      customer: transfer.customer_id || transfer.customer || info?.customer || "",
      contact_email:
        transfer.contact_email ||
        transfer.email ||
        form.contact_email ||
        form.email ||
        info?.contact_email ||
        info?.email ||
        "",
      contact_mobile:
        transfer.contact_mobile ||
        transfer.phone_number ||
        transfer.mobile_no ||
        transfer.phone ||
        transfer.mobile ||
        transfer.contact_number ||
        transfer.custom_contact_number ||
        form.contact_mobile ||
        form.phone_number ||
        form.mobile_no ||
        form.phone ||
        form.mobile ||
        form.contact_number ||
        info?.contact_mobile ||
        info?.phone_number ||
        info?.mobile_no ||
        info?.phone ||
        "",
      dob:
        transfer.dob ||
        transfer.custom_date_of_birth ||
        form.dob ||
        form.custom_date_of_birth ||
        info?.dob ||
        "",
      remarks:
        transfer.remarks ||
        transfer.custom_remarks ||
        form.remarks ||
        form.custom_remarks ||
        info?.remarks ||
        "",
      name: transfer.name || info?.transaction || "",
      oet_code: transfer.oet_code || form.oet_code || "",
      transfer_type: transferType,
      transaction_type: transferType,
      enable_currency_denomination: isDenomEnabled ? 1 : 0,
      enable_split_payout: transfer.enable_split_payout ?? (enableSplitPayout ? 1 : 0),
      customer_consent: transfer.customer_consent ?? (splitConsent ? 1 : 0),
      distribution_legs: transfer.distribution_legs || splitLegs || [],
      posting_date: cleanPostingDate,
      posting_time: cleanPostingTime,
      net_total: amount,
      grand_total: amount,
      rounded_total: amount,
      total_taxes_and_charges: Number(transfer.total_taxes_and_charges || 0),
      items: rows,
      beneficiary_name: transfer.beneficiary_name || form.beneficiary_name || transfer.receiver_name || form.receiver_name || "",
      destination_country: transfer.destination_country || form.destination_country || "",
      foreign_amount: transfer.foreign_amount ?? form.foreign_amount ?? "",
      exchange_rate: transfer.exchange_rate ?? transfer.exchange_ate ?? form.exchange_rate ?? form.exchange_ate ?? "",
      exchange_ate: transfer.exchange_ate ?? transfer.exchange_rate ?? form.exchange_ate ?? form.exchange_rate ?? "",
      fees_charged: transfer.fees_charged ?? form.fees_charged ?? "",
      sender_name: transfer.sender_name || form.sender_name || "",
      sent_country: transfer.sent_country || form.sent_country || "",
    };
  };

  const handlePrintInvoice = (transfer) => {
    if (!transfer) {
      setSubmitError("Cannot print invoice: transfer data is unavailable.");
      return;
    }

    const printData = buildMoneyTransferInvoiceData(transfer, successInfo);
    const hidden = document.getElementById("invoice-print-area");

    if (!hidden) {
      setSubmitError("Print template is not ready yet. Please try again.");
      return;
    }

    const invoiceHTML = hidden.innerHTML;
    const printWindow = window.open("", "_blank", "width=900,height=700");

    if (!printWindow) {
      setSubmitError("Unable to open print window. Please allow pop-ups.");
      return;
    }

    const styles = Array.from(document.styleSheets)
      .map((sheet) => {
        try {
          return Array.from(sheet.cssRules)
            .map((rule) => rule.cssText)
            .join("\n");
        } catch {
          return "";
        }
      })
      .join("\n");

    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Money Transfer - ${printData?.name || ""}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap" rel="stylesheet" />
        <style>
          @font-face {
            font-family: 'Inter';
            src: url('${window.location.origin}/assets/home/frontend/Inter.ttf') format('truetype');
            font-weight: 100 900;
            font-style: normal;
          }
          body { font-family: 'Inter', sans-serif; margin: 0; padding: 0; background: #fff; }
          @page { size: A4; margin: 8mm; }
          @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
          ${styles}
        </style>
      </head>
      <body>
        <div style="padding: 24px; max-width: 800px; margin: 0 auto;">
          ${invoiceHTML}
        </div>
      </body>
    </html>
  `);

    printWindow.document.close();
    printWindow.onload = () => {
      printWindow.focus();
      printWindow.print();
    };
  };

  const findFirstErrorField = (errors) => {
    if (!errors || Object.keys(errors).length === 0) return null;
    for (const field of orderedFields) {
      if (errors[field.fieldname]) {
        return field.fieldname;
      }
    }
    if (errors.documents) return "documents";
    if (errors.currency_denomination) return "currency_denomination";
    return Object.keys(errors)[0];
  };

  const scrollToErrorField = (fieldname) => {
    if (!fieldname) return;

    setTimeout(() => {
      let el =
        document.getElementById(`field-${fieldname}`) ||
        (fieldname === "oet_code" ? document.getElementById("field-oetCode") : null) ||
        (fieldname === "full_name" ? document.getElementById("field-first_name") : null) ||
        (fieldname === "customer_id" ? document.getElementById("field-customer-search") : null) ||
        document.querySelector(`[data-fieldname="${fieldname}"]`) ||
        document.querySelector(`[name="${fieldname}"]`);

      if (!el) {
        if (fieldname === "currency_denomination" && denomErrorRef.current) {
          el = denomErrorRef.current;
        } else if (fieldname === "documents") {
          el = document.getElementById("field-documents");
        }
      }

      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });

        // Green ring highlight animation (like exchange-new)
        el.style.outline = "2px solid #0B7A44";
        el.style.borderRadius = "12px";
        el.style.transition = "outline 0.3s ease";
        setTimeout(() => {
          el.style.outline = "";
          el.style.borderRadius = "";
          el.style.transition = "";
        }, 1500);

        // Try focusing the inner interactive control
        const input = el.querySelector(
          "input:not([type=hidden]):not([readonly]):not([disabled]), select:not([disabled]), textarea:not([disabled])"
        );
        if (input && typeof input.focus === "function") {
          try {
            setTimeout(() => input.focus({ preventScroll: true }), 350);
          } catch (_) { }
        }
      }
    }, 80);
  };

  const validateForm = () => {
    const errors = {};
    const hasUploadedIdDoc = Boolean(
      (documentRows && documentRows.some((row) => row.document_type?.trim() && (row.attachment instanceof File || (typeof row.attachment === "string" && row.attachment.trim())))) ||
      (form.document_upload instanceof File || (typeof form.document_upload === "string" && form.document_upload.trim()))
    );

    if (!hasUploadedIdDoc) {
      errors.documents = "An identity document is required to proceed with this transfer.";
    } else if (documentRows.some((row) => !row.document_type?.trim() || !(row.attachment instanceof File || (typeof row.attachment === "string" && row.attachment.trim())))) {
      errors.documents = "Each document row needs a document type and a valid attachment. Reselect files lost after a page refresh.";
    }
    usableFields.forEach((field) => {
      if (
        field.fieldtype === "Section Break" ||
        !field.reqd ||
        !shouldShowField(field) ||
        field.fieldname === "customer_id" ||
        field.fieldname === "full_name" ||
        field.fieldname === "beneficiary_name" ||
        field.fieldname === "sender_name"
      ) return;

      const value = form[field.fieldname];
      const isEmpty =
        value === undefined ||
        value === null ||
        value === "" ||
        (field.fieldtype === "Attach" && !value);

      if (isEmpty) {
        errors[field.fieldname] = `${field.label || field.fieldname} is required.`;
        return;
      }

      if (field.fieldname === "amount") {
        const amount = Number(value);
        if (Number.isNaN(amount) || amount <= 0) {
          errors[field.fieldname] = "Amount must be greater than zero.";
        }
      }

      if (field.fieldtype === "Date") {
        if (!formatDate(value)) {
          errors[field.fieldname] = `${field.label || "Date"} is required.`;
        } else if (field.fieldname === "dob" && isFutureDate(value)) {
          errors[field.fieldname] = "Date of birth must be a past date.";
        }
      }
    });

    if (!form.first_name || !String(form.first_name).trim()) {
      errors.first_name = "First Name is required.";
    }
    if (!form.last_name || !String(form.last_name).trim()) {
      errors.last_name = "Last Name is required.";
    }

    const activeTransferType = form.transfer_type || "Send";
    if (activeTransferType === "Send") {
      if (!form.beneficiary_name || !String(form.beneficiary_name).trim()) {
        errors.beneficiary_name = "Beneficiary Name is required.";
      }
    } else if (activeTransferType === "Receive") {
      if (!form.sender_name || !String(form.sender_name).trim()) {
        errors.sender_name = "Sender Name is required.";
      }
    }

    if (!form.dob || !String(form.dob).trim()) {
      errors.dob = "Date of birth is required.";
    } else if (isFutureDate(form.dob)) {
      errors.dob = "Date of birth must be a past date.";
    }
    const phoneCheck = validatePhoneNumber(form.phone_number, {
      country: phoneCountry,
      required: true,
      requiredMessage: "Phone number is required.",
      invalidMessage: "Please enter a valid phone number.",
    });
    if (!phoneCheck.isValid) {
      errors.phone_number = phoneCheck.error;
    }
    if (!form.tin_number || !String(form.tin_number).trim()) {
      errors.tin_number = "TIN number is required.";
    } else if (!/^\d+$/.test(String(form.tin_number).trim())) {
      errors.tin_number = "TIN number must contain numbers only.";
    }
    const refNum = String(form.reference_number || "").trim();
    if (!refNum) {
      errors.reference_number = "Reference number is required.";
    } else if (!/^\d{8}$/.test(refNum)) {
      errors.reference_number = "Reference number must be exactly 8 digits.";
    }

    const denominationsEnabled =
      form.enable_currency_denomination === 1 ||
      form.enable_currency_denomination === "1" ||
      form.enable_currency_denomination === true;

    if (denominationsEnabled) {
      const targetAmount = parseFloat(form.amount || 0);
      const totalCounted = denomStatusRef.current.total !== undefined
        ? denomStatusRef.current.total
        : currencyDenominationRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
      const diff = totalCounted - targetAmount;

      if (currencyDenominationRows.length === 0 && totalCounted === 0) {
        const msg = "Please enter currency denomination counts or disable denomination.";
        errors.currency_denomination = msg;
        setDenomBalanceError(msg);
      } else if (Math.abs(diff) >= 0.01) {
        const label = diff > 0 ? "overage" : "shortfall";
        const msg = `Currency Denomination has an ${label} of ${diff > 0 ? "+" : ""}${diff.toFixed(
          2
        )} (counted ${totalCounted.toFixed(2)}, expected ${targetAmount.toFixed(
          2
        )}). Denomination must be Balanced to proceed.`;
        errors.currency_denomination = msg;
        setDenomBalanceError(msg);
      } else {
        setDenomBalanceError("");
      }
    } else {
      setDenomBalanceError("");
    }

    // Explicitly validate required amount
    const amountVal = form.amount;
    if (
      amountVal === undefined ||
      amountVal === null ||
      amountVal === "" ||
      String(amountVal).trim() === ""
    ) {
      errors.amount = "Amount is required.";
    } else {
      const num = Number(amountVal);
      if (Number.isNaN(num) || num <= 0) {
        errors.amount = "Amount must be greater than zero.";
      }
    }

    if (!form.oet_code || !String(form.oet_code).trim()) {
      errors.oet_code = "OET Code is required.";
    }
    if (!form.risk_level || !String(form.risk_level).trim()) {
      errors.risk_level = "Risk level is required.";
    }

    const errorKeys = Object.keys(errors);
    setFieldErrors(errors);

    if (errorKeys.length > 0) {
      const firstField = findFirstErrorField(errors);
      const fieldMeta = usableFields.find((f) => f.fieldname === firstField);
      const fieldLabel =
        fieldMeta?.label ||
        (firstField === "documents"
          ? "Documents"
          : firstField === "currency_denomination"
            ? "Currency Denomination"
            : firstField);

      setSubmitError(errors[firstField] || `Please fill in the required field: ${fieldLabel}.`);
      scrollToErrorField(firstField);
      return false;
    }

    setSubmitError("");
    return true;
  };

  /**
   * Render field label with red mandatory asterisk and optional badge (e.g. Expired ID)
   */
  const renderLabel = (field, extraBadge = null) => {
    if (!extraBadge) {
      return (
        <label className={labelStyle}>
          {field.label}
          {field.reqd || field.fieldname === "amount" ? (
            <span className="text-red-500 ml-1">*</span>
          ) : null}
        </label>
      );
    }
    return (
      <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1.5">
        <label className="text-label font-semibold text-ink inline-flex items-center">
          {field.label}
          {field.reqd || field.fieldname === "amount" ? (
            <span className="text-danger ml-1">*</span>
          ) : null}
        </label>
        {extraBadge}
      </div>
    );
  };

  const renderFieldError = (fieldname) =>
    fieldErrors[fieldname] ? (
      <p className="mt-1.5 text-label font-normal text-danger flex items-center gap-1">
        <span className="inline-block text-danger font-semibold">⚠</span>
        {fieldErrors[fieldname]}
      </p>
    ) : null;

  const renderForeignAmountField = (inputId) => (
    <label id="field-foreign_amount">
      <span className="lbl">Foreign Amount</span>
      <CurrencyInput
        id={inputId}
        maxDecimals={2}
        className={`inp ${fieldErrors?.foreign_amount ? "!border-danger ring-1 ring-danger" : ""}`}
        value={form.foreign_amount ?? ""}
        onChange={(e) => handleChange("foreign_amount", e.target.value)}
        placeholder="0.00"
        disabled={isFormLocked}
      />
      {renderFieldError("foreign_amount")}
    </label>
  );

  const renderField = (field) => {
    if (!shouldShowField(field)) return null;

    if (field.fieldname === "transfer_type") {
      const rawOptions = field.options
        ? field.options.split("\n").map((opt) => opt.trim()).filter(Boolean)
        : ["Send", "Receive"];

      const selectedValue = form[field.fieldname] || rawOptions[0];

      return (
        <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="col-span-1 md:col-span-2 min-w-0">
          {renderLabel(field)}
          <div className="grid grid-cols-2 gap-3 min-w-0">
            {rawOptions.map((opt) => {
              const active = selectedValue === opt;
              const isSend = opt.toLowerCase().includes("send");
              const Icon = isSend ? ArrowUpRight : ArrowDownLeft;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={isFormLocked}
                  onClick={() => handleChange(field.fieldname, opt)}
                  className={`relative py-4 px-3 sm:px-4 rounded-xl border-2 text-sm font-medium transition-all flex flex-col items-center gap-2 cursor-pointer min-w-0 ${active
                    ? "border-[#E00000] bg-[#E00000]/5 text-[#B70000]"
                    : "border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:text-gray-900"
                    }`}
                >
                  {active && (
                    <CheckCircle2
                      size={13}
                      className="absolute top-2.5 right-2.5 text-[#E00000]"
                      strokeWidth={2.5}
                    />
                  )}
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${active
                      ? "bg-[#E00000] text-white"
                      : "bg-gray-100 text-gray-600"
                      }`}
                  >
                    <Icon size={17} strokeWidth={1.75} />
                  </div>
                  <span
                    className={
                      active ? "text-[#B70000] font-bold" : "text-gray-700 font-semibold"
                    }
                  >
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>
          {renderFieldError(field.fieldname)}
        </div>
      );
    }

    if (field.fieldname === "customer_id") {
      return <input key={field.fieldname} type="hidden" name="customer_id" value={form.customer_id || ""} />;
    }

    if (field.fieldname === "oet_code") {
      return (
        <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
          {renderLabel(field)}
          {potError ? (
            <p className="text-[#E00000] text-sm font-medium mt-1">Failed to load OET codes</p>
          ) : potLoading ? (
            <div className="h-12 rounded-lg animate-pulse bg-gray-100 mt-1" />
          ) : (
            <div className="relative min-w-0">
              <select
                className={`${getInputStyle("oet_code")} appearance-none pr-10 cursor-pointer`}
                value={form.oet_code || ""}
                disabled={isFormLocked}
                onChange={(e) => handleChange("oet_code", e.target.value)}
              >
                <option value="" disabled className="text-gray-400 bg-white">Select OET Code</option>
                {potOptions.map((pot) => (
                  <option key={pot.code} value={pot.code} className="text-gray-900 bg-white py-1">
                    {pot.label}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-gray-400">
                <ChevronDown size={16} />
              </div>
            </div>
          )}
          {renderFieldError(field.fieldname)}
        </div>
      );
    }

    const commonProps = {
      className: getInputStyle(field.fieldname),
      value: form[field.fieldname] || "",
      onChange: (e) =>
        handleChange(field.fieldname, e.target.value),
    };

    switch (field.fieldtype) {
      case "Data":
        const isAmount = field.fieldname === "amount";
        const isFullName = field.fieldname === "full_name";
        const isPhoneNumber = field.fieldname === "phone_number";
        const isTinNumber = field.fieldname === "tin_number";
        const isReferenceNumber = field.fieldname === "reference_number";

        if (isTinNumber || isReferenceNumber) {
          return (
            <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
              {renderLabel(field)}
              <input
                {...commonProps}
                type="text"
                inputMode="numeric"
                pattern={isReferenceNumber ? "[0-9]{8}" : "[0-9]*"}
                maxLength={isReferenceNumber ? 8 : undefined}
                onChange={(e) => handleNumberInput(field.fieldname, e)}
                onBeforeInput={handleNumberBeforeInput}
                onPaste={(e) => handleNumberPaste(field.fieldname, e)}
                autoComplete="one-time-code"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
              />
              {renderFieldError(field.fieldname)}
            </div>
          );
        }

        if (isFullName) {
          return (
            <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
              {renderLabel(field)}
              <CustomerAutocompleteInput
                value={form[field.fieldname] || ""}
                onChange={(val) => {
                  handleChange(field.fieldname, val);
                  if (!val || !val.trim()) {
                    clearCustomerDetails();
                  } else if (selectedCustomer && val !== (selectedCustomer.custom_full_name || selectedCustomer.customer_name || selectedCustomer.full_name)) {
                    setSelectedCustomer(null);
                    setCustomerFound(false);
                    setForm((prev) => ({ ...prev, customer: "" }));
                  }
                }}
                onSelectCustomer={handleSelectCustomer}
                inputStyle={getInputStyle(field.fieldname)}
                disabled={isFormLocked}
                loginUser={loginUser}
                searchField="name"
                placeholder="Type customer name, or search by ID, phone, govt ID..."
              />
              {renderFieldError(field.fieldname)}
            </div>
          );
        }

        if (isPhoneNumber) {
          return (
            <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
              {renderLabel(field)}
              <CustomerAutocompleteInput
                value={form[field.fieldname] || ""}
                onChange={(val) => {
                  handleChange(field.fieldname, val);
                  if (!val || !val.trim()) {
                    clearCustomerDetails();
                  } else if (selectedCustomer && val !== (selectedCustomer.phone_number || selectedCustomer.mobile_no || selectedCustomer.phone)) {
                    setSelectedCustomer(null);
                    setCustomerFound(false);
                    setForm((prev) => ({ ...prev, customer: "" }));
                  }
                }}
                onSelectCustomer={handleSelectCustomer}
                inputStyle={getInputStyle(field.fieldname)}
                disabled={isFormLocked}
                loginUser={loginUser}
                searchField="phone"
                placeholder="Type phone number or search past customer..."
              />
              {renderFieldError(field.fieldname)}
            </div>
          );
        }

        if (isAmount) {
          return (
            <div
              key={field.fieldname}
              id={`field-${field.fieldname}`}
              data-fieldname={field.fieldname}
              className="col-span-1 md:col-span-2 min-w-0"
            >
              {renderLabel(
                field,
                <span className="text-overline font-semibold uppercase tracking-wider text-brand-600 bg-brand-50 border border-brand-200/60 px-2 py-0.5 rounded-md">
                  Transfer Amount
                </span>
              )}
              <div className="relative rounded-2xl shadow-xs">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 z-10">
                  <span className="text-muted font-bold text-amount">FJ$</span>
                </div>
                <CurrencyInput
                  {...commonProps}
                  placeholder="0.00"
                  maxDecimals={2}
                  className={getInputStyle(
                    field.fieldname,
                    "fjd-input pl-14 text-amount font-bold text-ink placeholder:text-muted py-3.5 bg-white border-2 border-red-200 focus:border-[#E00000] focus:ring-4 focus:ring-red-100 tnum"
                  )}
                  autoComplete="one-time-code"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                />
              </div>
              {renderFieldError(field.fieldname)}
            </div>
          );
        }

        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
            {renderLabel(field)}
            <input
              {...commonProps}
              type="text"
              autoComplete="one-time-code"
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
            />
            {renderFieldError(field.fieldname)}
          </div>
        );

      case "Check":
        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="col-span-1 md:col-span-2 flex items-center gap-3 py-1 min-w-0">
            <input
              id={field.fieldname}
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-[#E00000] focus:ring-[#E00000]"
              checked={
                form[field.fieldname] === 1 ||
                form[field.fieldname] === "1" ||
                form[field.fieldname] === true
              }
              onChange={(e) =>
                handleChange(field.fieldname, e.target.checked ? 1 : 0)
              }
            />
            <label htmlFor={field.fieldname} className="text-label font-semibold text-ink cursor-pointer">
              {field.label}
            </label>
          </div>
        );

      case "Date": {
        const isExpiry = field.fieldname?.toLowerCase().includes("expiry");
        const isDob = field.fieldname === "dob";

        let selectedDate = null;
        if (form[field.fieldname]) {
          const raw = form[field.fieldname];
          if (raw instanceof Date) {
            selectedDate = isNaN(raw.getTime()) ? null : raw;
          } else if (typeof raw === "string") {
            const parts = raw.split("-");
            if (parts.length === 3) {
              selectedDate = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            } else {
              const parsed = new Date(raw);
              selectedDate = isNaN(parsed.getTime()) ? null : parsed;
            }
          }
        }

        const fieldExpiryStatus = isExpiry
          ? getIdExpiryStatus(form[field.fieldname] || (field.fieldname === "id_expiry_date" ? form.custom_id_expiry_date : null))
          : { isExpired: false, isExpiringSoon: false };

        const expiryBadge = isExpiry && fieldExpiryStatus.isExpired ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-caption font-semibold bg-danger text-white shadow-xs animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
            EXPIRED ID ({fieldExpiryStatus.daysExpired === 1 ? "1 day ago" : `${fieldExpiryStatus.daysExpired}d ago`})
          </span>
        ) : isExpiry && fieldExpiryStatus.isExpiringSoon ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-caption font-semibold bg-amber-100 text-amber-800 border border-amber-300">
            ⚠️ Expires in {fieldExpiryStatus.daysDiff}d
          </span>
        ) : null;

        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
            {renderLabel(field, expiryBadge)}
            <div className="w-full min-w-0">
              <DatePicker
                selected={selectedDate}
                onChange={(date) => {
                  const formatted = formatLocalDate(date);
                  handleChange(field.fieldname, formatted);
                  if (isDob && isFutureDate(formatted)) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      dob: "Date of birth must be a past date.",
                    }));
                  }
                }}
                wrapperClassName="w-full block"
                className={`${getInputStyle(field.fieldname)} w-full min-w-0 ${isExpiry && fieldExpiryStatus.isExpired
                  ? "border-danger bg-red-50/30 text-danger font-semibold ring-2 ring-red-200"
                  : ""
                  }`}
                dateFormat="yyyy-MM-dd"
                showYearDropdown
                showMonthDropdown
                dropdownMode="select"
                {...(isDob
                  ? {
                    maxDate: new Date(new Date().setDate(new Date().getDate() - 1)),
                    yearDropdownItemNumber: 100,
                    scrollableYearDropdown: true,
                    openToDate: new Date(2000, 0, 1),
                  }
                  : isExpiry
                    ? {
                      yearDropdownItemNumber: 30,
                      scrollableYearDropdown: true,
                      openToDate: new Date(),
                    }
                    : {
                      maxDate: new Date(),
                      yearDropdownItemNumber: 50,
                      scrollableYearDropdown: true,
                    })}
              />
            </div>
            {isExpiry && fieldExpiryStatus.isExpired && (
              <div className="mt-2.5 p-3 rounded-2xl bg-red-50 border border-red-200 text-label text-danger flex items-start gap-2.5 shadow-xs">
                <span className="text-lg leading-none shrink-0 text-danger">🚫</span>
                <div className="min-w-0">
                  <div className="font-bold text-danger text-label">
                    Expired Identification Document
                  </div>
                  <p className="mt-0.5 text-label text-danger leading-relaxed">
                    This ID expired on <strong className="underline">{fieldExpiryStatus.formattedDate}</strong> ({fieldExpiryStatus.daysExpired} {fieldExpiryStatus.daysExpired === 1 ? "day" : "days"} ago). Review the document and follow applicable procedures before proceeding.
                  </p>
                </div>
              </div>
            )}
            {renderFieldError(field.fieldname)}
          </div>
        );
      }

      case "Select": {
        const options = field.options?.split("\n").map((opt) => opt.trim()).filter(Boolean) || [];

        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
            {renderLabel(field)}
            <div className="relative min-w-0">
              <select
                {...commonProps}
                disabled={isFormLocked}
                className={`${getInputStyle(field.fieldname)} appearance-none pr-10 cursor-pointer`}
              >
                <option value="" className="text-gray-400 bg-white">Select {field.label || field.fieldname}</option>
                {options.map((opt) => (
                  <option key={opt} value={opt} className="text-gray-900 bg-white py-1">
                    {opt}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-gray-400">
                <ChevronDown size={16} />
              </div>
            </div>
            {renderFieldError(field.fieldname)}
          </div>
        );
      }

      case "Small Text":
      case "Text":
        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="col-span-1 md:col-span-2 min-w-0">
            {renderLabel(field)}
            <textarea
              {...commonProps}
              rows={2}
              placeholder={`Enter ${field.label || field.fieldname}`}
            />
            {renderFieldError(field.fieldname)}
          </div>
        );

      case "Link": {
        if (
          field.fieldname === "warehouse" ||
          field.fieldname === "customer_id" ||
          field.fieldname === "amended_from"
        ) {
          return null;
        }

        const doctype = field.options;
        const rawOptions = (doctype && linkOptionsMap[doctype]) || [];
        const isLoading =
          (doctype && loadingLinkOptions[doctype]) ||
          (doctype === "Country" && hookCountriesLoading && rawOptions.length === 0);

        const currentValue = form[field.fieldname] || "";
        const hasSelectedNotInList =
          currentValue && !rawOptions.some((opt) => opt.value === currentValue);

        return (
          <div key={field.fieldname} id={`field-${field.fieldname}`} data-fieldname={field.fieldname} className="min-w-0">
            {renderLabel(field)}
            <div className="relative min-w-0">
              <select
                {...commonProps}
                disabled={isFormLocked || isLoading}
                className={`${getInputStyle(field.fieldname)} appearance-none pr-10 cursor-pointer`}
                onFocus={() => {
                  if (doctype && !linkOptionsMap[doctype] && !loadingLinkOptions[doctype]) {
                    fetchLinkOptions(doctype);
                  }
                }}
              >
                <option value="" className="text-gray-400 bg-white">
                  {isLoading
                    ? `Loading ${field.label || doctype}...`
                    : `Select ${field.label || doctype}`}
                </option>
                {hasSelectedNotInList && (
                  <option value={currentValue} className="text-gray-900 bg-white py-1">{currentValue}</option>
                )}
                {rawOptions.map((opt) => (
                  <option key={opt.value} value={opt.value} className="text-gray-900 bg-white py-1">
                    {opt.label}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3.5 text-gray-400">
                <ChevronDown size={16} />
              </div>
            </div>
            {renderFieldError(field.fieldname)}
          </div>
        );
      }

      case "Section Break":
        return null;

      default:
        return null;
    }
  };

  const renderSectionHeader = (title, subtitle = null, badge = null) => (
    <div className="w-full min-w-0 mb-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <span className="w-1.5 h-4 bg-[#E00000] rounded-full inline-block shrink-0" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-gray-800">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {badge}
          {subtitle && (
            <span className="text-xs text-gray-400 font-medium hidden sm:inline-block">
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );


  const isFormLocked = Boolean(successInfo);
  return (
    <div className="money-transfer-new min-h-screen flex flex-col bg-page text-ink transition-colors">
      <style>{`
        .money-transfer-new {
          background-color: var(--color-page);
          min-height: 100vh;
          font-family: var(--font-sans);
          color: var(--color-ink);
        }
        .money-transfer-new .card {
          background-color: var(--color-surface);
          border: 1px solid var(--color-line);
          border-radius: var(--radius-card);
        }
        .money-transfer-new .lbl {
          display: block;
          font-size: 14px;
          line-height: 20px;
          font-weight: 600;
          letter-spacing: normal;
          text-transform: none;
          color: var(--color-ink);
          margin-bottom: 6px;
        }
        .money-transfer-new .inp {
          width: 100%;
          height: 48px;
          border: 1px solid var(--color-line-strong);
          border-radius: var(--radius-input);
          padding: 0 14px;
          font: 500 15px / 22px var(--font-sans);
          font-variant-numeric: tabular-nums;
          color: var(--color-ink);
          background-color: var(--color-surface);
          box-sizing: border-box;
          transition: border-color .15s, box-shadow .15s;
        }
        .money-transfer-new .inp:focus {
          outline: none;
          border-color: var(--color-brand-600);
          box-shadow: 0 0 0 3px rgba(200, 16, 46, 0.15);
        }
        .money-transfer-new .sec {
          padding: 28px;
          border-bottom: 1px solid var(--color-line);
        }
        .money-transfer-new .h {
          display: flex;
          align-items: center;
          gap: 12px;
          margin: 0 0 20px;
          font-size: 18px;
          line-height: 24px;
          font-weight: 700;
          color: var(--color-ink);
        }
        .money-transfer-new .n {
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background-color: var(--color-ink);
          color: var(--color-surface);
          font-size: 13px;
          line-height: 18px;
          font-weight: 700;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .money-transfer-new .g2 {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }
        .money-transfer-new .g3 {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }
        @media (max-width: 840px) {
          .money-transfer-new .g2,
          .money-transfer-new .g3 {
            grid-template-columns: 1fr;
          }
        }
        .money-transfer-new .chip {
          display: inline-flex;
          align-items: center;
          height: 32px;
          padding: 0 12px;
          border-radius: 999px;
          font-size: 13px;
          line-height: 18px;
          font-weight: 600;
          background-color: var(--color-chip);
          color: var(--color-ink-soft);
        }
        .money-transfer-new .ok {
          background-color: var(--color-success-bg);
          color: var(--color-success-fg);
        }
        .money-transfer-new .warn {
          background-color: var(--color-warning-bg);
          color: var(--color-warning-fg);
        }
        .money-transfer-new .info {
          background-color: var(--color-info-bg);
          color: var(--color-info-fg);
        }
        .money-transfer-new .opt {
          border: 1.5px solid var(--color-line-strong);
          border-radius: 12px;
          padding: 16px;
          background-color: var(--color-surface);
          cursor: pointer;
          transition: all .15s;
        }
        .money-transfer-new .opt:hover {
          border-color: var(--color-brand-600);
        }
        .money-transfer-new .opt.sel {
          border-color: var(--color-brand-600);
          background-color: var(--color-brand-50);
        }
        .money-transfer-new .row {
          display: flex;
          justify-content: space-between;
          font-size: 15px;
          line-height: 22px;
          font-weight: 400;
          padding: 8px 0;
          border-bottom: 1px solid var(--color-line-subtle);
        }
        .money-transfer-new .row span:first-child {
          color: var(--color-muted);
        }
        .money-transfer-new .row span:last-child {
          font-weight: 500;
          font-variant-numeric: tabular-nums;
          color: var(--color-ink);
        }
        .money-transfer-new .btn {
          height: 52px;
          padding: 0 28px;
          border-radius: 12px;
          border: 0;
          background-color: var(--color-brand-600);
          color: #fff;
          font: 600 16px / 24px var(--font-sans);
          cursor: pointer;
          transition: all .15s;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .money-transfer-new .btn:hover:not(:disabled) {
          background-color: var(--color-brand-700);
        }
        .money-transfer-new .btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .money-transfer-new .ghost {
          background-color: var(--color-surface);
          color: var(--color-ink);
          border: 1px solid var(--color-line-strong);
        }
        .money-transfer-new .ghost:hover:not(:disabled) {
          background-color: var(--color-surface-alt);
        }
        .money-transfer-new .tab {
          height: 50px;
          padding: 0 28px;
          border: 0;
          background: transparent;
          font: 600 16px / 24px var(--font-sans);
          color: var(--color-muted);
          border-radius: 12px;
          cursor: pointer;
          transition: all .15s;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-decoration: none;
        }
        .money-transfer-new .tab.on {
          background-color: var(--color-brand-600);
          color: #fff;
        }
        .money-transfer-new .chk {
          display: flex;
          gap: 10px;
          align-items: center;
          font-size: 14px;
          line-height: 20px;
          font-weight: 600;
          padding: 6px 0;
          color: var(--color-ink);
        }
        .money-transfer-new .dot {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background-color: var(--color-success);
          flex: none;
          display: grid;
          place-items: center;
          color: #fff;
          font-size: 12px;
          line-height: 16px;
        }
        .money-transfer-new .dot.o {
          background-color: var(--color-surface);
          border: 2px solid var(--color-line-strong);
        }
        @media (max-width: 1024px) {
          .money-transfer-new .main-layout {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>

      <Navbar />

      <main className="grow py-6 px-4 sm:px-6 w-full pb-20">
        <div className="max-w-[80%] mx-auto">


          {/* Top Board Rates Bar with Scrolling Marquee */}
          <BoardRatesBar exchangeType="SELL" />

          {/* Service Mode Navigation Tabs */}
          <TransactionTabBar
            activeTab="TRANSFER"
            transferType={form.transfer_type || "Send"}
            onTabChange={(target) => {
              if (target === "Send" || target === "Receive") {
                resetForm(target);
              }
            }}
          />

          {/* Main 2-Column Grid */}
          <div className="main-layout" style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "24px", alignItems: "start" }}>

            {/* Left Column: Unified Form Card */}
            <div className="card" style={{ overflow: "hidden" }}>

              {/* Warehouse Notice if not assigned */}
              {!selectedWarehouse?.warehouse && (
                <div style={{ padding: "16px 28px", background: "#FFF3D6", color: "#7A4B00", borderBottom: "1px solid #E3E6EB", fontSize: "14px" }}>
                  <strong>Branch location required:</strong> Please select a branch location in Settings before processing transactions.
                </div>
              )}

              {/* Success Info Banner */}
              {successInfo && (
                <div
                  ref={successAlertRef}
                  id="success-info-banner"
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: "16px 28px",
                    background: "var(--color-success-bg, #E3F3EA)",
                    color: "var(--color-success-fg, #0B5A33)",
                    borderBottom: "1px solid var(--color-line, #E3E6EB)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div>
                    <strong>Transfer Complete!</strong> {successInfo.message || `Transaction ID: ${successInfo.transaction}`}
                    <div style={{ fontSize: "12px", marginTop: "4px" }}>
                      Customer: {successInfo.customerFullName} • Ref: {successInfo.transaction}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => handlePrintInvoice(successInfo.transfer)}
                      className="btn"
                      style={{ height: "38px", padding: "0 18px", fontSize: "13px" }}
                    >
                      Print Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setSuccessInfo(null)}
                      className="btn ghost"
                      style={{ height: "38px", padding: "0 18px", fontSize: "13px" }}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {/* Submit Error Banner */}
              {submitError && (
                <div
                  id="submit-error-banner"
                  role="alert"
                  style={{
                    padding: "14px 28px",
                    background: "var(--color-danger-bg, #FDF1F3)",
                    color: "var(--color-danger-fg, #C8102E)",
                    borderBottom: "1px solid var(--color-line, #E3E6EB)",
                    fontSize: "14px",
                  }}
                >
                  {submitError}
                </div>
              )}

              <fieldset
                disabled={isFormLocked}
                style={{ border: 0, padding: 0, margin: 0, opacity: isFormLocked ? 0.6 : 1 }}
              >
                {/* ── SECTION 1: TRANSFER ── */}
                <div id="field-amount" className="sec">
                  <h2 className="h"><span className="n">1</span>Transfer ({form.transfer_type || "Send"})</h2>

                  {/* Amount · FJD */}
                  <label>
                    <span className="lbl">
                      Amount · FJD <span className="text-[#E00000] ml-0.5">*</span>
                    </span>
                    <CurrencyInput
                      id="input-transfer-amount"
                      ignoreLimits={false}
                      maxDecimals={2}
                      className="inp"
                      style={{ height: "64px", fontSize: "28px", fontWeight: 700 }}
                      value={form.amount || ""}
                      onChange={(e) => handleChange("amount", e.target.value)}
                      placeholder="0.00"
                    />
                  </label>
                  {renderFieldError("amount")}

                  {/* Reference Number, Transaction ID, OET code */}
                  <div className="grid grid-cols-2 gap-4" style={{ marginTop: "16px" }}>
                    <label id="field-reference_number">
                      <span className="lbl">
                        Reference number <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <input
                        className="inp"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{8}"
                        maxLength={8}
                        value={form.reference_number || ""}
                        onChange={(e) => handleNumberInput("reference_number", e)}
                        onBeforeInput={handleNumberBeforeInput}
                        onPaste={(e) => handleNumberPaste("reference_number", e)}
                        placeholder="e.g. 12345678"
                      />
                      {renderFieldError("reference_number")}
                    </label>



                    <label id="field-oetCode">
                      <span className="lbl">
                        OET code <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <select
                        className="inp"
                        value={form.oet_code || ""}
                        disabled={isFormLocked}
                        onChange={(e) => handleChange("oet_code", e.target.value)}
                      >
                        <option value="" disabled>Select OET Code</option>
                        {potOptions && potOptions.length > 0 ? (
                          potOptions.map((pot) => (
                            <option key={pot.code} value={pot.code}>
                              {pot.label}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="18">18 - Transport equipment & parts thereof</option>
                            <option value="39">39 - Gifts, maintenance, donations and transfers - Individuals</option>
                            <option value="34">34 - Education Services</option>
                            <option value="35">35 - Medical Services</option>
                            <option value="55">55 - Others</option>
                          </>
                        )}
                      </select>
                      {renderFieldError("oet_code")}
                    </label>
                  </div>

                  {/* Remarks */}
                  <div style={{ marginTop: "16px" }}>
                    <label>
                      <span className="lbl">Remarks</span>
                      <input
                        className="inp"
                        value={form.remarks || ""}
                        onChange={(e) => handleChange("remarks", e.target.value)}
                        placeholder="Transaction remarks or notes"
                      />
                    </label>
                  </div>
                </div>

                {/* ── SECTION 2: CUSTOMER ── */}
                <div id="field-customer" className="sec">
                  <h2 className="h"><span className="n">2</span>Customer</h2>

                  <input type="hidden" name="customer_id" value={form.customer_id || ""} />

                  {/* Unified Customer Search Bar */}
                  <div id="field-customer-search" className="relative" style={{ marginBottom: "16px" }}>
                    <label className="flex items-center gap-1.5 text-xs uppercase font-bold text-gray-700 tracking-wider mb-2">
                      <Search size={12} className="text-[#E00000]" />
                      <span>Search Existing Customer (Name / Customer ID / Phone)</span>
                    </label>
                    <CustomerAutocompleteInput
                      value={customerSearchQuery}
                      onChange={(val) => setCustomerSearchQuery(val)}
                      onSelectCustomer={handleSelectCustomer}
                      onClear={() => clearCustomerDetails()}
                      onAddFromSearch={handleAddCustomerFromSearch}
                      selectedCustomerName={
                        selectedCustomer
                          ? form.full_name ||
                          selectedCustomer.custom_full_name ||
                          selectedCustomer.customer_name ||
                          selectedCustomer.full_name ||
                          ""
                          : ""
                      }
                      isUnifiedSearch={true}
                      disabled={isFormLocked}
                      loginUser={loginUser}
                      searchField="name"
                      placeholder="Search by full name, customer ID, or phone number..."
                      hasError={Boolean(fieldErrors?.first_name || fieldErrors?.last_name)}
                    />
                    {selectedCustomer && (
                      <div className="mt-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                        <span className="font-medium truncate">
                          Selected: <strong>{form.full_name || selectedCustomer.custom_full_name || selectedCustomer.customer_name}</strong>
                          {form.customer_id ? ` (${form.customer_id})` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => clearCustomerDetails()}
                          className="text-emerald-700 hover:text-emerald-900 font-semibold shrink-0"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                    <SanctionMatchModal
                      open={showSanctionModal}
                      match={sanctionScreening?.matches?.[0]}
                      onClose={() => setShowSanctionModal(false)}
                    />

                    {sanctionLoading && (
                      <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                        Matching with UN sanction list...
                      </div>
                    )}
                    <SanctionMatchModal
                      open={showSanctionModal}
                      match={sanctionScreening?.matches?.[0]}
                      onClose={() => setShowSanctionModal(false)}
                    />

                    {!sanctionLoading && sanctionScreening && (!sanctionScreening.matches || sanctionScreening.matches.length === 0) && (
                      <div className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                        No UN sanction list match found.
                      </div>
                    )}
                    <SanctionMatchModal
                      open={showSanctionModal}
                      match={sanctionScreening?.matches?.[0]}
                      onClose={() => setShowSanctionModal(false)}
                    />

                    {!sanctionLoading && sanctionScreening?.matches?.length > 0 && (
                      <div className="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold">
                            UN Sanction List Warning ({sanctionScreening.matches[0].risk_level || "MATCH"})
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono bg-red-100 px-2 py-0.5 rounded">
                              {sanctionScreening.matches[0].reference_number || sanctionScreening.matches[0].name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowSanctionModal(true)}
                              className="rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800 cursor-pointer"
                            >
                              View Details
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-red-800">
                          Matched: <strong>{sanctionScreening.matches[0].primary_name}</strong>
                          {sanctionScreening.matches[0].match_reasons?.length
                            ? ` (${sanctionScreening.matches[0].match_reasons.join(", ")})`
                            : ""}
                        </p>
                        <div className="mt-2">
                          <label className="block text-xs font-semibold text-red-900 mb-1">
                            Sanction Remarks
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Enter sanction remarks..."
                            value={form.sanction_remarks || ""}
                            onChange={(e) => handleChange("sanction_remarks", e.target.value)}
                            disabled={isFormLocked}
                            className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                          />
                        </div>
                      </div>
                    )}
                    <SanctionMatchModal
                      open={showSanctionModal}
                      match={sanctionScreening?.matches?.[0]}
                      onClose={() => setShowSanctionModal(false)}
                    />
                  </div>

                  {/* Individual Name Part Fields (Letters & Spaces only) */}
                  <div className="g2">
                    {NAME_PART_FIELDS.map(({ key, label, required, placeholder }) => (
                      <div key={key} id={`field-${key}`}>
                        <span className="lbl">
                          {label}
                          {required && <span className="text-[#E00000] ml-0.5">*</span>}
                        </span>
                        <input
                          type="text"
                          name={key}
                          className={`inp ${fieldErrors?.[key] ? "!border-danger ring-1 ring-danger" : ""}`}
                          value={form[key] || ""}
                          disabled={isFormLocked}
                          placeholder={placeholder}
                          onBeforeInput={handleNamePartBeforeInput}
                          onChange={(e) => handleNamePartChange(key, e.target.value)}
                          onPaste={(e) => handleNamePartPaste(key, e)}
                        />
                        {renderFieldError(key)}
                      </div>
                    ))}
                  </div>

                  {/* Auto-computed Full Name & Phone Number */}
                  <div className="g2" style={{ marginTop: "16px" }}>
                    <div id="field-full_name">
                      <span className="lbl">Full Name (Auto-computed)</span>
                      <input
                        type="text"
                        name="full_name"
                        readOnly
                        tabIndex={-1}
                        className="inp bg-surface-alt text-muted cursor-default"
                        value={
                          buildFullName(
                            form.first_name,
                            form.middle_name,
                            form.last_name,
                            form.second_last_name_family_name
                          ) ||
                          form.full_name ||
                          ""
                        }
                        placeholder="Auto-computed from name fields"
                      />
                      {renderFieldError("full_name")}
                    </div>

                    <div id="field-phone_number">
                      <span className="lbl">
                        Phone <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <PhoneNumberInput
                        id="input-phone_number"
                        name="phone_number"
                        value={form.phone_number || ""}
                        defaultCountry="FJ"
                        international={false}
                        required
                        disabled={isFormLocked}
                        placeholder="Enter customer phone number"
                        autoComplete="off"
                        error={fieldErrors?.phone_number || ""}
                        onCountryChange={(nextCountry) => {
                          if (nextCountry) setPhoneCountry(nextCountry);
                        }}
                        onChange={(nextValue) => {
                          handleChange("phone_number", nextValue);
                          const custPhoneNormalized = normalizeStoredPhone(
                            selectedCustomer?.phone_number ||
                            selectedCustomer?.mobile_no ||
                            selectedCustomer?.phone ||
                            ""
                          );
                          if (selectedCustomer && nextValue !== custPhoneNormalized) {
                            setSelectedCustomer(null);
                            setCustomerFound(false);
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div className="g2" style={{ marginTop: "16px" }}>
                    <label id="field-dob">
                      <span className="lbl">
                        Date of birth <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <input
                        type="date"
                        className={`inp ${fieldErrors?.dob ? "!border-danger ring-1 ring-danger" : ""}`}
                        value={form.dob ? String(form.dob).split("T")[0].split(" ")[0] : ""}
                        max={maxDobDate}
                        onChange={handleDobInput}
                        onInput={handleDobInput}
                        onBlur={handleDobInput}
                      />
                      {renderFieldError("dob")}
                    </label>

                    <label id="field-tin_number">
                      <span className="lbl">
                        TIN Number <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <input
                        className="inp"
                        value={form.tin_number || ""}
                        onChange={(e) => handleNumberInput("tin_number", e)}
                        onBeforeInput={handleNumberBeforeInput}
                        onPaste={(e) => handleNumberPaste("tin_number", e)}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="Tax Identification Number"
                      />
                      {renderFieldError("tin_number")}
                    </label>
                  </div>

                  <div className="g2" style={{ marginTop: "16px" }}>
                    <label>
                      <span className="lbl">Occupation</span>
                      <input
                        className="inp"
                        value={form.occupation || ""}
                        onChange={(e) => handleChange("occupation", e.target.value)}
                        placeholder="e.g. Accountant, Auditor"
                      />
                    </label>

                    <label id="field-risk_level">
                      <span className="lbl">
                        Risk level <span className="text-[#E00000] ml-0.5">*</span>
                      </span>
                      <select
                        className="inp"
                        value={form.risk_level || ""}
                        disabled={isFormLocked}
                        onChange={(e) => handleChange("risk_level", e.target.value)}
                      >
                        <option value="" disabled>Select Risk Level</option>
                        <option value="Low">Low Risk</option>
                        <option value="Medium">Medium Risk</option>
                        <option value="High">High Risk</option>
                      </select>
                      {renderFieldError("risk_level")}
                    </label>
                  </div>

                  {/* Status Chips */}
                  <div style={{ display: "flex", gap: "8px", marginTop: "16px", flexWrap: "wrap", alignItems: "center" }}>
                    {customerFound ? (
                      <span className="chip ok">ID verified</span>
                    ) : (
                      <span className="chip">New Customer</span>
                    )}
                    {form.risk_level ? (
                      <span className="chip">Risk: {form.risk_level}</span>
                    ) : null}
                    {idExpiryStatus.isExpired && (
                      <span className="chip warn">⚠️ ID Expired</span>
                    )}
                  </div>

                  {/* Supporting Identification Documents Table */}
                  <div style={{ marginTop: "24px" }}>
                    <span className="lbl">Identification Documents</span>
                    <DocumentUploadTable
                      rows={documentRows}
                      onChange={handleDocumentsChange}
                      disabled={isFormLocked || isSubmitting}
                      disableAutoFilledDelete
                      title="Identification Documents"
                      subtitle="Attach government ID, passport & supporting proof"
                    />
                    {renderFieldError("documents")}
                  </div>

                  {/* Customer Address and Contact Information */}
                  <div style={{ marginTop: "24px", paddingTop: "20px", borderTop: "1px solid #E3E6EB" }}>
                    <div style={{ marginBottom: "16px" }}>
                      <h3 style={{ margin: 0, fontSize: "14px", fontWeight: 700, color: "#14171F", textTransform: "uppercase", letterSpacing: "0.05em" }}>Customer Details</h3>
                      <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#6A7280" }}>Address and contact information</p>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                      <div className="g2">
                        <label>
                          <span className="lbl">Street Address</span>
                          <input
                            className="inp"
                            value={form.address || ""}
                            onChange={(e) => handleChange("address", e.target.value)}
                            placeholder="Residential Street Address"
                          />
                          {renderFieldError("address")}
                        </label>

                        <label>
                          <span className="lbl">Address Line 2</span>
                          <input
                            className="inp"
                            value={form.address_line_2 || ""}
                            onChange={(e) => handleChange("address_line_2", e.target.value)}
                            placeholder="Apartment, suite, unit, etc."
                          />
                          {renderFieldError("address_line_2")}
                        </label>
                      </div>

                      <div className="g2">
                        <label>
                          <span className="lbl">City</span>
                          <input
                            className="inp"
                            value={form.city || ""}
                            onChange={(e) => handleChange("city", e.target.value)}
                            placeholder="City / Town"
                          />
                          {renderFieldError("city")}
                        </label>

                        <label>
                          <span className="lbl">State / Province</span>
                          <input
                            className="inp"
                            value={form.stateprovince || ""}
                            onChange={(e) => handleChange("stateprovince", e.target.value)}
                            placeholder="State or Province"
                          />
                          {renderFieldError("stateprovince")}
                        </label>
                      </div>

                      <div className="g2">
                        <label>
                          <span className="lbl">Postal Code</span>
                          <input
                            className="inp"
                            value={form.postal_code || ""}
                            onChange={(e) => handleChange("postal_code", e.target.value)}
                            placeholder="Postal Code"
                          />
                          {renderFieldError("postal_code")}
                        </label>

                        <label>
                          <span className="lbl">Country</span>
                          <select
                            className="inp"
                            value={form.country || "Fiji"}
                            onChange={(e) => handleChange("country", e.target.value)}
                          >
                            <option value="Fiji">Fiji</option>
                            {(linkOptionsMap["Country"] || []).map((c) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                          {renderFieldError("country")}
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ── SECTION 3: RECEIVER / SENDER DETAILS ── */}
                <div
                  id={form.transfer_type === "Receive" ? "field-sender_name" : "field-beneficiary_name"}
                  className="sec"
                >
                  <h2 className="h">
                    <span className="n">3</span>
                    {form.transfer_type === "Receive" ? "Sender Details" : "Receiver Details"}
                  </h2>

                  {form.transfer_type === "Receive" ? (
                    /* SENDER DETAILS (for Receive) */
                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                      <div className="g2">
                        <label id="field-sender_name">
                          <span className="lbl">
                            Sender Name <span className="text-[#E00000] ml-0.5">*</span>
                          </span>
                          <input
                            className={`inp ${fieldErrors?.sender_name ? "!border-danger ring-1 ring-danger" : ""}`}
                            type="text"
                            value={form.sender_name || ""}
                            onChange={(e) => handleChange("sender_name", e.target.value)}
                            placeholder="Full Name of Sender"
                            disabled={isFormLocked}
                          />
                          {renderFieldError("sender_name")}
                        </label>

                        <label id="field-sent_country">
                          <span className="lbl">Sent Country</span>
                          <input
                            className="inp"
                            type="text"
                            list="mt-countries-list"
                            value={form.sent_country || ""}
                            onChange={(e) => handleChange("sent_country", e.target.value)}
                            placeholder="e.g. Australia, New Zealand, United States"
                            disabled={isFormLocked}
                          />
                          <datalist id="mt-countries-list">
                            {(linkOptionsMap["Country"] || []).map((c) => (
                              <option key={c.value} value={c.label || c.value} />
                            ))}
                          </datalist>
                          {renderFieldError("sent_country")}
                        </label>
                      </div>

                      <div className="g2">
                        {renderForeignAmountField("input-foreign-amount-receive")}
                      </div>
                    </div>
                  ) : (
                    /* RECEIVER DETAILS (for Send) */
                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                      <div className="g2">
                        <label id="field-beneficiary_name">
                          <span className="lbl">
                            Beneficiary Name <span className="text-[#E00000] ml-0.5">*</span>
                          </span>
                          <input
                            className={`inp ${fieldErrors?.beneficiary_name ? "!border-danger ring-1 ring-danger" : ""}`}
                            type="text"
                            value={form.beneficiary_name || ""}
                            onChange={(e) => {
                              handleChange("beneficiary_name", e.target.value);
                              handleChange("receiver_name", e.target.value);
                            }}
                            placeholder="Full Name of Beneficiary"
                            disabled={isFormLocked}
                          />
                          {renderFieldError("beneficiary_name")}
                        </label>

                        <label id="field-destination_country">
                          <span className="lbl">Destination Country</span>
                          <input
                            className="inp"
                            type="text"
                            list="mt-countries-list"
                            value={form.destination_country || ""}
                            onChange={(e) => handleChange("destination_country", e.target.value)}
                            placeholder="e.g. Philippines, India, United States"
                            disabled={isFormLocked}
                          />
                          <datalist id="mt-countries-list">
                            {(linkOptionsMap["Country"] || []).map((c) => (
                              <option key={c.value} value={c.label || c.value} />
                            ))}
                          </datalist>
                          {renderFieldError("destination_country")}
                        </label>
                      </div>

                      <div className="g2">
                        {renderForeignAmountField("input-foreign-amount-send")}

                        <label id="field-exchange_rate">
                          <span className="lbl">Exchange Rate</span>
                          <CurrencyInput
                            id="input-exchange-rate"
                            className={`inp ${fieldErrors?.exchange_rate ? "!border-danger ring-1 ring-danger" : ""}`}
                            value={form.exchange_rate ?? form.exchange_ate ?? ""}
                            onChange={(e) => {
                              handleChange("exchange_rate", e.target.value);
                              handleChange("exchange_ate", e.target.value);
                            }}
                            placeholder="0.0000"
                            maxDecimals={6}
                            disabled={isFormLocked}
                          />
                          {renderFieldError("exchange_rate")}
                        </label>
                      </div>

                      <div className="g2">
                        <label id="field-fees_charged">
                          <span className="lbl">Fees Charged</span>
                          <CurrencyInput
                            id="input-fees-charged"
                            className={`inp ${fieldErrors?.fees_charged ? "!border-danger ring-1 ring-danger" : ""}`}
                            value={form.fees_charged || ""}
                            onChange={(e) => handleChange("fees_charged", e.target.value)}
                            placeholder="0.00"
                            maxDecimals={4}
                            disabled={isFormLocked}
                          />
                          {renderFieldError("fees_charged")}
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {/* ── SECTION 4: COMPLIANCE REVIEW ── */}
                <div id="field-documents" className="sec">
                  <h2 className="h"><span className="n">4</span>Compliance review</h2>

                  {isComplianceEmpty ? (
                    <div className="info" style={{ padding: "16px", borderRadius: "10px", fontSize: "14px", lineHeight: 1.5 }}>
                      <strong>Compliance details required.</strong><br />
                      Please select a purpose and complete compliance requirements below.
                    </div>
                  ) : hasMissingComplianceDocs ? (
                    <div className="warn" style={{ padding: "16px", borderRadius: "10px", fontSize: "14px", lineHeight: 1.5 }}>
                      <strong>Needs review before submitting.</strong><br />
                      This purpose is not approved for the MoneyGram channel. Missing documents: {missingComplianceDocs.join(", ")}.
                    </div>
                  ) : (
                    <div className="ok" style={{ padding: "16px", borderRadius: "10px", fontSize: "14px", lineHeight: 1.5 }}>
                      <strong>Compliance review passed.</strong><br />
                      Transaction complies with Reserve Bank of Fiji (RBF) limits and KYC requirements.
                    </div>
                  )}

                  {/* Supporting Compliance Documents Component */}
                  <div style={{ marginTop: "16px" }}>
                    <RbfComplianceSection
                      transactionType="MONEY_TRANSFER"
                      fjdAmount={Number(form.amount || 0)}
                      exchangeType={form.transfer_type || "Send"}
                      currency="FJD"
                      customerId={form.customer_id || form.customer}
                      recipientName={form.beneficiary_name || form.receiver_name}
                      value={form}
                      onChange={setForm}
                      onAssessmentChange={setComplianceAssessment}
                      onConfigChange={setComplianceConfig}
                      disabled={isFormLocked || isSubmitting}
                      hideIdentityScreening={true}
                      hideCardHeader={true}
                    />
                  </div>
                </div>

                {/* ── SECTION 5: CASH DENOMINATION (SETTLEMENT) ── */}
                <div className={`sec ${form.transfer_type == 'Send' ? 'hidden' : ''}`}>
                  <h2 className="h"><span className="n">5</span>Cash Denomination</h2>
                  <label className="chk" style={{ cursor: "pointer", userSelect: "none" }}>
                    <input
                      type="checkbox"
                      style={{ width: "18px", height: "18px", accentColor: "#C8102E" }}
                      checked={Boolean(form.enable_currency_denomination)}
                      onChange={(e) => handleChange("enable_currency_denomination", e.target.checked ? 1 : 0)}
                    />
                    <span style={{ fontWeight: 600 }}>Enable Cash Denomination (Teller Note &amp; Coin Breakdown)</span>
                  </label>

                  {Boolean(form.enable_currency_denomination) && (
                    <div style={{ marginTop: "16px" }}>
                      {baseCurrencyData ? (
                        <DenominationPanel
                          title="Local FJD Denomination"
                          subtitle="Enter physical note and coin counts"
                          flag={baseCurrencyData.flag}
                          symbol={baseCurrencyData.symbol}
                          currency={baseCurrencyData.currency}
                          notes={baseCurrencyData.notes}
                          coins={baseCurrencyData.coins}
                          targetAmount={parseFloat(form.amount || 0)}
                          onRowsChange={handleDenominationRowsChange}
                          availabilityByDenomination={availabilityByDenomination}
                          enforceStockLimit={form.transfer_type === "Receive"}
                          accentColor="#C8102E"
                        />
                      ) : (
                        <div style={{ padding: "16px", background: "#EEF0F3", borderRadius: "10px", fontSize: "14px", color: "#4A5160" }}>
                          Loading denomination data...
                        </div>
                      )}
                      {(fieldErrors.currency_denomination || denomBalanceError) && (
                        <div className="warn" style={{ marginTop: "12px", padding: "12px", borderRadius: "8px", fontSize: "13px" }}>
                          ⚠ {fieldErrors.currency_denomination || denomBalanceError}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── CARD FOOTER / ACTIONS BAR (transfer.html style) ── */}
                <div style={{ padding: "20px 28px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--color-surface-alt)", borderTop: "1px solid var(--color-line)", flexWrap: "wrap", gap: "12px" }}>
                  <button
                    type="button"
                    onClick={handleClearForm}
                    disabled={isFormLocked || isSubmitting}
                    className="btn ghost"
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!requiredFieldsInfo.isAllComplete || hasMissingComplianceDocs || isSubmitting || stockLoading || isFormLocked}
                    className="btn"
                    style={{ padding: "0 40px" }}
                  >
                    {isSubmitting
                      ? "Processing transfer..."
                      : `Submit transfer · FJD ${form.amount ? Number(form.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}`
                    }
                  </button>
                </div>
              </fieldset>
            </div>

            {/* Right Column: Sticky Sidebar (transfer.html style) */}
            <aside style={{ display: "flex", flexDirection: "column", gap: "24px", position: "sticky", top: "24px" }}>

              {/* CARD 1: CUSTOMER PHOTO */}
              <CustomerPhotoCard
                customerImageUrl={customerImageUrl}
                customerImageFile={customerImageFile}
                onImageChange={(file, previewUrl) => {
                  setCustomerImageFile(file);
                  setCustomerImageUrl(previewUrl);
                }}
                onImageRemove={() => {
                  setCustomerImageFile(null);
                  setCustomerImageUrl("");
                }}
                disabled={isFormLocked}
                customerFound={Boolean(customerLookupDone && customerFound && form.customer)}
              />

              {/* CARD 2: SUMMARY */}
              <div className="card" style={{ padding: "24px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <strong style={{ fontSize: "18px" }}>Summary</strong>
                  <span className="chip">{form.transfer_type || "Send"}</span>
                </div>

                <div className="row">
                  <span>Transfer amount</span>
                  <strong>FJD {form.amount ? Number(form.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}</strong>
                </div>

                <div style={{ borderTop: "1px solid #E3E6EB", marginTop: "8px", paddingTop: "16px" }}>
                  <span className="lbl">{form.transfer_type === "Receive" ? "Customer receives" : "Customer pays"}</span>
                  <div style={{ fontSize: "36px", fontWeight: 700, color: "#C8102E" }}>
                    FJD {form.amount ? Number(form.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}
                  </div>
                </div>

                {/* <div style={{ marginTop: "12px" }}>
                  {hasMissingComplianceDocs ? (
                    <span className="chip warn">Compliance review</span>
                  ) : idExpiryStatus.isExpired ? (
                    <span className="chip warn">⚠️ ID Expired</span>
                  ) : isComplianceEmpty ? (
                    <span className="chip info">Pending compliance</span>
                  ) : (
                    <span className="chip ok">✓ Verified</span>
                  )}
                </div> */}
              </div>

              {/* CARD 3: READY TO SUBMIT */}
              <ExchangeProgressAccordion
                sections={transferProgressSections}
                onNavigate={({ fieldname }) => scrollToErrorField(fieldname)}
                exchangeType={form.transfer_type || "Send"}
                progressInfo={(() => {
                  const fieldFilledStates = {};
                  (requiredFieldsInfo.fields || []).forEach((f) => {
                    if (f?.fieldname) fieldFilledStates[f.fieldname] = Boolean(f.isFilled);
                  });
                  const complianceDocsRequired = Boolean(
                    (complianceAssessment?.required_documents?.length || 0) > 0 || hasMissingComplianceDocs
                  );
                  if (complianceDocsRequired) {
                    fieldFilledStates.complianceDocs = !hasMissingComplianceDocs;
                  }
                  const extraComplianceTotal = complianceDocsRequired ? 1 : 0;
                  const extraComplianceDone = complianceDocsRequired && !hasMissingComplianceDocs ? 1 : 0;
                  return {
                    completedCount: requiredFieldsInfo.completedCount + extraComplianceDone,
                    totalCount: requiredFieldsInfo.totalCount + extraComplianceTotal,
                    complianceDocsRequired,
                    singleCurrencyMode: !Boolean(form.enable_currency_denomination),
                    fieldFilledStates,
                  };
                })()}
              />
            </aside>
          </div>
        </div>

        {/* Hidden print template for Money Transfer invoice */}
        <div className="hidden">
          <MoneyTransferInvoiceDocument
            invoiceData={
              successInfo?.transfer
                ? buildMoneyTransferInvoiceData(successInfo.transfer, successInfo)
                : {}
            }
          />
        </div>
      </main>

      <Footer />
    </div>
  );

};

export default MoneyTransferNew;
