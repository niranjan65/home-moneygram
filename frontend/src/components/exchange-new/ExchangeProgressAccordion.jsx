import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";

const isItemDone = (item, progressInfo) => {
  if (item?.isFilled !== undefined) return Boolean(item.isFilled);
  const fieldname = item?.fieldname;
  if (!fieldname || !progressInfo) return false;

  if (progressInfo.fieldFilledStates?.[fieldname] !== undefined) {
    return Boolean(progressInfo.fieldFilledStates[fieldname]);
  }

  if (fieldname === "amountDone" || fieldname === "sendAmount") return Boolean(progressInfo.amountDone);
  if (fieldname === "city" || fieldname === "cityDone") return Boolean(progressInfo.cityDone);
  if (fieldname === "ticketNumber" || fieldname === "flightNumber") return Boolean(progressInfo.ticketNumberDone);
  if (fieldname === "compliance" || fieldname === "rbf_purpose") return Boolean(progressInfo.complianceDone);
  if (fieldname === "docs" || fieldname === "documents") return Boolean(progressInfo.docsDone);
  if (fieldname === "cashDenomination") return Boolean(progressInfo.cashDone);
  if (progressInfo[fieldname] !== undefined) return Boolean(progressInfo[fieldname]);

  return false;
};

const StatusDot = ({ done, size = "md" }) => (
  <span
    aria-hidden="true"
    className={[
      "rounded-full flex items-center justify-center font-bold shrink-0 border-2 transition-colors",
      size === "md" ? "w-5 h-5 text-[11px]" : "w-4 h-4 text-[9px]",
      done
        ? "bg-[#0B7A44] border-[#0B7A44] text-white"
        : "bg-white border-gray-300 text-transparent",
    ].join(" ")}
  >
    {done ? "✓" : ""}
  </span>
);

