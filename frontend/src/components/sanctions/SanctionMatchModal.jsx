import React from "react";
import { X, AlertTriangle } from "lucide-react";

export function SanctionMatchModal({ open, match, onClose }) {
  if (!open || !match) return null;

  const rows = [
    ["Reference Number", match.reference_number || match.name],
    ["Primary Name", match.primary_name],
    ["Entry Type", match.entry_type],
    ["Risk Level", match.risk_level ? `${match.risk_level} (${match.risk_score ?? 0}/100)` : null],
    ["Match Score", match.score != null ? `${match.score}%` : null],
    ["Match Reasons", Array.isArray(match.match_reasons) && match.match_reasons.length ? match.match_reasons.join(", ") : null],
    ["Date of Birth", match.date_of_birth],
    ["Nationality", match.nationality],
    ["Place of Birth", match.place_of_birth],
    ["Passport Numbers", match.passport_numbers],
    ["National ID Numbers", match.national_id_numbers],
    ["Aliases", Array.isArray(match.aliases) && match.aliases.length ? match.aliases.join("; ") : null],
    ["Addresses", match.addresses],
    ["Designation", match.designation],
    ["Listed On", match.listed_on],
    ["Other Information", match.other_information],
  ].filter(([, val]) => val !== null && val !== undefined && String(val).trim() !== "");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl bg-white shadow-2xl border border-red-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-red-50 border-b border-red-200">
          <div className="flex items-center gap-2 text-red-900">
            <AlertTriangle size={18} className="text-red-600 shrink-0" />
            <h3 className="text-sm font-bold">
              UN Sanction List Entry — {match.reference_number || match.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {match.profile_pic && (
            <div className="mb-4 flex items-center gap-4">
              <img
                src={match.profile_pic}
                alt={match.primary_name || "Sanction Entry"}
                className="h-20 w-20 rounded-xl object-cover border border-red-200 bg-gray-100 shrink-0"
              />
              <div className="text-xs text-gray-600">
                <div className="font-semibold text-gray-900">{match.primary_name}</div>
                <div>{match.reference_number || match.name}</div>
              </div>
            </div>
          )}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
            {rows.map(([label, val]) => (
              <div
                key={label}
                className={
                  ["Aliases", "Addresses", "Other Information", "Designation"].includes(label)
                    ? "sm:col-span-2"
                    : ""
                }
              >
                <dt className="font-semibold text-gray-500 uppercase tracking-wider text-[11px]">
                  {label}
                </dt>
                <dd className="mt-0.5 text-gray-900 whitespace-pre-wrap break-words">
                  {val}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex justify-end px-5 py-3 bg-gray-50 border-t border-gray-200">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-gray-900 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-800 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