const SectionRow = ({ section, open, onToggle, onNavigate, progressInfo }) => {
  const items = section.items || [];
  const requiredItems = items.filter((item) => !item.optional);
  const trackedItems = requiredItems.length > 0 ? requiredItems : items;
  const trackedDoneCount = trackedItems.filter((item) => isItemDone(item, progressInfo)).length;
  const total = trackedItems.length;
  const done = total > 0 && trackedDoneCount === total;
  const optional = Boolean(section.optional);

  return (
    <div className="border-b border-gray-100 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 py-2.5 text-left group cursor-pointer"
      >
        <StatusDot done={done} />
        <span className="flex-1 min-w-0">
          <span className="block text-[var(--text-label)] font-semibold text-gray-900 group-hover:text-[#0B7A44] transition-colors">
            {section.label}
          </span>
          {optional && !done && (
            <span className="block text-[11px] leading-tight text-gray-500">Optional</span>
          )}
        </span>
        {!done && total > 0 && (
          <span className="text-[11px] font-semibold tabular-nums text-gray-500 shrink-0">
            {trackedDoneCount}/{total}
          </span>
        )}
        <ChevronDown
          size={16}
          className={`shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="pb-2.5 pl-7 pr-1 flex flex-col gap-0.5">
          {items.length === 0 ? (
            <p className="text-[11px] text-gray-500 py-1">No required items.</p>
          ) : (
            items.map((item, index) => {
              const filled = isItemDone(item, progressInfo);
              return (
                <button
                  key={item.key || item.fieldname || `${section.key}-${index}`}
                  type="button"
                  onClick={() => onNavigate?.(item)}
                  className="flex items-center gap-2 py-1 px-1.5 -mx-1.5 rounded-md text-left hover:bg-gray-50 group/item cursor-pointer"
                  title={`Jump to ${item.label}`}
                >
                  <StatusDot done={filled} size="sm" />
                  <span
                    className={`text-[12px] leading-tight ${
                      filled
                        ? "text-gray-400"
                        : "text-gray-700 font-medium group-hover/item:text-[#0B7A44]"
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.optional && !filled && (
                    <span className="text-[10px] text-gray-400 ml-auto">Optional</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export const exchangeProgressSections = [
  {
    key: "transaction",
    label: "Transaction Details",
    optional: false,
    items: [
      { fieldname: "toCurrency", label: "Forex Currency" },
      { fieldname: "sendAmount", label: "Forex Amount" },
      { fieldname: "flightNumber", label: "Ticket Number", conditional: "sell" },
    ],
  },
  {
    key: "personal",
    label: "Customer Information",
    optional: false,
    items: [
      { fieldname: "firstName", label: "First Name" },
      { fieldname: "lastName", label: "Last Name" },
      { fieldname: "dateOfBirth", label: "Date of Birth" },
      { fieldname: "middleName", label: "Middle Name", optional: true },
      { fieldname: "secondLastName", label: "Second Last Name", optional: true },
    ],
  },
  {
    key: "rbf_compliance",
    label: "RBF Compliance",
    optional: false,
    items: [
      { fieldname: "rbf_purpose", label: "Purpose of Transaction" },
      { fieldname: "source_of_funds", label: "Source of Funds", optional: true },
      { fieldname: "complianceDocs", label: "Compliance Document", conditional: "complianceDocs" },
    ],
  },
  {
    key: "location",
    label: "Location",
    optional: false,
    items: [
      { fieldname: "country", label: "Country" },
      { fieldname: "city", label: "City / Province" },
    ],
  },
  {
    key: "identity",
    label: "Identity Document",
    optional: false,
    items: [
      { fieldname: "documents", label: "Identity Document" },
      { fieldname: "oet_code", label: "OET Code" },
      { fieldname: "risk_level", label: "Risk Level" },
    ],
  },
  {
    key: "photo",
    label: "Customer Photo",
    optional: true,
    items: [{ fieldname: "customerImage", label: "Customer Photo", optional: true }],
  },
];

export const dealerProgressSections = [
  {
    key: "exchange_details",
    label: "Exchange details",
    optional: false,
    items: [
      { fieldname: "toCurrency", label: "Forex Currency" },
      { fieldname: "manualRate", label: "Exchange Rate" },
      { fieldname: "sendAmount", label: "Forex Amount" },
    ],
  },
  {
    key: "dealer_info",
    label: "Dealer information",
    optional: false,
    items: [
      { fieldname: "firstName", label: "First Name" },
      { fieldname: "lastName", label: "Last Name" },
      { fieldname: "dateOfBirth", label: "Date of Birth" },
      { fieldname: "oet_code", label: "OET Code" },
      { fieldname: "middleName", label: "Middle Name", optional: true },
      { fieldname: "secondLastName", label: "Second Last Name", optional: true },
      { fieldname: "phone_number", label: "Phone Number", optional: true },
    ],
  },
  {
    key: "documents",
    label: "Supporting documents",
    optional: false,
    items: [{ fieldname: "documents", label: "Identity Document" }],
  },
  {
    key: "cash",
    label: "Cash denomination",
    optional: false,
    items: [{ fieldname: "currency_denomination", label: "Cash Count", conditional: "cash" }],
  },
];

export const transferProgressSections = [
  {
    key: "transfer",
    label: "Transfer details",
    optional: false,
    items: [
      { fieldname: "transfer_type", label: "Transfer Type" },
      { fieldname: "amount", label: "Amount" },
      { fieldname: "reference_number", label: "Reference Number" },
    ],
  },
  {
    key: "customer",
    label: "Customer Information",
    optional: false,
    items: [
      { fieldname: "first_name", label: "First Name" },
      { fieldname: "last_name", label: "Last Name" },
      { fieldname: "dob", label: "Date of Birth" },
      { fieldname: "phone_number", label: "Phone Number" },
      { fieldname: "tin_number", label: "TIN Number" },
      { fieldname: "oet_code", label: "OET Code" },
      { fieldname: "risk_level", label: "Risk Level" },
    ],
  },
  {
    key: "receiver_party",
    label: "Receiver details",
    conditional: "SEND",
    optional: false,
    items: [{ fieldname: "beneficiary_name", label: "Beneficiary Name", conditional: "SEND" }],
  },
  {
    key: "sender_party",
    label: "Sender details",
    conditional: "RECEIVE",
    optional: false,
    items: [{ fieldname: "sender_name", label: "Sender Name", conditional: "RECEIVE" }],
  },
  {
    key: "rbf_compliance",
    label: "RBF Compliance",
    optional: false,
    items: [
      { fieldname: "rbf_purpose", label: "Purpose of Transaction" },
      { fieldname: "complianceDocs", label: "Compliance Document", conditional: "complianceDocs" },
    ],
  },
  {
    key: "identity",
    label: "Identity Document",
    optional: false,
    items: [{ fieldname: "documents", label: "Identity Document" }],
  },
  {
    key: "cash",
    label: "Cash denomination",
    optional: false,
    items: [{ fieldname: "currency_denomination", label: "Cash Count", conditional: "cash" }],
  },
];

export const ExchangeProgressAccordionComponent = ({
  sections = exchangeProgressSections,
  percent = 0,
  onNavigate,
  exchangeType = "BUY",
  progressInfo,
}) => {
  const normalizedType = String(exchangeType || "BUY").toUpperCase();

  const filteredSections = useMemo(() => {
    return sections
      .filter((section) => !section.conditional || section.conditional.toUpperCase() === normalizedType)
      .map((section) => ({
        ...section,
        items: (section.items || []).filter((item) => {
          if (!item.conditional) return true;
          if (item.conditional === "complianceDocs") {
            return Boolean(progressInfo?.complianceDocsRequired);
          }
          if (item.conditional === "cash") {
            return !progressInfo?.singleCurrencyMode;
          }
          return item.conditional.toUpperCase() === normalizedType;
        }),
      }));
  }, [sections, normalizedType, progressInfo?.complianceDocsRequired, progressInfo?.singleCurrencyMode]);

  const [openKeys, setOpenKeys] = useState(null);

  const firstIncompleteKey = useMemo(() => {
    const section = filteredSections.find(
      (sec) =>
        !sec.optional &&
        (sec.items || []).some((entry) => !entry.optional && !isItemDone(entry, progressInfo))
    );
    return section?.key ?? filteredSections[0]?.key ?? null;
  }, [filteredSections, progressInfo]);

  const defaultOpenKeys = firstIncompleteKey ? [firstIncompleteKey] : [];
  const activeOpenKeys = openKeys ?? defaultOpenKeys;

  const toggle = (key) => {
    setOpenKeys((prev) => {
      const base = prev ?? defaultOpenKeys;
      return base.includes(key) ? base.filter((entry) => entry !== key) : [...base, key];
    });
  };

  const requiredItems = useMemo(() => {
    const items = [];
    filteredSections.forEach((section) => {
      if (section.optional) return;
      (section.items || []).forEach((item) => {
        if (!item.optional) items.push(item);
      });
    });
    return items;
  }, [filteredSections]);

  const safeTotal =
    typeof progressInfo?.totalCount === "number" && progressInfo.totalCount > 0
      ? progressInfo.totalCount
      : requiredItems.length;

  const safeCompleted = Math.min(
    typeof progressInfo?.completedCount === "number"
      ? progressInfo.completedCount
      : requiredItems.filter((item) => isItemDone(item, progressInfo)).length,
    safeTotal
  );

  const safePercent = Math.min(
    100,
    Math.max(0, Math.round(percent || (safeTotal ? (safeCompleted / safeTotal) * 100 : 0)))
  );

  return (
    <div className="card" style={{ padding: "24px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "var(--text-label)",
          marginBottom: "8px",
        }}
      >
        <strong>Ready to submit</strong>
        <span style={{ color: "#4A5160" }}>
          {safeCompleted} of {safeTotal}
        </span>
      </div>
      <div
        style={{
          height: "8px",
          borderRadius: "8px",
          background: "#E3E6EB",
          marginBottom: "8px",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${safePercent}%`,
            height: "8px",
            borderRadius: "8px",
            background: "#0B7A44",
            transition: "width .3s ease",
          }}
        />
      </div>

      {filteredSections.map((section) => {
        if (!section.items?.length) return null;
        return (
          <SectionRow
            key={section.key}
            section={section}
            open={activeOpenKeys.includes(section.key)}
            onToggle={() => toggle(section.key)}
            onNavigate={onNavigate}
            progressInfo={progressInfo}
          />
        );
      })}
    </div>
  );
};
